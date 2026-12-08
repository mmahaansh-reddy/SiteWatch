"use client";

import * as React from "react";
import { AlertTriangle, Download, Mail, MessageCircle, Printer } from "lucide-react";

import { DataReady } from "@/components/common/data-ready";
import { ExplainTip } from "@/components/common/explain-tip";
import { StatusBadge } from "@/components/common/status-badge";
import { TabBar, useHashTab } from "@/components/common/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { downloadCsv, Tile, UtilBar } from "@/components/money/money-common";
import { downloadScheduleCsv } from "@/components/schedule/schedule-csv";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadDayActivity, loadDayPhotos, useDiary, type DayPhoto } from "@/data/diary";
import { useMoney } from "@/data/money";
import { signedPhotoUrls, useData } from "@/data/store";
import { totalHeadcount, WEATHER_LABELS } from "@/domain/diary";
import {
  budgetCsv,
  budgetSummary,
  criticalDelays,
  delaysCsv,
  dprText,
  labourCsv,
  labourTrend,
  matrixCsv,
  progressMatrix,
} from "@/domain/reports";
import { toCsv } from "@/domain/schedule-csv";
import { displayStatus, explainSlip, weightedProgress } from "@/domain/schedule";
import { REMARK_KIND_LABELS, TRADE_LABELS, type Activity, type Remark } from "@/domain/types";
import { usePermissions } from "@/hooks/use-permissions";
import { useDiaryData, useMoneyData } from "@/hooks/use-module-data";
import { formatDate, todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { esc, htmlTable, printHtml } from "@/lib/print";
import { whatsappUrl } from "@/lib/phone";

const TABS = ["dpr", "delays", "progress", "labour", "budget"] as const;
type ReportTab = (typeof TABS)[number];

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

function useProject() {
  return useData((s) => s.projects.find((p) => p.id === s.projectId) ?? s.projects[0] ?? null);
}

export function ReportsView() {
  return (
    <DataReady>
      <ReportsInner />
    </DataReady>
  );
}

function ReportsInner() {
  const { scope } = usePermissions();
  const full = scope("reports", "view") === "all";
  const [tab, setTab] = useHashTab(TABS, "dpr");
  const activities = useData((s) => s.activities);
  const project = useProject();
  const shown: ReportTab = full ? tab : "dpr";

  return (
    <>
      <PageHeader
        title="Reports"
        description={
          full
            ? "Daily progress report, critical delays, floor-by-trade progress, labour trend and budget summary — print / save as PDF, share, or export to Excel (CSV)."
            : "Daily progress report for any day — print / save as PDF, or share on WhatsApp or email."
        }
        actions={
          full ? (
            <Button variant="outline" onClick={() => downloadScheduleCsv(activities)}>
              <Download aria-hidden /> Schedule (Excel)
            </Button>
          ) : null
        }
      />
      {full ? (
        <TabBar
          tabs={[
            { id: "dpr", label: "Daily progress (DPR)" },
            { id: "delays", label: "Critical delays" },
            { id: "progress", label: "Floor × trade" },
            { id: "labour", label: "Labour trend" },
            { id: "budget", label: "Budget summary" },
          ]}
          value={shown}
          onChange={setTab}
        />
      ) : null}
      {!project ? null : shown === "dpr" ? (
        <DprTab />
      ) : shown === "delays" ? (
        <DelaysTab />
      ) : shown === "progress" ? (
        <ProgressTab />
      ) : shown === "labour" ? (
        <LabourTab />
      ) : (
        <BudgetTab />
      )}
    </>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/* ───────────────────────────── DPR (FR-6.2) ───────────────────────────── */

function DprTab() {
  useDiaryData();
  const project = useProject()!;
  const entries = useDiary((s) => s.entries);
  const activities = useData((s) => s.activities);
  const vendors = useData((s) => s.vendors);
  const phases = useData((s) => s.phases);
  const today = todayISO();
  const [date, setDate] = React.useState(today);
  const [day, setDay] = React.useState<{ touched: Activity[]; remarks: Remark[]; photos: DayPhoto[]; urls: Record<string, string> } | null>(null);

  React.useEffect(() => {
    let live = true;
    setDay(null);
    void Promise.all([loadDayActivity(date), loadDayPhotos(date)]).then(async ([a, photos]) => {
      const urls = await signedPhotoUrls(photos.slice(0, 12).map((p) => p.storagePath));
      if (live) setDay({ touched: a.touched, remarks: a.remarks, photos, urls });
    });
    return () => {
      live = false;
    };
  }, [date, activities]);

  const entry = entries.find((e) => e.date === date) ?? null;
  const vendorName = (id: string | null) => (id ? (vendors.find((v) => v.id === id)?.name ?? "") : "");
  const delays = criticalDelays(activities, date, project.settings.criticalDelayDays);
  const overall = weightedProgress(activities);
  const text = day
    ? dprText({ projectName: project.name, date, entry, touched: day.touched, remarks: day.remarks, photoCount: day.photos.length, delays, overallProgress: overall, vendorName })
    : "";
  const title = `DPR — ${project.name} — ${formatDate(date)}`;

  function print() {
    if (!day) return;
    const kv = entry
      ? `<div class="kv"><div><b>Weather:</b> ${esc(WEATHER_LABELS[entry.weather])}${entry.weatherNote ? ` (${esc(entry.weatherNote)})` : ""}</div>
         <div><b>Workforce:</b> ${totalHeadcount(entry.labour)}</div>
         <div><b>Equipment:</b> ${esc(entry.equipmentOnSite || "—")}</div><div><b>Visitors:</b> ${esc(entry.visitors || "—")}</div>
         <div><b>Diary:</b> ${entry.status === "submitted" ? "Submitted" : "Draft"} by ${esc(entry.authorName)}</div><div><b>Overall progress:</b> ${overall}%</div></div>`
      : `<p>No site diary for this day. Overall progress ${overall}%.</p>`;
    const labour = entry?.labour.length
      ? `<h2>Workforce</h2>${htmlTable(["Trade", "Vendor", "Headcount"], entry.labour.map((l) => [TRADE_LABELS[l.trade], vendorName(l.vendorId) || "—", l.headcount]))}`
      : "";
    const work = day.touched.length
      ? `<h2>Activities updated</h2>${htmlTable(
          ["Activity", "Phase", "Status", "% complete"],
          day.touched.map((a) => [a.name, phases.find((p) => p.id === a.phaseId)?.name ?? "", a.actualEnd === date ? "Completed today" : a.actualStart === date ? "Started today" : "In progress", a.progress]),
        )}`
      : "";
    const summary = entry?.workSummary.trim() ? `<h2>Work executed</h2><pre>${esc(entry.workSummary.trim())}</pre>` : "";
    const remarks = day.remarks.length
      ? `<h2>Remarks & issues</h2>${htmlTable(["Type", "Activity", "Remark"], day.remarks.map((r) => [REMARK_KIND_LABELS[r.kind], activities.find((a) => a.id === r.activityId)?.name ?? "", r.text]))}`
      : "";
    const del = delays.length
      ? `<h2>Critical delays (more than ${project.settings.criticalDelayDays} days)</h2>${htmlTable(
          ["Activity", "Planned finish", "Projected finish", "Days late"],
          delays.map((r) => [r.activity.name, formatDate(r.activity.plannedEnd), formatDate(r.projectedEnd), r.daysLate]),
        )}`
      : "";
    const photos = day.photos.length
      ? `<h2>Photos (${day.photos.length})</h2><div class="photos">${day.photos
          .slice(0, 12)
          .map((p) => (day.urls[p.storagePath] ? `<img src="${esc(day.urls[p.storagePath])}" alt="">` : ""))
          .join("")}</div>`
      : "";
    printHtml(title, `<h1>Daily Progress Report</h1><p class="sub">${esc(project.name)} · ${esc(formatDate(date))}</p>${kv}${labour}${work}${summary}${remarks}${del}${photos}`);
  }

  return (
    <div className="space-y-4">
      <Actions>
        <label className="flex items-center gap-2 text-sm">
          Day
          <Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-40" />
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={print} disabled={!day}>
            <Printer aria-hidden /> Print / PDF
          </Button>
          <Button asChild variant="outline" className={!day ? "pointer-events-none opacity-50" : ""}>
            <a href={whatsappUrl(null, text)} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden /> WhatsApp
            </a>
          </Button>
          <Button asChild variant="outline" className={!day ? "pointer-events-none opacity-50" : ""}>
            <a href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text.replace(/\*/g, ""))}`}>
              <Mail aria-hidden /> Email
            </a>
          </Button>
        </div>
      </Actions>

      {!day ? (
        <div className="bg-muted h-64 animate-pulse rounded-xl" />
      ) : (
        <Card className="gap-0 py-0">
          <CardContent className="space-y-4 py-5">
            <div>
              <h2 className="text-lg font-semibold">Daily Progress Report</h2>
              <p className="text-muted-foreground text-sm">
                {project.name} · {formatDate(date)} · overall {overall}% complete
              </p>
            </div>
            {entry ? (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                <Kv label="Weather" value={`${WEATHER_LABELS[entry.weather]}${entry.weatherNote ? ` (${entry.weatherNote})` : ""}`} />
                <Kv label="Workforce" value={`${totalHeadcount(entry.labour)} people`} />
                <Kv label="Diary" value={`${entry.status === "submitted" ? "Submitted" : "Draft"} · ${entry.authorName}`} />
                <Kv label="Equipment" value={entry.equipmentOnSite || "—"} />
                <Kv label="Visitors" value={entry.visitors || "—"} />
              </dl>
            ) : (
              <p className="text-muted-foreground rounded-md border border-dashed px-3 py-2 text-sm">No site diary for this day — the report uses activity updates, remarks and photos only.</p>
            )}
            {entry?.labour.length ? (
              <Section title="Workforce">
                <ul className="flex flex-wrap gap-2 text-sm">
                  {entry.labour.map((l) => (
                    <li key={l.id} className="bg-muted rounded px-2 py-1">
                      {TRADE_LABELS[l.trade]} <b className="tabular-nums">{l.headcount}</b>
                      {l.vendorId ? <span className="text-muted-foreground"> · {vendorName(l.vendorId)}</span> : null}
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            <Section title={`Activities updated (${day.touched.length})`}>
              {day.touched.length === 0 ? (
                <p className="text-muted-foreground text-sm">No activity updates recorded this day.</p>
              ) : (
                <ul className="divide-y rounded-md border text-sm">
                  {day.touched.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0 truncate">{a.name}</span>
                      <span className="flex shrink-0 items-center gap-2 tabular-nums">
                        {a.actualEnd === date ? "Completed today" : a.actualStart === date ? "Started today" : null} {a.progress}%
                        <StatusBadge status={displayStatus(a, date)} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            {entry?.workSummary.trim() ? (
              <Section title="Work executed">
                <p className="text-sm whitespace-pre-wrap">{entry.workSummary.trim()}</p>
              </Section>
            ) : null}
            {day.remarks.length ? (
              <Section title={`Remarks & issues (${day.remarks.length})`}>
                <ul className="space-y-1 text-sm">
                  {day.remarks.map((r) => (
                    <li key={r.id}>
                      <span className={r.kind === "note" ? "text-muted-foreground" : "font-medium text-amber-600 dark:text-amber-400"}>{REMARK_KIND_LABELS[r.kind]}</span>
                      {" · "}
                      {activities.find((a) => a.id === r.activityId)?.name ?? ""}: {r.text}
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            {delays.length ? (
              <Section title={`Critical delays (${delays.length})`}>
                <ul className="space-y-1 text-sm">
                  {delays.slice(0, 8).map((r) => (
                    <li key={r.activity.id} className="flex justify-between gap-2">
                      <span className="truncate">{r.activity.name}</span>
                      <span className="text-destructive shrink-0 font-medium tabular-nums">{r.daysLate} days late</span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            {day.photos.length ? (
              <Section title={`Photos (${day.photos.length})`}>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {day.photos.slice(0, 12).map((p) =>
                    day.urls[p.storagePath] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- signed private URLs
                      <img key={p.id} src={day.urls[p.storagePath]} alt={p.activityName ?? ""} className="aspect-square w-full rounded-md object-cover" />
                    ) : null,
                  )}
                </div>
              </Section>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Kv({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/* ───────────────────────────── critical delays (FR-6.3) ───────────────────────────── */

function DelaysTab() {
  const project = useProject()!;
  const activities = useData((s) => s.activities);
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const today = todayISO();
  const [threshold, setThreshold] = React.useState(String(project.settings.criticalDelayDays));
  const t = Math.max(0, Number(threshold) || 0);
  const rows = criticalDelays(activities, today, t);
  const phaseName = (id: string) => phases.find((p) => p.id === id)?.name ?? "";
  const vendorName = (id: string | null) => (id ? (vendors.find((v) => v.id === id)?.name ?? "") : "");
  const open = activities.filter((a) => a.status !== "completed").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={`Late by more than ${t} days`} value={rows.length} tone={rows.length ? "bad" : "good"} hint={`of ${open} open activities`} />
        <Tile label="Worst delay" value={rows[0] ? `${rows[0].daysLate} days` : "—"} hint={rows[0]?.activity.name} tone={rows[0] ? "bad" : undefined} />
      </div>
      <Actions>
        <label className="flex items-center gap-2 text-sm">
          Late by more than
          <Input type="number" min={0} value={threshold} onChange={(e) => setThreshold(e.target.value)} className="w-20" aria-label="Threshold in days" />
          days
        </label>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              printHtml(
                `Critical delays — ${project.name}`,
                `<h1>Critical delays</h1><p class="sub">${esc(project.name)} · as of ${esc(formatDate(today))} · late by more than ${t} days</p>` +
                  htmlTable(
                    ["Activity", "Phase", "Trade", "Vendor", "Planned finish", "Projected finish", "Days late", "%"],
                    rows.map((r) => [r.activity.name, phaseName(r.activity.phaseId), TRADE_LABELS[r.activity.trade], vendorName(r.activity.vendorId), formatDate(r.activity.plannedEnd), formatDate(r.projectedEnd), r.daysLate, r.activity.progress]),
                  ),
              )
            }
          >
            <Printer aria-hidden /> Print / PDF
          </Button>
          <Button variant="outline" onClick={() => downloadCsv(`${slug(project.name)}-critical-delays-${today}.csv`, toCsv(delaysCsv(rows, phaseName, vendorName)))}>
            <Download aria-hidden /> Excel
          </Button>
        </div>
      </Actions>
      {rows.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">No open activity is projected to finish more than {t} days late. 🎉</Card>
      ) : (
        <Card className="gap-0 overflow-x-auto py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Activity</TableHead>
                <TableHead>Phase</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Planned finish</TableHead>
                <TableHead>Projected finish</TableHead>
                <TableHead className="text-right">Days late</TableHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.activity.id}>
                  <TableCell className="min-w-48 font-medium">
                    {r.activity.name}
                    <p className="text-muted-foreground text-xs font-normal">{TRADE_LABELS[r.activity.trade]}</p>
                  </TableCell>
                  <TableCell>{phaseName(r.activity.phaseId)}</TableCell>
                  <TableCell>{vendorName(r.activity.vendorId) || "—"}</TableCell>
                  <TableCell className="tabular-nums">{formatDate(r.activity.plannedEnd)}</TableCell>
                  <TableCell className="tabular-nums">{formatDate(r.projectedEnd)}</TableCell>
                  <TableCell className="text-destructive text-right font-semibold tabular-nums">
                    <ExplainTip lines={explainSlip(r.activity, today, "plan")} label="Why late">
                      {r.daysLate}
                    </ExplainTip>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.activity.progress}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <p className="text-muted-foreground text-xs">
        Projected finish: finished work uses its actual date; work in progress is projected from the rate achieved so far; work not yet started is pushed out if
        its start is already late. The default threshold ({project.settings.criticalDelayDays} days) is set in Users &amp; Audit → Project settings.
      </p>
    </div>
  );
}

/* ───────────────────────────── floor × trade (FR-6.4) ───────────────────────────── */

function cellTone(p: number) {
  return p >= 100 ? "bg-emerald-500/25" : p >= 60 ? "bg-emerald-500/15" : p > 0 ? "bg-amber-500/15" : "bg-muted";
}

function ProgressTab() {
  const project = useProject()!;
  const activities = useData((s) => s.activities);
  const phases = useData((s) => s.phases);
  const m = progressMatrix(phases, activities);
  const today = todayISO();

  if (m.phases.length === 0) return <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">No activities yet — import the schedule first.</Card>;

  return (
    <div className="space-y-4">
      <Actions>
        <p className="text-muted-foreground text-sm">Duration-weighted % complete for each floor / phase and trade. Overall {m.overall}%.</p>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              printHtml(
                `Floor × trade progress — ${project.name}`,
                `<h1>Floor × trade progress</h1><p class="sub">${esc(project.name)} · as of ${esc(formatDate(today))} · % complete</p>` +
                  htmlTable(
                    ["Phase", ...m.trades.map((t) => TRADE_LABELS[t]), "Phase total"],
                    [
                      ...m.phases.map((p) => [p.name, ...m.trades.map((t) => (m.cells[p.id]?.[t] ? `#${m.cells[p.id]![t]!.progress}%` : "")), `#${m.phaseTotals[p.id]}%`]),
                      ["Trade total", ...m.trades.map((t) => `#${m.tradeTotals[t]}%`), `#${m.overall}%`],
                    ],
                  ),
              )
            }
          >
            <Printer aria-hidden /> Print / PDF
          </Button>
          <Button variant="outline" onClick={() => downloadCsv(`${slug(project.name)}-floor-trade-${today}.csv`, toCsv(matrixCsv(m)))}>
            <Download aria-hidden /> Excel
          </Button>
        </div>
      </Actions>
      <Card className="gap-0 overflow-x-auto py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="bg-background sticky left-0">Phase</TableHead>
              {m.trades.map((t) => (
                <TableHead key={t} className="text-center">
                  {TRADE_LABELS[t]}
                </TableHead>
              ))}
              <TableHead className="text-center">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {m.phases.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="bg-background sticky left-0 font-medium">{p.name}</TableCell>
                {m.trades.map((t) => {
                  const c = m.cells[p.id]?.[t];
                  return (
                    <TableCell key={t} className="p-1 text-center">
                      {c ? (
                        <span className={`block rounded px-2 py-1.5 tabular-nums ${cellTone(c.progress)}`} title={`${c.count} activit${c.count === 1 ? "y" : "ies"}`}>
                          {c.progress}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  );
                })}
                <TableCell className="text-center font-semibold tabular-nums">{m.phaseTotals[p.id]}%</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="bg-background sticky left-0 font-semibold">All phases</TableCell>
              {m.trades.map((t) => (
                <TableCell key={t} className="text-center font-semibold tabular-nums">
                  {m.tradeTotals[t]}%
                </TableCell>
              ))}
              <TableCell className="text-center font-bold tabular-nums">{m.overall}%</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

/* ───────────────────────────── labour trend (FR-5.2) ───────────────────────────── */

function LabourTab() {
  useDiaryData();
  const project = useProject()!;
  const entries = useDiary((s) => s.entries);
  const activities = useData((s) => s.activities);
  const today = todayISO();
  const [days, setDays] = React.useState(30);
  const series = labourTrend(entries, activities, today, days);
  const max = Math.max(1, ...series.map((d) => d.headcount ?? 0));
  const reported = series.filter((d) => d.headcount !== null);
  const avg = reported.length ? Math.round(reported.reduce((s, d) => s + (d.headcount ?? 0), 0) / reported.length) : 0;
  const low = series.filter((d) => d.perActivity !== null && d.perActivity < 3 && d.active > 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Average daily workforce" value={avg} hint={`${reported.length} of ${days} days reported`} />
        <Tile label="Peak" value={Math.max(0, ...reported.map((d) => d.headcount ?? 0))} />
        <Tile label="Activities in progress today" value={series.at(-1)?.active ?? 0} />
        <Tile label="Thin days" value={low.length} hint="Fewer than 3 workers per active activity" tone={low.length ? "warn" : undefined} />
      </div>
      <Actions>
        <NativeSelect aria-label="Period" value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-40">
          <option value="14">Last 14 days</option>
          <option value="30">Last 30 days</option>
          <option value="60">Last 60 days</option>
          <option value="90">Last 90 days</option>
        </NativeSelect>
        <div className="ml-auto">
          <Button variant="outline" onClick={() => downloadCsv(`${slug(project.name)}-labour-${today}.csv`, toCsv(labourCsv(series)))}>
            <Download aria-hidden /> Excel
          </Button>
        </div>
      </Actions>
      <Card className="py-4">
        <CardContent>
          <div className="flex h-48 items-end gap-0.5" role="img" aria-label="Daily headcount">
            {series.map((d) => (
              <div key={d.date} className="group relative flex h-full flex-1 flex-col justify-end" title={`${formatDate(d.date)}: ${d.headcount ?? "no diary"} workers, ${d.active} activities in progress`}>
                <div
                  className={`w-full rounded-t ${d.headcount === null ? "bg-muted h-1" : d.perActivity !== null && d.perActivity < 3 && d.active > 0 ? "bg-amber-500" : "bg-primary"}`}
                  style={d.headcount === null ? undefined : { height: `${Math.max(2, (100 * d.headcount) / max)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="text-muted-foreground mt-1 flex justify-between text-[11px]">
            <span>{formatDate(series[0]!.date)}</span>
            <span>{formatDate(today)}</span>
          </div>
          <p className="text-muted-foreground mt-2 text-xs">
            Daily headcount from submitted site diaries. <span className="font-medium text-amber-600">Amber</span> = fewer than 3 workers per activity in progress
            — worth checking for under-resourcing.
          </p>
        </CardContent>
      </Card>
      {reported.length ? (
        <Card className="gap-0 overflow-x-auto py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Workers</TableHead>
                <TableHead>By trade</TableHead>
                <TableHead className="text-right">Activities in progress</TableHead>
                <TableHead className="text-right">Per activity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...reported].reverse().map((d) => (
                <TableRow key={d.date}>
                  <TableCell className="tabular-nums">{formatDate(d.date)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{d.headcount}</TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {(Object.entries(d.byTrade) as [keyof typeof TRADE_LABELS, number][]).map(([t, n]) => `${TRADE_LABELS[t]} ${n}`).join(" · ")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{d.active}</TableCell>
                  <TableCell className={`text-right tabular-nums ${d.perActivity !== null && d.perActivity < 3 && d.active > 0 ? "font-medium text-amber-600" : ""}`}>
                    {d.perActivity ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <Card className="text-muted-foreground border-dashed py-8 text-center text-sm">No submitted site diaries in this period.</Card>
      )}
    </div>
  );
}

/* ───────────────────────────── budget summary (FR-2.7) ───────────────────────────── */

function BudgetTab() {
  const status = useMoneyData();
  const project = useProject()!;
  const boq = useMoney((s) => s.boq);
  const invoices = useMoney((s) => s.invoices);
  const phases = useData((s) => s.phases);
  const today = todayISO();
  const [phaseId, setPhaseId] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const threshold = project.settings.budgetAlertPct;
  const s = budgetSummary(boq, invoices, phases, { phaseId: phaseId || undefined, from: from || undefined, to: to || undefined, thresholdPct: threshold });
  const range = from || to ? `Spend from ${from ? formatDate(from) : "the start"} to ${to ? formatDate(to) : "today"}` : "All spend to date";
  const scopeLabel = phaseId ? (phases.find((p) => p.id === phaseId)?.name ?? "") : "All phases";

  if (status === "loading" && boq.length === 0) return <div className="bg-muted h-64 animate-pulse rounded-xl" />;
  if (boq.length === 0) return <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">No BOQ yet — import it under Budget &amp; BOQ.</Card>;

  return (
    <div className="space-y-4">
      <Actions>
        <NativeSelect aria-label="Phase" value={phaseId} onChange={(e) => setPhaseId(e.target.value)} className="w-48">
          <option value="">All phases</option>
          {[...phases]
            .sort((a, b) => a.order - b.order)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </NativeSelect>
        <label className="flex items-center gap-1.5 text-sm">
          From <Input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          To <Input type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </label>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              printHtml(
                `Budget summary — ${project.name}`,
                `<h1>Budget summary</h1><p class="sub">${esc(project.name)} · ${esc(scopeLabel)} · ${esc(range)} · approved invoices, excl. tax</p>` +
                  htmlTable(
                    ["Phase", "BOQ lines", "Budget", "Spent", "Utilised"],
                    [...s.rows, s.total].map((r) => [r.label, r.lines, `#${formatINR(r.budget)}`, `#${formatINR(r.spent)}`, r.utilisedPct === null ? "" : `#${r.utilisedPct}%`]),
                  ),
              )
            }
          >
            <Printer aria-hidden /> Print / PDF
          </Button>
          <Button variant="outline" onClick={() => downloadCsv(`${slug(project.name)}-budget-summary-${today}.csv`, toCsv(budgetCsv(s)))}>
            <Download aria-hidden /> Excel
          </Button>
        </div>
      </Actions>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile label="Budget" value={formatINR(s.total.budget)} hint={`${s.total.lines} BOQ lines · ${scopeLabel}`} />
        <Tile label="Spent" value={formatINR(s.total.spent)} hint={range} />
        <Tile
          label="Utilised"
          value={s.total.utilisedPct === null ? "—" : `${s.total.utilisedPct}%`}
          tone={s.total.utilisedPct !== null && s.total.utilisedPct > 100 ? "bad" : s.total.utilisedPct !== null && s.total.utilisedPct >= threshold ? "warn" : undefined}
          hint={`Alert at ${threshold}%`}
        />
      </div>
      <Card className="gap-0 overflow-x-auto py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Phase</TableHead>
              <TableHead className="text-right">BOQ lines</TableHead>
              <TableHead className="text-right">Budget</TableHead>
              <TableHead className="text-right">Spent</TableHead>
              <TableHead>Utilised</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.rows.map((r) => (
              <TableRow key={r.key}>
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell className="text-right tabular-nums">{r.lines}</TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(r.budget)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(r.spent)}</TableCell>
                <TableCell>
                  <UtilBar value={r.utilisedPct} threshold={threshold} />
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="font-semibold">Total</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{s.total.lines}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatINR(s.total.budget)}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatINR(s.total.spent)}</TableCell>
              <TableCell>
                <UtilBar value={s.total.utilisedPct} threshold={threshold} />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <AlertTriangle className="size-3.5" aria-hidden /> Spent = approved / paid invoices (excl. tax) against BOQ lines; with dates set, only invoices dated in that range.
      </p>
    </div>
  );
}

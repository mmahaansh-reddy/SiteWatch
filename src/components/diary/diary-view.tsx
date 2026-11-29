"use client";

import * as React from "react";
import { AlertTriangle, BookOpen, CalendarPlus, Download, Pencil, Users } from "lucide-react";

import { DataReady } from "@/components/common/data-ready";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useDiary } from "@/data/diary";
import { useData } from "@/data/store";
import { labourSeries, missingDiaryDays, totalHeadcount, WEATHER_LABELS, type DiaryEntry } from "@/domain/diary";
import { toCsv } from "@/domain/schedule-csv";
import { TRADE_LABELS } from "@/domain/types";
import { usePermissions } from "@/hooks/use-permissions";
import { useDiaryData } from "@/hooks/use-module-data";
import { addDays, diffDays, formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { useCurrentUser } from "@/stores/session";

import { DiaryDialog } from "./diary-dialog";
import { DiaryPhotos } from "./diary-photos";

export function DiaryView() {
  return (
    <DataReady>
      <DiaryInner />
    </DataReady>
  );
}

type FeedItem = { kind: "entry"; date: string; entry: DiaryEntry } | { kind: "missing"; date: string };

function DiaryInner() {
  const status = useDiaryData();
  const error = useDiary((s) => s.error);
  const entries = useDiary((s) => s.entries);
  const vendors = useData((s) => s.vendors);
  const project = useData((s) => s.projects[0]);
  const user = useCurrentUser();
  const { can, canOnRecord } = usePermissions();
  const today = todayISO();

  const [from, setFrom] = React.useState(() => addDays(today, -29));
  const [to, setTo] = React.useState(today);
  const [onlyMissing, setOnlyMissing] = React.useState(false);
  const [dialog, setDialog] = React.useState<{ entry: DiaryEntry | null; date: string } | null>(null);

  const canCreate = can("diary", "create");
  const projectStart = project?.baselineStart ?? from;
  const rangeFrom = from < projectStart ? projectStart : from;
  const inRange = entries.filter((e) => e.date >= rangeFrom && e.date <= to);
  const missing = missingDiaryDays(entries, rangeFrom, to, today);
  const todays = entries.find((e) => e.date === today) ?? null;
  const submittedInRange = inRange.filter((e) => e.status === "submitted");
  const avgHeadcount = submittedInRange.length
    ? Math.round(submittedInRange.reduce((s, e) => s + totalHeadcount(e.labour), 0) / submittedInRange.length)
    : 0;
  const span = Math.max(1, Math.min(60, diffDays(rangeFrom, to) + 1));
  const series = labourSeries(entries, to, span);
  const peak = Math.max(1, ...series.map((x) => x.headcount ?? 0));

  const feed: FeedItem[] = [
    ...(onlyMissing ? [] : inRange.map((e) => ({ kind: "entry" as const, date: e.date, entry: e }))),
    // A past day that has a draft shows once: as the entry, flagged "not submitted".
    ...missing.filter((d) => onlyMissing || !inRange.some((e) => e.date === d)).map((d) => ({ kind: "missing" as const, date: d })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const canEdit = (e: DiaryEntry) => canOnRecord("diary", "edit", e.authorId === user.id);
  const vendorName = (id: string | null) => (id ? (vendors.find((v) => v.id === id)?.name ?? "") : "");

  function exportCsv() {
    const rows: unknown[][] = [["Date", "Status", "Weather", "Weather note", "Workforce", "By trade", "Equipment on site", "Visitors", "Work executed", "Author", "Submitted at"]];
    for (const e of [...inRange].sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([
        formatDate(e.date),
        e.status === "submitted" ? "Submitted" : "Draft",
        WEATHER_LABELS[e.weather],
        e.weatherNote,
        totalHeadcount(e.labour),
        e.labour.map((l) => `${TRADE_LABELS[l.trade]}${l.vendorId ? ` (${vendorName(l.vendorId)})` : ""}: ${l.headcount}`).join("; "),
        e.equipmentOnSite,
        e.visitors,
        e.workSummary,
        e.authorName,
        e.submittedAt ? formatDateTime(e.submittedAt) : "",
      ]);
    }
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `site-diary-${rangeFrom}-to-${to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <PageHeader
        title="Site diary"
        description="One entry per day: weather, workforce, equipment, visitors and work executed."
        actions={
          <>
            <Button variant="outline" onClick={exportCsv} disabled={inRange.length === 0}>
              <Download aria-hidden /> Export
            </Button>
            {canCreate ? (
              <Button onClick={() => setDialog({ entry: todays, date: today })} disabled={!!todays && !canEdit(todays)}>
                {todays ? <Pencil aria-hidden /> : <CalendarPlus aria-hidden />}
                {todays ? (todays.status === "submitted" ? "Today's entry" : "Continue today's draft") : "Write today's diary"}
              </Button>
            ) : null}
          </>
        }
      />

      {status === "error" ? <p className="text-destructive mb-4 text-sm">{error}</p> : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Today"
          value={todays ? (todays.status === "submitted" ? "Submitted" : "Draft") : "Not started"}
          tone={todays?.status === "submitted" ? "good" : undefined}
        />
        <Stat label="Entries in range" value={submittedInRange.length} />
        <Stat label="Days missing" value={missing.length} tone={missing.length > 0 ? "bad" : undefined} />
        <Stat label="Avg. workforce / day" value={avgHeadcount} />
      </div>

      <Card className="mb-4 gap-2 py-4">
        <CardContent className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5 font-medium">
              <Users className="size-4" aria-hidden /> Workforce trend
            </span>
            <span className="text-muted-foreground text-xs">
              Last {span} days · peak {peak === 1 && series.every((x) => !x.headcount) ? 0 : peak}
            </span>
          </div>
          <div className="flex h-20 items-end gap-px" role="img" aria-label="Daily workforce headcount">
            {series.map((x) => (
              <div
                key={x.date}
                title={`${formatDate(x.date)}: ${x.headcount === null ? "no diary" : `${x.headcount} people`}`}
                className={`flex-1 rounded-t-sm ${x.headcount === null ? "bg-destructive/25 h-1" : "bg-primary/80"}`}
                style={x.headcount === null ? undefined : { height: `${Math.max(4, (x.headcount / peak) * 100)}%` }}
              />
            ))}
          </div>
          <p className="text-muted-foreground text-xs">Red ticks are days with no diary.</p>
        </CardContent>
      </Card>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs">
          From
          <Input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-40" />
        </label>
        <label className="grid gap-1 text-xs">
          To
          <Input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="w-40" />
        </label>
        <div className="flex gap-1">
          {[7, 30, 90].map((n) => (
            <Button
              key={n}
              size="sm"
              variant="ghost"
              onClick={() => {
                setFrom(addDays(today, -(n - 1)));
                setTo(today);
              }}
            >
              {n}d
            </Button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-primary size-4" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
          Only missing days
        </label>
      </div>

      {status === "loading" && entries.length === 0 ? (
        <div className="bg-muted h-40 animate-pulse rounded-xl" />
      ) : feed.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
            <BookOpen className="size-6" aria-hidden />
            {onlyMissing ? "No missing days in this range." : "No diary entries in this range."}
          </CardContent>
        </Card>
      ) : (
        <ol className="space-y-3">
          {feed.map((item) =>
            item.kind === "missing" ? (
              <li key={`m-${item.date}`}>
                <div className="border-destructive/40 bg-destructive/5 flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-sm">
                  <AlertTriangle className="text-destructive size-4" aria-hidden />
                  <span className="font-medium">{formatDate(item.date)}</span>
                  <span className="text-muted-foreground">{weekday(item.date)}</span>
                  <span className="text-destructive">
                    {entries.some((e) => e.date === item.date) ? "Draft not submitted" : "No diary submitted"}
                  </span>
                  {canCreate ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto"
                      onClick={() => setDialog({ entry: entries.find((e) => e.date === item.date) ?? null, date: item.date })}
                    >
                      Fill in
                    </Button>
                  ) : null}
                </div>
              </li>
            ) : (
              <li key={item.entry.id}>
                <EntryCard entry={item.entry} overdue={item.entry.status === "draft" && item.entry.date < today} vendorName={vendorName} onEdit={canEdit(item.entry) ? () => setDialog({ entry: item.entry, date: item.date }) : undefined} />
              </li>
            ),
          )}
        </ol>
      )}

      <DiaryDialog
        open={!!dialog}
        onOpenChange={(o) => !o && setDialog(null)}
        entry={dialog?.entry ? (entries.find((e) => e.id === dialog.entry!.id) ?? dialog.entry) : null}
        date={dialog?.date ?? today}
      />
    </>
  );
}

function EntryCard({
  entry: e,
  overdue,
  vendorName,
  onEdit,
}: {
  entry: DiaryEntry;
  overdue?: boolean;
  vendorName: (id: string | null) => string;
  onEdit?: () => void;
}) {
  const total = totalHeadcount(e.labour);
  return (
    <Card className={`gap-3 py-4 ${overdue ? "border-destructive/50" : ""}`}>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{formatDate(e.date)}</span>
          <span className="text-muted-foreground text-sm">{weekday(e.date)}</span>
          <Badge variant="outline">{WEATHER_LABELS[e.weather]}</Badge>
          <Badge variant={e.status === "submitted" ? "success" : overdue ? "destructive" : "warning"}>
            {e.status === "submitted" ? "Submitted" : overdue ? "Draft — not submitted" : "Draft"}
          </Badge>
          <span className="text-muted-foreground text-xs">by {e.authorName}</span>
          {onEdit ? (
            <Button size="sm" variant="ghost" className="ml-auto" onClick={onEdit}>
              <Pencil aria-hidden /> Edit
            </Button>
          ) : null}
        </div>
        {e.weatherNote ? <p className="text-muted-foreground text-sm">Weather: {e.weatherNote}</p> : null}
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <Users className="text-muted-foreground size-4" aria-hidden />
          <span className="font-medium tabular-nums">{total} on site</span>
          {e.labour.map((l, i) => (
            <Badge key={i} variant="secondary" className="font-normal">
              {TRADE_LABELS[l.trade]}
              {l.vendorId ? ` · ${vendorName(l.vendorId)}` : ""} · {l.headcount}
            </Badge>
          ))}
        </div>
        {e.workSummary ? <p className="text-sm whitespace-pre-wrap">{e.workSummary}</p> : <p className="text-muted-foreground text-sm italic">No work summary yet.</p>}
        {e.equipmentOnSite || e.visitors ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {e.equipmentOnSite ? (
              <div>
                <dt className="text-muted-foreground text-xs">Equipment on site</dt>
                <dd className="whitespace-pre-wrap">{e.equipmentOnSite}</dd>
              </div>
            ) : null}
            {e.visitors ? (
              <div>
                <dt className="text-muted-foreground text-xs">Visitors</dt>
                <dd className="whitespace-pre-wrap">{e.visitors}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <DiaryPhotos diaryId={e.id} compact />
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "bad" | "good" }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent>
        <p className="text-muted-foreground text-xs">{label}</p>
        <p
          className={`text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-600 dark:text-emerald-400" : ""}`}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function weekday(date: string) {
  return DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

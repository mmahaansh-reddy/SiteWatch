"use client";

import * as React from "react";
import { CalendarClock, ChevronDown, ChevronRight, Download } from "lucide-react";

import { DataReady } from "@/components/common/data-ready";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import * as ops from "@/data/ops";
import { useData } from "@/data/store";
import { activityBars, ganttRange, ganttTicks, PX_PER_DAY, widthOf, xOf, type GanttZoom } from "@/domain/gantt";
import { DISPLAY_STATUS_LABELS, displayStatus, explainSlip, projectedEnd, slipDays, weightedProgress, type DisplayStatus } from "@/domain/schedule";
import { TRADE_LABELS, TRADES, type Activity, type Trade } from "@/domain/types";
import { usePermissions } from "@/hooks/use-permissions";
import { formatDate, todayISO } from "@/lib/dates";
import { useCurrentUser, useSession } from "@/stores/session";

import { useActivityPanels } from "./activity-panels";
import { downloadScheduleCsv } from "./schedule-csv";

const NAME_W = 280;
const ROW_H = 36;

const BAR_COLOR: Record<DisplayStatus, string> = {
  not_started: "bg-slate-400 dark:bg-slate-500",
  in_progress: "bg-sky-500",
  completed: "bg-emerald-500",
  on_hold: "bg-amber-500",
  delayed: "bg-red-500",
};

export function GanttView() {
  return (
    <DataReady>
      <GanttInner />
    </DataReady>
  );
}

function GanttInner() {
  const projectId = useSession((s) => s.currentProjectId) ?? "";
  const actor = useCurrentUser();
  const { canOnRecord } = usePermissions();
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const all = useData((s) => s.activities);
  const panels = useActivityPanels();
  const today = todayISO();

  const [zoom, setZoom] = React.useState<GanttZoom>("month");
  const [phaseFilter, setPhaseFilter] = React.useState("");
  const [tradeFilter, setTradeFilter] = React.useState<Trade | "">("");
  const [vendorFilter, setVendorFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<DisplayStatus | "">("");
  const [showBaseline, setShowBaseline] = React.useState(true);
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const scroller = React.useRef<HTMLDivElement>(null);

  const visible = React.useMemo(
    () => all.filter((a) => a.projectId === projectId && canOnRecord("schedule", "view", ops.isOwnActivity(actor, a))),
    [all, projectId, actor, canOnRecord],
  );
  const filtered = visible.filter(
    (a) =>
      (!phaseFilter || a.phaseId === phaseFilter) &&
      (!tradeFilter || a.trade === tradeFilter) &&
      (!vendorFilter || a.vendorId === vendorFilter) &&
      (!statusFilter || displayStatus(a, today) === statusFilter),
  );

  const ppd = PX_PER_DAY[zoom];
  const range = React.useMemo(() => ganttRange(visible, today), [visible, today]);
  const ticks = React.useMemo(() => ganttTicks(range, zoom), [range, zoom]);
  const width = range.days * ppd;
  const todayX = xOf(range, today, ppd);

  const projectPhases = phases.filter((p) => p.projectId === projectId).sort((a, b) => a.order - b.order);
  const groups = projectPhases
    .map((phase) => ({ phase, rows: filtered.filter((a) => a.phaseId === phase.id).sort((a, b) => a.order - b.order) }))
    .filter((g) => g.rows.length > 0);

  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "";

  const scrollToToday = React.useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: Math.max(0, todayX - (el.clientWidth - NAME_W) / 3), behavior: "smooth" });
  }, [todayX]);
  // Open on "today" rather than the first month of the project.
  const didScroll = React.useRef(false);
  React.useEffect(() => {
    if (!didScroll.current && visible.length > 0) {
      didScroll.current = true;
      const el = scroller.current;
      if (el) el.scrollLeft = Math.max(0, todayX - (el.clientWidth - NAME_W) / 3);
    }
  }, [visible.length, todayX]);
  React.useEffect(() => {
    // Keep "today" in view when zoom changes.
    scrollToToday();
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <PageHeader
        title="Gantt chart"
        description="Baseline vs plan vs actual for every activity. Click a bar for details."
        actions={
          <>
            <Button variant="outline" onClick={scrollToToday}>
              <CalendarClock aria-hidden /> Today
            </Button>
            <Button variant="outline" onClick={() => downloadScheduleCsv(filtered)}>
              <Download aria-hidden /> Export
            </Button>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <NativeSelect value={zoom} onChange={(e) => setZoom(e.target.value as GanttZoom)} aria-label="Zoom">
          <option value="week">Weeks</option>
          <option value="month">Months</option>
          <option value="quarter">Quarters</option>
        </NativeSelect>
        <NativeSelect value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)} aria-label="Filter by phase">
          <option value="">All phases</option>
          {projectPhases.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={tradeFilter} onChange={(e) => setTradeFilter(e.target.value as Trade | "")} aria-label="Filter by trade">
          <option value="">All trades</option>
          {TRADES.map((t) => (
            <option key={t} value={t}>
              {TRADE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} aria-label="Filter by vendor">
          <option value="">All vendors</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as DisplayStatus | "")} aria-label="Filter by status">
          <option value="">All statuses</option>
          {(Object.keys(DISPLAY_STATUS_LABELS) as DisplayStatus[]).map((s) => (
            <option key={s} value={s}>
              {DISPLAY_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showBaseline} onChange={(e) => setShowBaseline(e.target.checked)} className="accent-primary size-4" />
          Show baseline
        </label>
      </div>

      <Legend />

      {groups.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">
          {visible.length === 0 ? "No activities to show yet." : "No activities match these filters."}
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <div ref={scroller} className="relative max-h-[calc(100dvh-260px)] min-h-[320px] overflow-auto overscroll-contain">
            <div style={{ width: NAME_W + width }} className="relative">
              {/* Axis */}
              <div className="bg-background sticky top-0 z-20 flex h-10 border-b">
                <div style={{ width: NAME_W }} className="bg-background sticky left-0 z-10 flex items-end border-r px-3 pb-1.5 text-xs font-medium">
                  Activity
                </div>
                <div className="relative" style={{ width }}>
                  {ticks.map((t) => (
                    <div
                      key={t.date}
                      style={{ left: t.x }}
                      className={`absolute top-0 h-full border-l ${t.major ? "border-border" : "border-border/40"}`}
                    >
                      <span className={`absolute bottom-1.5 left-1 text-[11px] whitespace-nowrap ${t.major ? "font-medium" : "text-muted-foreground"}`}>
                        {t.label}
                      </span>
                    </div>
                  ))}
                  <div style={{ left: todayX }} className="absolute top-0 h-full w-px bg-red-500">
                    <span className="absolute top-0.5 -translate-x-1/2 rounded bg-red-500 px-1 text-[10px] font-medium text-white">Today</span>
                  </div>
                </div>
              </div>

              {/* Grid lines + today line behind the rows */}
              <div className="pointer-events-none absolute top-10 bottom-0" style={{ left: NAME_W, width }} aria-hidden>
                {ticks.map((t) => (
                  <div key={t.date} style={{ left: t.x }} className={`absolute inset-y-0 border-l ${t.major ? "border-border/70" : "border-border/30"}`} />
                ))}
                <div style={{ left: todayX }} className="absolute inset-y-0 w-px bg-red-500/70" />
              </div>

              {groups.map(({ phase, rows }) => {
                const open = !collapsed.has(phase.id);
                const start = rows.reduce((m, a) => (a.plannedStart < m ? a.plannedStart : m), rows[0]!.plannedStart);
                const end = rows.reduce((m, a) => {
                  const f = a.actualEnd ?? projectedEnd(a, today);
                  return f > m ? f : m;
                }, rows[0]!.plannedEnd);
                const pct = weightedProgress(rows);
                return (
                  <div key={phase.id} role="rowgroup">
                    <div className="bg-muted/60 relative flex border-b" style={{ height: ROW_H }}>
                      <button
                        onClick={() => toggle(phase.id)}
                        style={{ width: NAME_W }}
                        className="bg-muted sticky left-0 z-10 flex items-center gap-1.5 border-r px-2 text-left text-sm font-semibold"
                        aria-expanded={open}
                      >
                        {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                        <span className="truncate">{phase.name}</span>
                        <span className="text-muted-foreground ml-auto text-xs font-normal tabular-nums">{pct}%</span>
                      </button>
                      <div className="relative" style={{ width }}>
                        <div
                          className="bg-foreground/70 absolute top-1/2 h-2 -translate-y-1/2 rounded-sm"
                          style={{ left: xOf(range, start, ppd), width: widthOf(start, end, ppd) }}
                          title={`${phase.name}: ${formatDate(start)} → ${formatDate(end)}`}
                        />
                      </div>
                    </div>
                    {open
                      ? rows.map((a) => (
                          <GanttRow
                            key={a.id}
                            a={a}
                            today={today}
                            range={range}
                            ppd={ppd}
                            width={width}
                            showBaseline={showBaseline}
                            vendor={vendorName(a.vendorId)}
                            onOpen={() => panels.open(a.id)}
                          />
                        ))
                      : null}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
      <p className="text-muted-foreground mt-2 text-xs">
        {filtered.length} of {visible.length} activities · {formatDate(range.start)} → {formatDate(range.end)}
      </p>
      {panels.element}
    </>
  );
}

function GanttRow({
  a,
  today,
  range,
  ppd,
  width,
  showBaseline,
  vendor,
  onOpen,
}: {
  a: Activity;
  today: string;
  range: ReturnType<typeof ganttRange>;
  ppd: number;
  width: number;
  showBaseline: boolean;
  vendor: string;
  onOpen: () => void;
}) {
  const status = displayStatus(a, today);
  const bars = activityBars(a, range, ppd, today);
  const slip = slipDays(a, today);
  const main = bars.actual ?? bars.planned;
  const title = [
    a.name,
    `Planned ${formatDate(a.plannedStart)} → ${formatDate(a.plannedEnd)}`,
    a.actualStart ? `Actual ${formatDate(a.actualStart)} → ${a.actualEnd ? formatDate(a.actualEnd) : `${formatDate(projectedEnd(a, today))} (projected)`}` : null,
    `${a.progress}% · ${DISPLAY_STATUS_LABELS[status]}${slip > 0 ? ` · ${slip}d late` : ""}`,
    ...(slip !== 0 ? ["", ...explainSlip(a, today, "plan")] : []),
    vendor || null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="hover:bg-muted/40 group relative flex border-b" style={{ height: ROW_H }}>
      <button
        onClick={onOpen}
        style={{ width: NAME_W }}
        className="bg-background group-hover:bg-muted sticky left-0 z-10 flex min-w-0 flex-col justify-center border-r px-3 pl-8 text-left"
      >
        <span className="truncate text-sm">{a.name}</span>
        {vendor ? <span className="text-muted-foreground truncate text-[11px] leading-tight">{vendor}</span> : null}
      </button>
      <div className="relative" style={{ width }}>
        {showBaseline && bars.baseline ? (
          <div
            className="absolute bottom-1 h-1 rounded-full bg-slate-400/70"
            style={{ left: bars.baseline.x, width: bars.baseline.w }}
            aria-hidden
          />
        ) : null}
        {bars.actual ? (
          <div
            className="border-foreground/30 absolute top-1.5 h-[9px] rounded-sm border border-dashed"
            style={{ left: bars.planned.x, width: bars.planned.w }}
            aria-hidden
          />
        ) : null}
        <button
          onClick={onOpen}
          title={title}
          aria-label={title.replace(/\n/g, ", ")}
          className={`absolute ${bars.actual ? "top-[15px] h-3.5" : "top-1/2 h-4 -translate-y-1/2"} overflow-hidden rounded-sm ${BAR_COLOR[status]} ${
            bars.actual?.projected ? "opacity-90" : ""
          } ring-offset-background focus-visible:ring-ring cursor-pointer focus-visible:ring-2 focus-visible:outline-none`}
          style={{ left: main.x, width: main.w }}
        >
          {a.status !== "completed" && a.progress > 0 ? (
            <span className="absolute inset-y-0 left-0 bg-black/25" style={{ width: bars.progressW }} />
          ) : null}
          {bars.actual?.projected ? (
            <span
              className="absolute inset-y-0 right-0 bg-[repeating-linear-gradient(135deg,transparent_0_3px,rgba(255,255,255,.45)_3px_6px)]"
              style={{ width: Math.max(0, main.w - widthOf(a.actualStart!, today < a.actualStart! ? a.actualStart! : today, ppd)) }}
            />
          ) : null}
        </button>
        {main.w > 0 ? (
          <span
            className="text-muted-foreground pointer-events-none absolute top-1/2 -translate-y-1/2 text-[11px] whitespace-nowrap tabular-nums"
            style={{ left: main.x + main.w + 6 }}
          >
            {a.progress}%{slip > 0 ? <span className="text-destructive"> · +{slip}d</span> : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Legend() {
  const item = (cls: string, label: string) => (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-5 rounded-sm ${cls}`} aria-hidden />
      {label}
    </span>
  );
  return (
    <div className="text-muted-foreground mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {item(BAR_COLOR.completed, "Completed")}
      {item(BAR_COLOR.in_progress, "In progress")}
      {item(BAR_COLOR.delayed, "Delayed")}
      {item(BAR_COLOR.on_hold, "On hold")}
      {item(BAR_COLOR.not_started, "Not started")}
      {item("border border-dashed border-foreground/40", "Plan (when actual differs)")}
      {item("h-1 bg-slate-400/70", "Baseline (when re-planned)")}
      {item("bg-[repeating-linear-gradient(135deg,#0ea5e9_0_3px,#bae6fd_3px_6px)]", "Projected")}
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-px bg-red-500" aria-hidden /> Today
      </span>
    </div>
  );
}

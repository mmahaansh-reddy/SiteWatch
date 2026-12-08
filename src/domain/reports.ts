/**
 * Reports (FR-2.7, FR-5.2, FR-6.2–6.5). Pure functions — no I/O — so the numbers are unit-tested.
 */
import { addDays, formatDate } from "@/lib/dates";

import { actualByItem, budgetLine, type BoqItem, type Invoice } from "./budget";
import { totalHeadcount, WEATHER_LABELS, type DiaryEntry } from "./diary";
import { projectedEnd, slipDays, weightedProgress } from "./schedule";
import { REMARK_KIND_LABELS, TRADE_LABELS, type Activity, type ISODate, type Phase, type Remark, type Trade } from "./types";

/* ───────────────────────────── critical delays (FR-6.3) ───────────────────────────── */

export interface DelayRow {
  activity: Activity;
  projectedEnd: ISODate;
  daysLate: number;
}

/** Open activities projected to finish more than `thresholdDays` after their planned end, worst first. */
export function criticalDelays(activities: Activity[], today: ISODate, thresholdDays: number): DelayRow[] {
  return activities
    .filter((a) => a.status !== "completed")
    .map((a) => ({ activity: a, projectedEnd: projectedEnd(a, today), daysLate: slipDays(a, today) }))
    .filter((r) => r.daysLate > thresholdDays)
    .sort((x, y) => y.daysLate - x.daysLate || x.activity.plannedEnd.localeCompare(y.activity.plannedEnd));
}

/* ───────────────────────────── floor × trade (FR-6.4) ───────────────────────────── */

export interface MatrixCell {
  progress: number;
  count: number;
}

export interface ProgressMatrix {
  phases: Phase[];
  trades: Trade[];
  /** cells[phaseId][trade] — absent when the phase has no activity of that trade */
  cells: Record<string, Partial<Record<Trade, MatrixCell>>>;
  phaseTotals: Record<string, number>;
  tradeTotals: Partial<Record<Trade, number>>;
  overall: number;
}

/** Duration-weighted % complete for every phase × trade that has work. */
export function progressMatrix(phases: Phase[], activities: Activity[]): ProgressMatrix {
  const trades = [...new Set(activities.map((a) => a.trade))].sort((a, b) => TRADE_LABELS[a].localeCompare(TRADE_LABELS[b]));
  const ordered = [...phases].sort((a, b) => a.order - b.order).filter((p) => activities.some((a) => a.phaseId === p.id));
  const cells: ProgressMatrix["cells"] = {};
  const phaseTotals: Record<string, number> = {};
  for (const p of ordered) {
    const inPhase = activities.filter((a) => a.phaseId === p.id);
    phaseTotals[p.id] = weightedProgress(inPhase);
    cells[p.id] = {};
    for (const t of trades) {
      const list = inPhase.filter((a) => a.trade === t);
      if (list.length) cells[p.id]![t] = { progress: weightedProgress(list), count: list.length };
    }
  }
  const tradeTotals: ProgressMatrix["tradeTotals"] = {};
  for (const t of trades) tradeTotals[t] = weightedProgress(activities.filter((a) => a.trade === t));
  return { phases: ordered, trades, cells, phaseTotals, tradeTotals, overall: weightedProgress(activities) };
}

/* ───────────────────────────── labour trend (FR-5.2) ───────────────────────────── */

export interface LabourDay {
  date: ISODate;
  /** null = no diary submitted that day */
  headcount: number | null;
  byTrade: Partial<Record<Trade, number>>;
  /** activities being worked on that day (started, not finished) */
  active: number;
  /** headcount per active activity — low values hint at under-resourcing */
  perActivity: number | null;
}

export function labourTrend(entries: DiaryEntry[], activities: Activity[], end: ISODate, days: number): LabourDay[] {
  const byDate = new Map(entries.filter((e) => e.status === "submitted").map((e) => [e.date, e]));
  const out: LabourDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(end, -i);
    const e = byDate.get(date);
    const byTrade: Partial<Record<Trade, number>> = {};
    for (const l of e?.labour ?? []) byTrade[l.trade] = (byTrade[l.trade] ?? 0) + l.headcount;
    const active = activities.filter((a) => a.actualStart && a.actualStart <= date && (!a.actualEnd || a.actualEnd >= date)).length;
    const headcount = e ? totalHeadcount(e.labour) : null;
    out.push({ date, headcount, byTrade, active, perActivity: headcount !== null && active > 0 ? Math.round((10 * headcount) / active) / 10 : null });
  }
  return out;
}

/* ───────────────────────────── budget summary (FR-2.7) ───────────────────────────── */

export interface BudgetSummaryRow {
  key: string;
  label: string;
  budget: number;
  spent: number;
  utilisedPct: number | null;
  lines: number;
}

/**
 * Budget vs approved spend per phase (or one phase). With a date range, spend counts only invoices
 * dated inside it — "what did we spend in November on the first floor?".
 */
export function budgetSummary(
  boq: BoqItem[],
  invoices: Invoice[],
  phases: Phase[],
  opts: { phaseId?: string; from?: ISODate; to?: ISODate; thresholdPct: number },
): { rows: BudgetSummaryRow[]; total: BudgetSummaryRow } {
  const inRange = invoices.filter((i) => (!opts.from || i.date >= opts.from) && (!opts.to || i.date <= opts.to));
  const spend = actualByItem(inRange);
  const items = boq.filter((b) => !opts.phaseId || b.phaseId === opts.phaseId);
  const groups = new Map<string, BudgetSummaryRow>();
  const name = (id: string | null) => (id ? (phases.find((p) => p.id === id)?.name ?? "Phase") : "Not linked to a phase");
  for (const b of items) {
    const line = budgetLine(b, spend.get(b.id) ?? 0, opts.thresholdPct);
    const key = b.phaseId ?? "none";
    const g = groups.get(key) ?? { key, label: name(b.phaseId), budget: 0, spent: 0, utilisedPct: null, lines: 0 };
    g.budget += line.budget;
    g.spent += line.actual;
    g.lines += 1;
    groups.set(key, g);
  }
  const order = (k: string) => (k === "none" ? 1e9 : (phases.find((p) => p.id === k)?.order ?? 1e8));
  const rows = [...groups.values()]
    .sort((a, b) => order(a.key) - order(b.key))
    .map((g) => ({ ...g, utilisedPct: g.budget > 0 ? Math.round((1000 * g.spent) / g.budget) / 10 : null }));
  const t = rows.reduce((s, r) => ({ ...s, budget: s.budget + r.budget, spent: s.spent + r.spent, lines: s.lines + r.lines }), {
    key: "total",
    label: "Total",
    budget: 0,
    spent: 0,
    utilisedPct: null as number | null,
    lines: 0,
  });
  t.utilisedPct = t.budget > 0 ? Math.round((1000 * t.spent) / t.budget) / 10 : null;
  return { rows, total: t };
}

/* ───────────────────────────── daily progress report (FR-6.2) ───────────────────────────── */

export interface DprInput {
  projectName: string;
  date: ISODate;
  entry: DiaryEntry | null;
  /** activities updated / started / finished that day */
  touched: Activity[];
  remarks: Remark[];
  photoCount: number;
  delays: DelayRow[];
  overallProgress: number;
  vendorName: (id: string | null) => string;
}

/** Plain-text DPR for WhatsApp / email (WhatsApp *bold* markers). */
export function dprText(d: DprInput): string {
  const L: string[] = [];
  L.push(`*Daily Progress Report — ${d.projectName}*`);
  L.push(`${formatDate(d.date)} · Overall ${d.overallProgress}% complete`);
  if (d.entry) {
    L.push("");
    L.push(`Weather: ${WEATHER_LABELS[d.entry.weather]}${d.entry.weatherNote ? ` (${d.entry.weatherNote})` : ""}`);
    const total = totalHeadcount(d.entry.labour);
    if (total > 0) {
      const parts = d.entry.labour.map((l) => `${TRADE_LABELS[l.trade]} ${l.headcount}${l.vendorId ? ` (${d.vendorName(l.vendorId)})` : ""}`);
      L.push(`Workforce: ${total} — ${parts.join(", ")}`);
    }
    if (d.entry.equipmentOnSite) L.push(`Equipment: ${d.entry.equipmentOnSite}`);
    if (d.entry.visitors) L.push(`Visitors: ${d.entry.visitors}`);
  } else {
    L.push("", "(No site diary submitted for this day.)");
  }
  if (d.touched.length) {
    L.push("", "*Work progress*");
    for (const a of d.touched) {
      const what = a.actualEnd === d.date ? "completed" : a.actualStart === d.date ? `started — ${a.progress}%` : `${a.progress}%`;
      L.push(`• ${a.name}: ${what}`);
    }
  }
  if (d.entry?.workSummary.trim()) L.push("", "*Work executed*", d.entry.workSummary.trim());
  const issues = d.remarks.filter((r) => r.kind !== "note");
  if (issues.length) {
    L.push("", "*Issues*");
    for (const r of issues) L.push(`• ${REMARK_KIND_LABELS[r.kind]}: ${r.text}`);
  }
  if (d.delays.length) {
    L.push("", `*Critical delays (${d.delays.length})*`);
    for (const r of d.delays.slice(0, 5)) L.push(`• ${r.activity.name} — ${r.daysLate} days late`);
    if (d.delays.length > 5) L.push(`…and ${d.delays.length - 5} more`);
  }
  if (d.photoCount) L.push("", `${d.photoCount} progress photo(s) in SiteWatch.`);
  return L.join("\n");
}

/* ───────────────────────────── CSV rows (FR-6.5) ───────────────────────────── */

export function delaysCsv(rows: DelayRow[], phaseName: (id: string) => string, vendorName: (id: string | null) => string): unknown[][] {
  return [
    ["Activity", "Phase", "Trade", "Vendor", "Planned finish", "Projected finish", "Days late", "% complete"],
    ...rows.map((r) => [
      r.activity.name,
      phaseName(r.activity.phaseId),
      TRADE_LABELS[r.activity.trade],
      vendorName(r.activity.vendorId),
      r.activity.plannedEnd,
      r.projectedEnd,
      r.daysLate,
      r.activity.progress,
    ]),
  ];
}

export function matrixCsv(m: ProgressMatrix): unknown[][] {
  return [
    ["Phase", ...m.trades.map((t) => TRADE_LABELS[t]), "Phase total"],
    ...m.phases.map((p) => [p.name, ...m.trades.map((t) => m.cells[p.id]?.[t]?.progress ?? ""), m.phaseTotals[p.id]]),
    ["Trade total", ...m.trades.map((t) => m.tradeTotals[t] ?? ""), m.overall],
  ];
}

export function budgetCsv(s: ReturnType<typeof budgetSummary>): unknown[][] {
  const rupees = (p: number) => (p / 100).toFixed(2);
  return [
    ["Phase", "BOQ lines", "Budget (₹)", "Spent (₹)", "Utilised %"],
    ...[...s.rows, s.total].map((r) => [r.label, r.lines, rupees(r.budget), rupees(r.spent), r.utilisedPct ?? ""]),
  ];
}

export function labourCsv(days: LabourDay[]): unknown[][] {
  const trades = [...new Set(days.flatMap((d) => Object.keys(d.byTrade) as Trade[]))];
  return [
    ["Date", "Headcount", ...trades.map((t) => TRADE_LABELS[t]), "Activities in progress", "Workers per activity"],
    ...days.map((d) => [d.date, d.headcount ?? "", ...trades.map((t) => d.byTrade[t] ?? ""), d.active, d.perActivity ?? ""]),
  ];
}


/**
 * Budget & BOQ (FR-2.1–2.7, FR-4.3) and the phase-linked payment schedule (FR-14.1–14.5).
 * Pure functions — unit-tested. Money is integer paise throughout.
 */
import { addDays, diffDays, isValidISODate } from "@/lib/dates";

import { parseFlexibleDate, parseTrade } from "./schedule-csv";
import { projectedEnd, weightedProgress } from "./schedule";
import { TRADE_LABELS, type Activity, type ISODate, type Phase, type Trade, type Vendor } from "./types";

/* ───────────────────────────── types ───────────────────────────── */

export interface BoqItem {
  id: string;
  code: string;
  description: string;
  trade: Trade;
  phaseId: string | null;
  activityId: string | null;
  unit: string;
  baselineQty: number;
  /** paise per unit */
  baselineRate: number;
  currentQty: number;
  currentRate: number;
  /** Quantity executed to date. */
  actualQty: number;
  order: number;
}

export type InvoiceStatus = "submitted" | "approved" | "rejected" | "partially_paid" | "paid";
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  partially_paid: "Partly paid",
  paid: "Paid",
};
/** Statuses that count as spend (FR-2.4). */
export const SPENT: InvoiceStatus[] = ["approved", "partially_paid", "paid"];

export interface Invoice {
  id: string;
  vendorId: string;
  workOrderId: string | null;
  boqItemId: string | null;
  number: string;
  date: ISODate;
  /** excl. tax */
  amount: number;
  tax: number;
  description: string;
  status: InvoiceStatus;
  submittedBy: string;
  submittedByName: string;
  submittedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string;
}

export type WorkOrderStatus = "draft" | "active" | "completed" | "terminated";
export interface WorkOrder {
  id: string;
  vendorId: string;
  number: string;
  title: string;
  scope: string;
  contractValue: number;
  retentionPct: number;
  startDate: ISODate | null;
  endDate: ISODate | null;
  status: WorkOrderStatus;
}

export type MilestoneStatus = "not_due" | "due" | "approved" | "paid";
export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  not_due: "Not due",
  due: "Due",
  approved: "Approved",
  paid: "Paid",
};

export interface Milestone {
  id: string;
  workOrderId: string;
  label: string;
  pctOfContract: number | null;
  amount: number;
  triggerPhaseId: string | null;
  triggerActivityId: string | null;
  status: MilestoneStatus;
  dueAt: string | null;
  triggeredProgress: number | null;
  approvedByName: string | null;
  approvedAt: string | null;
  paidOn: ISODate | null;
  offTriggerReason: string;
  order: number;
}

export interface Payment {
  id: string;
  vendorId: string;
  invoiceId: string | null;
  milestoneId: string | null;
  amount: number;
  paidOn: ISODate;
  mode: string;
  reference: string;
  recordedByName: string;
  createdAt: string;
}

export const PAYMENT_MODES = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash", "Other"] as const;

/* ───────────────────────────── BOQ lines ───────────────────────────── */

export const amountOf = (qty: number, rate: number) => Math.round(qty * rate);

export interface BudgetLine {
  item: BoqItem;
  baseline: number;
  /** Current budget (after implemented change orders). */
  budget: number;
  /** Value of work executed: actual qty × current rate. */
  executed: number;
  /** Approved invoices (excl. tax). */
  actual: number;
  remaining: number;
  /** actual / budget, % (null when budget is 0). */
  utilisedPct: number | null;
  /** actual − executed: positive = billed ahead of work done. */
  costVariance: number;
  alert: "over" | "near" | null;
}

/** Approved spend (excl. tax) per BOQ item. */
export function actualByItem(invoices: Pick<Invoice, "boqItemId" | "amount" | "status">[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of invoices) {
    if (i.boqItemId && SPENT.includes(i.status)) m.set(i.boqItemId, (m.get(i.boqItemId) ?? 0) + i.amount);
  }
  return m;
}

export function budgetLine(item: BoqItem, actual: number, thresholdPct: number): BudgetLine {
  const budget = amountOf(item.currentQty, item.currentRate);
  const utilisedPct = budget > 0 ? Math.round((1000 * actual) / budget) / 10 : null;
  return {
    item,
    baseline: amountOf(item.baselineQty, item.baselineRate),
    budget,
    executed: amountOf(item.actualQty, item.currentRate),
    actual,
    remaining: budget - actual,
    utilisedPct,
    costVariance: actual - amountOf(item.actualQty, item.currentRate),
    alert: alertFor(utilisedPct, actual, budget, item, thresholdPct),
  };
}

/**
 * FR-2.5: over budget always alerts; crossing the threshold alerts while work is still running.
 * A finished line billed within budget is closed out, not flagged.
 */
function alertFor(utilisedPct: number | null, actual: number, budget: number, item: BoqItem, thresholdPct: number): BudgetLine["alert"] {
  if (utilisedPct === null) return actual > 0 ? "over" : null;
  if (actual > budget) return "over";
  const finished = item.currentQty > 0 && item.actualQty >= item.currentQty;
  if (finished) return null;
  return utilisedPct >= thresholdPct ? "near" : null;
}

export interface Rollup {
  key: string;
  label: string;
  baseline: number;
  budget: number;
  executed: number;
  actual: number;
  utilisedPct: number | null;
  /** (actual − budget) / budget, %. Negative = under budget so far. */
  variancePct: number | null;
  lines: number;
  alerts: number;
}

function finish(r: Omit<Rollup, "utilisedPct" | "variancePct">): Rollup {
  return {
    ...r,
    utilisedPct: r.budget > 0 ? Math.round((1000 * r.actual) / r.budget) / 10 : null,
    variancePct: r.budget > 0 ? Math.round((1000 * (r.actual - r.budget)) / r.budget) / 10 : null,
  };
}

/**
 * FR-2.4 roll-up. Work-order bills not tied to a BOQ line (`unallocated`) are added to the
 * project total and, by trade, to the billing vendor's trade, so spend is never lost.
 */
export function rollupBy(
  lines: BudgetLine[],
  by: "phase" | "trade",
  ctx: { phases: Pick<Phase, "id" | "name" | "order">[]; unallocated?: { trade: Trade; amount: number }[] },
): Rollup[] {
  const groups = new Map<string, Omit<Rollup, "utilisedPct" | "variancePct">>();
  const label = (key: string) =>
    by === "trade" ? (TRADE_LABELS[key as Trade] ?? key) : (ctx.phases.find((p) => p.id === key)?.name ?? "Not phase-specific");
  const get = (key: string) => {
    let g = groups.get(key);
    if (!g) {
      g = { key, label: label(key), baseline: 0, budget: 0, executed: 0, actual: 0, lines: 0, alerts: 0 };
      groups.set(key, g);
    }
    return g;
  };
  for (const l of lines) {
    const g = get(by === "phase" ? (l.item.phaseId ?? "none") : l.item.trade);
    g.baseline += l.baseline;
    g.budget += l.budget;
    g.executed += l.executed;
    g.actual += l.actual;
    g.lines += 1;
    if (l.alert) g.alerts += 1;
  }
  for (const u of ctx.unallocated ?? []) get(by === "phase" ? "none" : u.trade).actual += u.amount;
  const order = new Map(ctx.phases.map((p) => [p.id, p.order]));
  return [...groups.values()]
    .map(finish)
    .sort((a, b) =>
      by === "phase" ? (order.get(a.key) ?? 999) - (order.get(b.key) ?? 999) : b.budget - a.budget || a.label.localeCompare(b.label),
    );
}

export function projectTotal(lines: BudgetLine[], unallocated = 0): Rollup {
  return finish({
    key: "project",
    label: "Project",
    baseline: lines.reduce((s, l) => s + l.baseline, 0),
    budget: lines.reduce((s, l) => s + l.budget, 0),
    executed: lines.reduce((s, l) => s + l.executed, 0),
    actual: lines.reduce((s, l) => s + l.actual, 0) + unallocated,
    lines: lines.length,
    alerts: lines.filter((l) => l.alert).length,
  });
}

/** Approved work-order bills with no BOQ line, attributed to the vendor's trade. */
export function unallocatedSpend(invoices: Invoice[], vendors: Pick<Vendor, "id" | "trade">[], range?: { from?: ISODate; to?: ISODate }) {
  return invoices
    .filter((i) => !i.boqItemId && SPENT.includes(i.status) && inRange(i.date, range))
    .map((i) => ({ trade: vendors.find((v) => v.id === i.vendorId)?.trade ?? ("general" as Trade), amount: i.amount }));
}

export function inRange(date: ISODate, range?: { from?: ISODate; to?: ISODate }) {
  return (!range?.from || date >= range.from) && (!range?.to || date <= range.to);
}

/* ───────────────────────────── invoices & payments ───────────────────────────── */

export const invoiceTotal = (i: Pick<Invoice, "amount" | "tax">) => i.amount + i.tax;

export function paidOn(payments: Pick<Payment, "invoiceId" | "milestoneId" | "amount">[], ref: { invoiceId?: string; milestoneId?: string }) {
  return payments
    .filter((p) => (ref.invoiceId ? p.invoiceId === ref.invoiceId : p.milestoneId === ref.milestoneId))
    .reduce((s, p) => s + p.amount, 0);
}

export function invoiceOutstanding(i: Invoice, payments: Payment[]) {
  return SPENT.includes(i.status) ? invoiceTotal(i) - paidOn(payments, { invoiceId: i.id }) : 0;
}

export interface VendorBalance {
  vendorId: string;
  contract: number;
  invoiced: number;
  approved: number;
  milestonesApproved: number;
  paid: number;
  /** Approved (invoices + milestones) not yet paid. */
  outstanding: number;
  /** Submitted, waiting for the PM. */
  pending: number;
}

/** FR-4.3: Invoiced / Approved / Paid / Outstanding per vendor (incl. tax). */
export function vendorBalances(
  vendors: Pick<Vendor, "id">[],
  workOrders: WorkOrder[],
  invoices: Invoice[],
  milestones: Milestone[],
  payments: Payment[],
): VendorBalance[] {
  return vendors
    .map((v) => {
      const inv = invoices.filter((i) => i.vendorId === v.id && i.status !== "rejected");
      const wos = new Set(workOrders.filter((w) => w.vendorId === v.id).map((w) => w.id));
      const ms = milestones.filter((m) => wos.has(m.workOrderId) && (m.status === "approved" || m.status === "paid"));
      const approved = inv.filter((i) => SPENT.includes(i.status)).reduce((s, i) => s + invoiceTotal(i), 0);
      const milestonesApproved = ms.reduce((s, m) => s + m.amount, 0);
      const paid = payments.filter((p) => p.vendorId === v.id).reduce((s, p) => s + p.amount, 0);
      return {
        vendorId: v.id,
        contract: workOrders.filter((w) => w.vendorId === v.id && w.status !== "terminated").reduce((s, w) => s + w.contractValue, 0),
        invoiced: inv.reduce((s, i) => s + invoiceTotal(i), 0),
        approved,
        milestonesApproved,
        paid,
        outstanding: Math.max(0, approved + milestonesApproved - paid),
        pending: inv.filter((i) => i.status === "submitted").reduce((s, i) => s + invoiceTotal(i), 0),
      };
    })
    .filter((b) => b.contract || b.invoiced || b.paid || b.milestonesApproved);
}

/* ───────────────────────────── milestones (FR-14) ───────────────────────────── */

/** An advance: a milestone not tied to any phase or activity — due as soon as it's added. */
export const isAdvance = (m: Pick<Milestone, "triggerActivityId" | "triggerPhaseId">) => !m.triggerActivityId && !m.triggerPhaseId;

/** Live % completion of a milestone's trigger (FR-14.3). */
export function triggerProgress(m: Pick<Milestone, "triggerActivityId" | "triggerPhaseId">, activities: Activity[]): number {
  if (m.triggerActivityId) return activities.find((a) => a.id === m.triggerActivityId)?.progress ?? 0;
  if (!m.triggerPhaseId) return 100; // advance: not tied to work
  return weightedProgress(activities.filter((a) => a.phaseId === m.triggerPhaseId));
}

/**
 * FR-14.4: when the milestone is likely to fall due. Due/approved milestones are due now
 * (their due date); open ones follow the trigger's projected finish (actual end if done).
 */
export function projectedDueDate(
  m: Pick<Milestone, "status" | "dueAt" | "triggerActivityId" | "triggerPhaseId">,
  activities: Activity[],
  today: ISODate,
): ISODate | null {
  if (m.status !== "not_due") return m.dueAt ? istDate(m.dueAt) : today;
  const acts = m.triggerActivityId
    ? activities.filter((a) => a.id === m.triggerActivityId)
    : activities.filter((a) => a.phaseId === m.triggerPhaseId);
  if (acts.length === 0) return null;
  return acts.map((a) => a.actualEnd ?? projectedEnd(a, today)).sort().at(-1)!;
}

const istDate = (ts: string) => new Date(new Date(ts).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** Days after falling due beyond which a payment counts as "behind" its trigger (FR-14.5). */
export const LATE_PAYMENT_DAYS = 15;

/** Was/will this payment be ahead of or behind its trigger? */
export function paymentTiming(
  m: Pick<Milestone, "status" | "dueAt" | "offTriggerReason">,
  payDate: ISODate,
): "ahead" | "behind" | "on_time" {
  if (!m.dueAt) return "ahead";
  return diffDays(istDate(m.dueAt), payDate) > LATE_PAYMENT_DAYS ? "behind" : "on_time";
}

export interface CashflowMonth {
  month: string; // YYYY-MM
  label: string;
  dueNow: number;
  projected: number;
  items: { kind: "milestone" | "invoice"; id: string; label: string; vendorId: string; amount: number; date: ISODate; status: string }[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * FR-14.4 cash-flow: unpaid milestones by projected due month, plus approved-but-unpaid invoices
 * (due now). Anything already overdue lands in the current month.
 */
export function cashflow(
  input: { milestones: Milestone[]; workOrders: WorkOrder[]; invoices: Invoice[]; payments: Payment[]; activities: Activity[] },
  today: ISODate,
  months = 6,
): CashflowMonth[] {
  const start = today.slice(0, 7);
  const out: CashflowMonth[] = [];
  const keyFor = (d: ISODate) => (d.slice(0, 7) < start ? start : d.slice(0, 7));
  let cursor = `${start}-01`;
  for (let i = 0; i < months; i++) {
    const k = cursor.slice(0, 7);
    out.push({ month: k, label: `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`, dueNow: 0, projected: 0, items: [] });
    cursor = addDays(`${k}-28`, 7).slice(0, 7) + "-01";
  }
  const byKey = new Map(out.map((m) => [m.month, m]));
  for (const m of input.milestones) {
    if (m.status === "paid") continue;
    const date = projectedDueDate(m, input.activities, today);
    if (!date) continue;
    const bucket = byKey.get(keyFor(date));
    if (!bucket) continue;
    const vendorId = input.workOrders.find((w) => w.id === m.workOrderId)?.vendorId ?? "";
    if (m.status === "not_due") bucket.projected += m.amount;
    else bucket.dueNow += m.amount;
    bucket.items.push({ kind: "milestone", id: m.id, label: m.label, vendorId, amount: m.amount, date, status: m.status });
  }
  const now = byKey.get(start)!;
  for (const i of input.invoices) {
    const due = invoiceOutstanding(i, input.payments);
    if (due <= 0) continue;
    now.dueNow += due;
    now.items.push({ kind: "invoice", id: i.id, label: `Invoice ${i.number}`, vendorId: i.vendorId, amount: due, date: i.date, status: i.status });
  }
  for (const b of out) b.items.sort((x, y) => x.date.localeCompare(y.date));
  return out;
}

/* ───────────────────────────── validation ───────────────────────────── */

/**
 * BOQ lines: only the Activity and the Rate are required. Everything else has a default —
 * quantity 1 and unit "LS" (lump sum), description / phase / trade from the activity, code auto-numbered.
 */
export const LUMP_SUM_UNIT = "LS";

export interface BoqInput {
  code: string;
  description: string;
  unit: string;
  trade: Trade | "";
  phaseId: string | null;
  activityId: string | null;
  /** Quantity as typed; empty = lump sum (1). */
  qtyText: string;
}

export function applyBoqDefaults(
  i: BoqInput,
  ctx: { activities: Pick<Activity, "id" | "name" | "phaseId" | "trade">[]; nextCode: string },
): { code: string; description: string; unit: string; trade: Trade; phaseId: string | null; activityId: string | null; baselineQty: number } {
  const act = ctx.activities.find((a) => a.id === i.activityId);
  const lumpSum = i.qtyText.trim() === "";
  return {
    code: i.code.trim() || ctx.nextCode,
    description: i.description.trim() || act?.name || "",
    unit: i.unit.trim() || (lumpSum ? LUMP_SUM_UNIT : "nos"),
    trade: i.trade || act?.trade || "general",
    phaseId: i.phaseId || act?.phaseId || null,
    activityId: i.activityId,
    baselineQty: lumpSum ? 1 : Number(i.qtyText),
  };
}

/** Next free "B-###" code. */
export function nextBoqCode(existing: Pick<BoqItem, "code">[]): string {
  const max = Math.max(0, ...existing.map((b) => (/^B-(\d+)$/i.exec(b.code.trim()) ? Number(b.code.trim().slice(2)) : 0)));
  return `B-${String(max + 1).padStart(3, "0")}`;
}

export function validateBoqItem(
  i: Pick<BoqItem, "code" | "description" | "unit" | "baselineQty" | "baselineRate" | "actualQty"> & {
    activityId: string | null;
    /** The rate box was left empty. */
    rateMissing?: boolean;
  },
) {
  const e: Record<string, string> = {};
  if (!i.activityId) e.activityId = "Choose the activity this line belongs to.";
  if (i.rateMissing) e.baselineRate = "Enter the rate (for a lump sum, the total amount).";
  else if (!Number.isFinite(i.baselineRate) || i.baselineRate < 0) e.baselineRate = "Rate can't be negative.";
  if (!Number.isFinite(i.baselineQty) || i.baselineQty < 0) e.baselineQty = "Quantity can't be negative.";
  if (!Number.isFinite(i.actualQty) || i.actualQty < 0) e.actualQty = "Executed quantity can't be negative.";
  return e;
}

export function validateInvoice(
  i: { vendorId: string; workOrderId: string | null; boqItemId: string | null; number: string; date: string; amount: number; tax: number },
  today: ISODate,
) {
  const e: Record<string, string> = {};
  if (!i.vendorId) e.vendorId = "Choose the vendor.";
  if (!i.workOrderId && !i.boqItemId) e.boqItemId = "Bill against a BOQ line or a work order.";
  if (!i.number.trim()) e.number = "Enter the invoice number.";
  if (!isValidISODate(i.date)) e.date = "Pick the invoice date.";
  else if (i.date > today) e.date = "Invoice date can't be in the future.";
  if (!Number.isFinite(i.amount) || i.amount <= 0) e.amount = "Amount must be more than zero.";
  if (!Number.isFinite(i.tax) || i.tax < 0) e.tax = "Tax can't be negative.";
  return e;
}

export function validatePayment(p: { amount: number; paidOn: string; outstanding: number }, today: ISODate) {
  const e: Record<string, string> = {};
  if (!Number.isFinite(p.amount) || p.amount <= 0) e.amount = "Amount must be more than zero.";
  else if (p.amount > p.outstanding) e.amount = "That's more than is still due.";
  if (!isValidISODate(p.paidOn)) e.paidOn = "Pick the payment date.";
  else if (p.paidOn > today) e.paidOn = "Payment date can't be in the future.";
  return e;
}

/** Share of the contract already scheduled in milestones (FR-14.1 sanity check). */
export function scheduledShare(workOrder: Pick<WorkOrder, "id" | "contractValue">, milestones: Pick<Milestone, "workOrderId" | "amount">[]) {
  const total = milestones.filter((m) => m.workOrderId === workOrder.id).reduce((s, m) => s + m.amount, 0);
  return { total, pct: workOrder.contractValue > 0 ? Math.round((1000 * total) / workOrder.contractValue) / 10 : 0 };
}

/* ───────────────────────────── BOQ import (FR-2.1) ───────────────────────────── */

export interface BoqImportRow {
  line: number;
  code: string;
  description: string;
  trade: Trade;
  phaseName: string;
  phaseId: string | null;
  activityId: string | null;
  unit: string;
  qty: number;
  /** paise */
  rate: number;
  errors: string[];
  warnings: string[];
  duplicate: boolean;
}

const COLS: Record<string, string[]> = {
  code: ["code", "item no", "item", "s.no", "sno", "sl no", "ref"],
  description: ["description", "item description", "particulars", "work"],
  trade: ["trade", "category"],
  phase: ["phase", "floor", "stage"],
  activity: ["activity", "linked activity"],
  unit: ["unit", "uom"],
  qty: ["qty", "quantity", "estimated qty", "est qty"],
  rate: ["rate", "unit rate", "rate (₹)", "rate (rs)", "rate rs"],
};

export const BOQ_TEMPLATE = [
  ["Code", "Description", "Trade", "Phase", "Activity", "Unit", "Qty", "Rate (₹)"],
  ["3.1", "M25 RCC for columns and slab", "RCC", "First Floor", "Column & roof slab RCC — First Floor", "cum", "185", "6800"],
  ["", "", "", "", "Concealed plumbing wall conduits - stilt floor", "", "", "250000"],
];

export function planBoqImport(
  table: string[][],
  ctx: { phases: Phase[]; activities: Activity[]; existing: Pick<BoqItem, "code">[] },
): { rows: BoqImportRow[]; missingColumns: string[]; valid: number } {
  const [header = [], ...body] = table;
  const idx: Record<string, number> = {};
  header.forEach((h, i) => {
    const n = h.trim().toLowerCase();
    for (const [k, aliases] of Object.entries(COLS)) if (idx[k] === undefined && aliases.includes(n)) idx[k] = i;
  });
  const missingColumns = ["activity", "rate"].filter((k) => idx[k] === undefined).map((k) => k[0]!.toUpperCase() + k.slice(1));
  if (missingColumns.length) return { rows: [], missingColumns, valid: 0 };
  const get = (r: string[], k: string) => (idx[k] === undefined ? "" : (r[idx[k]!] ?? "").trim());
  const num = (s: string) => Number(s.replace(/[₹,\s]/g, ""));
  const existing = new Set(ctx.existing.map((e) => e.code.trim().toLowerCase()));
  const seen = new Set<string>();
  let auto = Number(nextBoqCode(ctx.existing).slice(2));
  const rows = body.map((r, n): BoqImportRow => {
    const errors: string[] = [];
    const warnings: string[] = [];
    let code = get(r, "code");
    if (!code) code = `B-${String(auto++).padStart(3, "0")}`;
    const actName = get(r, "activity");
    const act = actName ? ctx.activities.find((a) => a.name.trim().toLowerCase() === actName.trim().toLowerCase()) : undefined;
    if (!actName) errors.push("Activity is missing.");
    else if (!act) errors.push(`Activity "${actName}" isn't in the Schedule — add it there first (or fix the name).`);
    const rateText = get(r, "rate");
    const rateR = num(rateText);
    if (!rateText) errors.push("Rate is missing.");
    else if (!Number.isFinite(rateR) || rateR < 0) errors.push(`Rate "${rateText}" isn't a number.`);
    const qtyText = get(r, "qty");
    const qty = qtyText === "" ? 1 : num(qtyText);
    if (!Number.isFinite(qty) || qty < 0) errors.push(`Quantity "${qtyText}" isn't a number.`);
    const description = get(r, "description") || act?.name || "";
    const unit = get(r, "unit") || (qtyText === "" ? LUMP_SUM_UNIT : "nos");
    const tradeText = get(r, "trade");
    let trade: Trade | null = tradeText ? parseTrade(tradeText) : (act?.trade ?? "general");
    if (!trade) {
      warnings.push(`Unknown trade "${tradeText}" — set to General.`);
      trade = "general";
    }
    const phaseName = get(r, "phase");
    const phase = phaseName ? ctx.phases.find((p) => p.name.toLowerCase() === phaseName.toLowerCase()) : undefined;
    if (phaseName && !phase) warnings.push(`Phase "${phaseName}" not found — using the activity's phase.`);
    const key = code.toLowerCase();
    const duplicate = existing.has(key);
    if (duplicate) warnings.push("Code already in the BOQ — will be skipped.");
    else if (seen.has(key)) errors.push("Duplicate code in this file.");
    seen.add(key);
    return {
      line: n + 2,
      code,
      description,
      trade,
      phaseName,
      phaseId: phase?.id ?? act?.phaseId ?? null,
      activityId: act?.id ?? null,
      unit,
      qty: Number.isFinite(qty) ? qty : 0,
      rate: Number.isFinite(rateR) ? Math.round(rateR * 100) : 0,
      errors,
      warnings,
      duplicate,
    };
  });
  return { rows, missingColumns, valid: rows.filter((r) => !r.errors.length && !r.duplicate).length };
}

export { parseFlexibleDate };

/**
 * Change order rules (FR-12.1–12.5). Pure functions — unit-tested.
 */
import type { Role } from "./permissions";
import type { Activity, ISODate } from "./types";

export type ChangeOrderStatus = "draft" | "submitted" | "approved" | "rejected" | "implemented";
export type ChangeOrderKind = "addition" | "omission";

export const CO_STATUS_LABELS: Record<ChangeOrderStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  implemented: "Implemented",
};
export const CO_KIND_LABELS: Record<ChangeOrderKind, string> = { addition: "Addition", omission: "Omission" };

export interface ScheduleLine {
  activityId: string;
  startShiftDays: number;
  endShiftDays: number;
}

export interface BoqLine {
  id?: string;
  boqItemId: string | null;
  description: string;
  qtyDelta: number;
  /** Integer paise. */
  rate: number;
}

export interface ChangeOrder {
  id: string;
  projectId: string;
  number: string;
  title: string;
  kind: ChangeOrderKind;
  reason: string;
  description: string;
  phaseId: string | null;
  activityId: string | null;
  vendorId: string | null;
  /** Signed, integer paise. */
  costImpact: number;
  /** Signed days. */
  scheduleImpactDays: number;
  status: ChangeOrderStatus;
  requestedBy: string;
  requestedByName: string;
  createdAt: string;
  submittedAt: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string;
  implementedAt: string | null;
  scheduleLines: ScheduleLine[];
  boqLines: BoqLine[];
}

/** Statuses whose impact counts toward the cumulative log (FR-12.5). */
export const COMMITTED: ChangeOrderStatus[] = ["approved", "implemented"];

export function cumulativeImpact(orders: Pick<ChangeOrder, "status" | "costImpact" | "scheduleImpactDays">[]) {
  const committed = orders.filter((o) => COMMITTED.includes(o.status));
  const pending = orders.filter((o) => o.status === "submitted");
  return {
    committedCost: committed.reduce((s, o) => s + o.costImpact, 0),
    committedDays: committed.reduce((s, o) => s + o.scheduleImpactDays, 0),
    pendingCost: pending.reduce((s, o) => s + o.costImpact, 0),
    pendingDays: pending.reduce((s, o) => s + o.scheduleImpactDays, 0),
    committedCount: committed.length,
    pendingCount: pending.length,
  };
}

/** Running totals in log order (oldest first) — the "to date" columns of the log. */
export function runningTotals(orders: ChangeOrder[]) {
  const sorted = [...orders].sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
  let cost = 0;
  let days = 0;
  const out = new Map<string, { cost: number; days: number }>();
  for (const o of sorted) {
    if (COMMITTED.includes(o.status)) {
      cost += o.costImpact;
      days += o.scheduleImpactDays;
    }
    out.set(o.id, { cost, days });
  }
  return out;
}

/** BOQ lines price the change when present: Σ qtyΔ × rate (paise). */
export function boqLinesCost(lines: Pick<BoqLine, "qtyDelta" | "rate">[]): number {
  return Math.round(lines.reduce((s, l) => s + l.qtyDelta * l.rate, 0));
}

export type CoAction = "edit" | "submit" | "approve" | "reject" | "implement" | "delete";

/** What a user may do to a change order now (UI mirror of the database triggers). */
export function allowedActions(o: Pick<ChangeOrder, "status">, roles: Role[]): CoAction[] {
  const pm = roles.includes("pm");
  const manager = pm || roles.includes("admin");
  const out: CoAction[] = [];
  if (manager && (o.status === "draft" || o.status === "submitted")) out.push("edit");
  if (manager && o.status === "draft") out.push("submit", "delete");
  if (pm && o.status === "submitted") out.push("approve", "reject");
  if (pm && o.status === "approved") out.push("implement");
  return out;
}

export interface CoDraftInput {
  title: string;
  reason: string;
  kind: ChangeOrderKind;
  costImpact: number;
  scheduleImpactDays: number;
  scheduleLines: ScheduleLine[];
  boqLines: BoqLine[];
}

export function validateChangeOrder(input: CoDraftInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!input.title.trim()) e.title = "Give the change a short title.";
  if (!input.reason.trim()) e.reason = "Say why the change is needed.";
  if (!Number.isFinite(input.costImpact)) e.costImpact = "Enter a cost (₹).";
  if (!Number.isInteger(input.scheduleImpactDays) || Math.abs(input.scheduleImpactDays) > 730) {
    e.scheduleImpactDays = "Days must be a whole number within ±730.";
  }
  if (input.kind === "omission" && input.costImpact > 0) e.costImpact = "An omission should reduce cost (enter a negative or zero amount).";
  if (input.kind === "addition" && input.costImpact < 0) e.costImpact = "An addition can't reduce cost — choose Omission instead.";
  const ids = input.scheduleLines.map((l) => l.activityId);
  if (new Set(ids).size !== ids.length) e.scheduleLines = "Each activity can appear only once.";
  if (input.scheduleLines.some((l) => !Number.isInteger(l.startShiftDays) || !Number.isInteger(l.endShiftDays))) {
    e.scheduleLines = "Shifts must be whole days.";
  }
  if (input.boqLines.some((l) => !l.description.trim() && !l.boqItemId)) e.boqLines = "Describe each BOQ line.";
  if (input.boqLines.some((l) => !Number.isFinite(l.qtyDelta) || l.qtyDelta === 0)) e.boqLines = "Each BOQ line needs a quantity change.";
  if (input.boqLines.some((l) => !Number.isFinite(l.rate) || l.rate < 0)) e.boqLines = "Rates can't be negative.";
  return e;
}

/** Activities downstream of `id` via predecessor links (to shift them with the change). */
export function successorChain(activities: Pick<Activity, "id" | "predecessorId">[], id: string): string[] {
  const out: string[] = [];
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const a of activities) {
      if (a.predecessorId === cur && !seen.has(a.id)) {
        seen.add(a.id);
        out.push(a.id);
        queue.push(a.id);
      }
    }
  }
  return out;
}

/** Preview of the plan after implementing (baseline untouched). */
export function shiftedPlan(a: Pick<Activity, "plannedStart" | "plannedEnd">, line: ScheduleLine, add: (d: ISODate, n: number) => ISODate) {
  const start = add(a.plannedStart, line.startShiftDays);
  const end = add(a.plannedEnd, line.endShiftDays);
  return { start, end: end < start ? start : end };
}

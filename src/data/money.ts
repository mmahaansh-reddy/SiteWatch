"use client";

import { create } from "zustand";

import type { BoqImportRow, BoqItem, Invoice, Milestone, Payment, WorkOrder } from "@/domain/budget";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import { loadProject, useData, type Result } from "./store";

/**
 * Money data for the current project: BOQ, invoices, work orders, payment milestones, payments.
 * RLS decides what each role sees (contractor: own vendor; site engineer: BOQ + invoices).
 */
interface MoneyState {
  projectId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  boq: BoqItem[];
  invoices: Invoice[];
  workOrders: WorkOrder[];
  /** work order → linked activity ids (FR-4.2) */
  workOrderActivities: Record<string, string[]>;
  milestones: Milestone[];
  payments: Payment[];
}

export const useMoney = create<MoneyState>()(() => ({
  projectId: null,
  status: "idle",
  error: null,
  boq: [],
  invoices: [],
  workOrders: [],
  workOrderActivities: {},
  milestones: [],
  payments: [],
}));

const set = useMoney.setState;
const get = useMoney.getState;
const ok: Result = { ok: true };
const fail = (error: string, fieldErrors: Record<string, string> = {}): Result => ({ ok: false, error, fieldErrors });
const me = () => useSession.getState().profile?.id ?? null;
const num = (v: unknown) => Number(v ?? 0);

let seq = 0;

export async function loadMoney(projectId: string | null, opts: { quiet?: boolean } = {}) {
  const n = ++seq;
  if (!projectId) {
    set({ projectId: null, status: "ready", boq: [], invoices: [], workOrders: [], workOrderActivities: {}, milestones: [], payments: [] });
    return;
  }
  if (!opts.quiet || get().projectId !== projectId) set({ projectId, status: "loading", error: null });
  const sb = supabase();
  const [boq, inv, wos, woa, ms, pay] = await Promise.all([
    sb.from("boq_items").select("*").eq("project_id", projectId).order("sort_order").order("code"),
    sb.from("invoices").select("*").eq("project_id", projectId).order("invoice_date", { ascending: false }),
    sb.from("work_orders").select("*").eq("project_id", projectId).order("number"),
    sb.from("work_order_activities").select("work_order_id, activity_id").eq("project_id", projectId),
    sb.from("payment_milestones").select("*").eq("project_id", projectId).order("sort_order"),
    sb.from("payments").select("*").eq("project_id", projectId).order("paid_on", { ascending: false }),
  ]);
  if (n !== seq) return;
  const error = boq.error ?? inv.error ?? wos.error ?? woa.error ?? ms.error ?? pay.error;
  if (error) {
    set({ status: "error", error: friendlyError(error) });
    return;
  }
  const names = new Map(useData.getState().members.map((m) => [m.userId, m.name]));
  const name = (id: string | null) => (id ? (names.get(id) ?? "Unknown") : null);
  const links: Record<string, string[]> = {};
  for (const l of woa.data ?? []) (links[l.work_order_id] ??= []).push(l.activity_id);
  set({
    projectId,
    status: "ready",
    error: null,
    boq: (boq.data ?? []).map((b) => ({
      id: b.id,
      code: b.code,
      description: b.description,
      trade: b.trade,
      phaseId: b.phase_id,
      activityId: b.activity_id,
      unit: b.unit,
      baselineQty: num(b.baseline_qty),
      baselineRate: num(b.baseline_rate_paise),
      currentQty: num(b.current_qty),
      currentRate: num(b.current_rate_paise),
      actualQty: num(b.actual_qty),
      order: b.sort_order,
    })),
    invoices: (inv.data ?? []).map((i) => ({
      id: i.id,
      vendorId: i.vendor_id,
      workOrderId: i.work_order_id,
      boqItemId: i.boq_item_id,
      number: i.invoice_number,
      date: i.invoice_date,
      amount: num(i.amount_paise),
      tax: num(i.tax_paise),
      description: i.description ?? "",
      status: i.status,
      submittedBy: i.submitted_by,
      submittedByName: name(i.submitted_by) ?? "Unknown",
      submittedAt: i.submitted_at,
      decidedByName: name(i.decided_by),
      decidedAt: i.decided_at,
      decisionNote: i.decision_note ?? "",
    })),
    workOrders: (wos.data ?? []).map((w) => ({
      id: w.id,
      vendorId: w.vendor_id,
      number: w.number,
      title: w.title,
      scope: w.scope ?? "",
      contractValue: num(w.contract_value_paise),
      retentionPct: num(w.retention_pct),
      startDate: w.start_date,
      endDate: w.end_date,
      status: w.status,
    })),
    workOrderActivities: links,
    milestones: (ms.data ?? []).map((m) => ({
      id: m.id,
      workOrderId: m.work_order_id,
      label: m.label,
      pctOfContract: m.pct_of_contract === null ? null : num(m.pct_of_contract),
      amount: num(m.amount_paise),
      triggerPhaseId: m.trigger_phase_id,
      triggerActivityId: m.trigger_activity_id,
      status: m.status,
      dueAt: m.due_at,
      triggeredProgress: m.triggered_progress === null ? null : num(m.triggered_progress),
      approvedByName: name(m.approved_by),
      approvedAt: m.approved_at,
      paidOn: m.paid_on,
      offTriggerReason: m.off_trigger_reason ?? "",
      order: m.sort_order,
    })),
    payments: (pay.data ?? []).map((p) => ({
      id: p.id,
      vendorId: p.vendor_id,
      invoiceId: p.invoice_id,
      milestoneId: p.milestone_id,
      amount: num(p.amount_paise),
      paidOn: p.paid_on,
      mode: p.mode ?? "",
      reference: p.reference ?? "",
      recordedByName: name(p.recorded_by) ?? "Unknown",
      createdAt: p.created_at,
    })),
  });
}

const refresh = () => loadMoney(get().projectId, { quiet: true });
const pid = () => useData.getState().projectId;

/* ───────────────────────────── BOQ ───────────────────────────── */

export interface BoqDraft {
  code: string;
  description: string;
  trade: BoqItem["trade"];
  phaseId: string | null;
  activityId: string | null;
  unit: string;
  baselineQty: number;
  baselineRate: number;
  actualQty: number;
}

/**
 * New lines start with current = baseline. Editing the baseline moves the current figures by the
 * same difference, so quantities added by implemented change orders are kept (FR-12.4).
 */
export async function saveBoqItem(id: string | null, d: BoqDraft): Promise<Result> {
  const projectId = pid();
  if (!projectId) return fail("No project selected.");
  const sb = supabase();
  const base = {
    code: d.code.trim(),
    description: d.description.trim(),
    trade: d.trade,
    phase_id: d.phaseId,
    activity_id: d.activityId,
    unit: d.unit.trim(),
    baseline_qty: d.baselineQty,
    baseline_rate_paise: Math.round(d.baselineRate),
    actual_qty: d.actualQty,
  };
  if (id) {
    const before = get().boq.find((b) => b.id === id);
    if (!before) return fail("BOQ line not found.");
    const { error } = await sb
      .from("boq_items")
      .update({
        ...base,
        current_qty: Math.max(0, before.currentQty + (d.baselineQty - before.baselineQty)),
        current_rate_paise: before.currentRate === before.baselineRate ? Math.round(d.baselineRate) : before.currentRate,
      })
      .eq("id", id);
    if (error) return fail(error.code === "23505" ? `Code ${d.code} is already used.` : friendlyError(error));
  } else {
    const order = Math.max(-1, ...get().boq.map((b) => b.order)) + 1;
    const { error } = await sb.from("boq_items").insert({
      ...base,
      project_id: projectId,
      current_qty: d.baselineQty,
      current_rate_paise: Math.round(d.baselineRate),
      sort_order: order,
    });
    if (error) return fail(error.code === "23505" ? `Code ${d.code} is already used.` : friendlyError(error));
  }
  await refresh();
  return ok;
}

/** Update executed quantity only (progress measurement). */
export async function setExecutedQty(id: string, qty: number): Promise<Result> {
  if (!Number.isFinite(qty) || qty < 0) return fail("Executed quantity can't be negative.");
  const { error } = await supabase().from("boq_items").update({ actual_qty: qty }).eq("id", id);
  if (error) return fail(friendlyError(error));
  set({ boq: get().boq.map((b) => (b.id === id ? { ...b, actualQty: qty } : b)) });
  return ok;
}

export async function deleteBoqItem(id: string): Promise<Result> {
  if (get().invoices.some((i) => i.boqItemId === id)) return fail("This line has invoices against it, so it can't be deleted.");
  const { error, count } = await supabase().from("boq_items").delete({ count: "exact" }).eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Your role isn't allowed to delete BOQ lines.");
  set({ boq: get().boq.filter((b) => b.id !== id) });
  return ok;
}

export async function importBoq(rows: BoqImportRow[]): Promise<Result & { imported?: number }> {
  const projectId = pid();
  if (!projectId) return fail("No project selected.");
  const good = rows.filter((r) => !r.errors.length && !r.duplicate);
  if (!good.length) return fail("Nothing to import — fix the errors shown first.");
  const base = Math.max(-1, ...get().boq.map((b) => b.order)) + 1;
  const payload = good.map((r, i) => ({
    project_id: projectId,
    code: r.code,
    description: r.description,
    trade: r.trade,
    phase_id: r.phaseId,
    activity_id: r.activityId,
    unit: r.unit,
    baseline_qty: r.qty,
    baseline_rate_paise: r.rate,
    current_qty: r.qty,
    current_rate_paise: r.rate,
    sort_order: base + i,
  }));
  for (let i = 0; i < payload.length; i += 500) {
    const { error } = await supabase().from("boq_items").insert(payload.slice(i, i + 500));
    if (error) return fail(`${friendlyError(error)}${i ? ` (first ${i} lines were imported)` : ""}`);
  }
  await refresh();
  return { ok: true, imported: payload.length };
}

/* ───────────────────────────── invoices (FR-2.3) ───────────────────────────── */

export interface InvoiceDraft {
  vendorId: string;
  workOrderId: string | null;
  boqItemId: string | null;
  number: string;
  date: string;
  amount: number;
  tax: number;
  description: string;
}

export async function submitInvoice(d: InvoiceDraft): Promise<Result> {
  const projectId = pid();
  if (!projectId) return fail("No project selected.");
  const { error } = await supabase().from("invoices").insert({
    project_id: projectId,
    vendor_id: d.vendorId,
    work_order_id: d.workOrderId,
    boq_item_id: d.boqItemId,
    invoice_number: d.number.trim(),
    invoice_date: d.date,
    amount_paise: Math.round(d.amount),
    tax_paise: Math.round(d.tax),
    description: d.description.trim() || null,
    submitted_by: me() ?? undefined,
  });
  if (error) return fail(error.code === "23505" ? `This vendor already has an invoice numbered ${d.number}.` : friendlyError(error));
  await refresh();
  return ok;
}

export async function updateInvoice(id: string, d: InvoiceDraft): Promise<Result> {
  const { error } = await supabase()
    .from("invoices")
    .update({
      vendor_id: d.vendorId,
      work_order_id: d.workOrderId,
      boq_item_id: d.boqItemId,
      invoice_number: d.number.trim(),
      invoice_date: d.date,
      amount_paise: Math.round(d.amount),
      tax_paise: Math.round(d.tax),
      description: d.description.trim() || null,
    })
    .eq("id", id);
  if (error) return fail(friendlyError(error));
  await refresh();
  return ok;
}

export async function decideInvoice(id: string, status: "approved" | "rejected", note: string): Promise<Result> {
  const { error, count } = await supabase()
    .from("invoices")
    .update({ status, decision_note: note.trim() || null }, { count: "exact" })
    .eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Your role isn't allowed to do this.");
  await refresh();
  return ok;
}

export async function deleteInvoice(id: string): Promise<Result> {
  const { error, count } = await supabase().from("invoices").delete({ count: "exact" }).eq("id", id).eq("status", "submitted");
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only submitted (undecided) invoices can be deleted.");
  set({ invoices: get().invoices.filter((i) => i.id !== id) });
  return ok;
}

/* ───────────────────────────── payments ───────────────────────────── */

export interface PaymentDraft {
  vendorId: string;
  invoiceId: string | null;
  milestoneId: string | null;
  amount: number;
  paidOn: string;
  mode: string;
  reference: string;
}

export async function recordPayment(d: PaymentDraft, opts: { lateReason?: string } = {}): Promise<Result> {
  const projectId = pid();
  if (!projectId) return fail("No project selected.");
  const sb = supabase();
  if (d.milestoneId && opts.lateReason?.trim()) {
    const ms = get().milestones.find((m) => m.id === d.milestoneId);
    const reason = [ms?.offTriggerReason, `Paid late: ${opts.lateReason.trim()}`].filter(Boolean).join(" · ");
    const r = await sb.from("payment_milestones").update({ off_trigger_reason: reason }).eq("id", d.milestoneId);
    if (r.error) return fail(friendlyError(r.error));
  }
  const { error } = await sb.from("payments").insert({
    project_id: projectId,
    vendor_id: d.vendorId,
    invoice_id: d.invoiceId,
    milestone_id: d.milestoneId,
    amount_paise: Math.round(d.amount),
    paid_on: d.paidOn,
    mode: d.mode || null,
    reference: d.reference.trim() || null,
    recorded_by: me() ?? undefined,
  });
  if (error) return fail(friendlyError(error));
  await refresh();
  return ok;
}

/* ───────────────────────────── work orders (FR-4.2) ───────────────────────────── */

export interface WorkOrderDraft {
  vendorId: string;
  number: string;
  title: string;
  scope: string;
  contractValue: number;
  retentionPct: number;
  startDate: string | null;
  endDate: string | null;
  status: WorkOrder["status"];
  activityIds: string[];
}

export async function saveWorkOrder(id: string | null, d: WorkOrderDraft): Promise<Result> {
  const projectId = pid();
  if (!projectId) return fail("No project selected.");
  if (!d.vendorId) return fail("Choose the vendor.", { vendorId: "Required." });
  if (!d.number.trim()) return fail("Enter a work-order number.", { number: "Required." });
  if (!d.title.trim()) return fail("Give the contract a title.", { title: "Required." });
  if (!Number.isFinite(d.contractValue) || d.contractValue < 0) return fail("Contract value can't be negative.", { contractValue: "Invalid." });
  if (d.startDate && d.endDate && d.endDate < d.startDate) return fail("End date can't be before start.", { endDate: "Invalid." });
  const sb = supabase();
  const row = {
    vendor_id: d.vendorId,
    number: d.number.trim(),
    title: d.title.trim(),
    scope: d.scope.trim() || null,
    contract_value_paise: Math.round(d.contractValue),
    retention_pct: d.retentionPct,
    start_date: d.startDate,
    end_date: d.endDate,
    status: d.status,
  };
  let woId = id;
  if (id) {
    const { error } = await sb.from("work_orders").update(row).eq("id", id);
    if (error) return fail(error.code === "23505" ? `Number ${d.number} is already used.` : friendlyError(error));
  } else {
    const { data, error } = await sb.from("work_orders").insert({ ...row, project_id: projectId, created_by: me() }).select("id").single();
    if (error) return fail(error.code === "23505" ? `Number ${d.number} is already used.` : friendlyError(error));
    woId = data.id;
  }
  const del = await sb.from("work_order_activities").delete().eq("work_order_id", woId!);
  if (del.error) return fail(friendlyError(del.error));
  if (d.activityIds.length) {
    const ins = await sb
      .from("work_order_activities")
      .insert(d.activityIds.map((a) => ({ project_id: projectId, work_order_id: woId!, activity_id: a })));
    if (ins.error) return fail(friendlyError(ins.error));
  }
  await Promise.all([refresh(), loadProject(projectId, { quiet: true })]); // vendor contract values follow
  return ok;
}

export async function nextWorkOrderNumber(): Promise<string> {
  const max = Math.max(0, ...get().workOrders.map((w) => Number(w.number.replace(/\D/g, "")) || 0));
  return `WO-${String(max + 1).padStart(3, "0")}`;
}

/* ───────────────────────────── milestones (FR-14) ───────────────────────────── */

export interface MilestoneDraft {
  workOrderId: string;
  label: string;
  pctOfContract: number | null;
  amount: number;
  triggerPhaseId: string | null;
  triggerActivityId: string | null;
}

export async function saveMilestone(id: string | null, d: MilestoneDraft): Promise<Result> {
  const projectId = pid();
  if (!projectId) return fail("No project selected.");
  if (!d.label.trim()) return fail("Describe the milestone (e.g. 40% on basement roof slab).", { label: "Required." });
  if (d.triggerPhaseId && d.triggerActivityId) return fail("Link it to a phase or an activity, not both.", { trigger: "Pick one." });
  if (!Number.isFinite(d.amount) || d.amount <= 0) return fail("Amount must be more than zero.", { amount: "Invalid." });
  const row = {
    work_order_id: d.workOrderId,
    label: d.label.trim(),
    pct_of_contract: d.pctOfContract,
    amount_paise: Math.round(d.amount),
    trigger_phase_id: d.triggerPhaseId,
    trigger_activity_id: d.triggerActivityId,
  };
  const sb = supabase();
  const { error } = id
    ? await sb.from("payment_milestones").update(row).eq("id", id)
    : await sb.from("payment_milestones").insert({
        ...row,
        project_id: projectId,
        sort_order: get().milestones.filter((m) => m.workOrderId === d.workOrderId).length,
      });
  if (error) return fail(friendlyError(error));
  await refresh();
  return ok;
}

/** PM approves a due milestone; approving ahead of its trigger needs a reason (FR-14.5). */
export async function approveMilestone(id: string, aheadReason?: string): Promise<Result> {
  const { error, count } = await supabase()
    .from("payment_milestones")
    .update({ status: "approved", ...(aheadReason ? { off_trigger_reason: `Approved ahead of trigger: ${aheadReason.trim()}` } : {}) }, { count: "exact" })
    .eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Your role isn't allowed to do this.");
  await refresh();
  return ok;
}

export async function deleteMilestone(id: string): Promise<Result> {
  const ms = get().milestones.find((m) => m.id === id);
  if (ms && (ms.status === "approved" || ms.status === "paid")) return fail("Approved or paid milestones can't be deleted.");
  const { error, count } = await supabase().from("payment_milestones").delete({ count: "exact" }).eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Your role isn't allowed to delete milestones.");
  set({ milestones: get().milestones.filter((m) => m.id !== id) });
  return ok;
}

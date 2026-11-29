"use client";

import { create } from "zustand";

import type { BoqLine, ChangeOrder, ChangeOrderKind, ScheduleLine } from "@/domain/change-orders";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import { loadProject, useData, type Result } from "./store";

export interface BoqItemLite {
  id: string;
  code: string;
  description: string;
  unit: string;
  baselineQty: number;
  currentQty: number;
  /** paise */
  currentRate: number;
}

interface CoState {
  projectId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  orders: ChangeOrder[];
  boqItems: BoqItemLite[];
}

export const useChangeOrders = create<CoState>()(() => ({
  projectId: null,
  status: "idle",
  error: null,
  orders: [],
  boqItems: [],
}));

const set = useChangeOrders.setState;
const get = useChangeOrders.getState;
const ok: Result = { ok: true };
const fail = (error: string, fieldErrors: Record<string, string> = {}): Result => ({ ok: false, error, fieldErrors });

let seq = 0;

/** Change orders visible to the user (managers: all; contractor: own vendor's — RLS). */
export async function loadChangeOrders(projectId: string | null, opts: { quiet?: boolean } = {}) {
  const n = ++seq;
  if (!projectId) {
    set({ projectId: null, status: "ready", orders: [], boqItems: [], error: null });
    return;
  }
  if (!opts.quiet || get().projectId !== projectId) set({ projectId, status: "loading", error: null });
  const sb = supabase();
  const [cos, sched, boqLines, boq] = await Promise.all([
    sb.from("change_orders").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
    sb.from("change_order_schedule_lines").select("*").eq("project_id", projectId),
    sb.from("change_order_boq_lines").select("*").eq("project_id", projectId),
    sb.from("boq_items").select("id, code, description, unit, baseline_qty, current_qty, current_rate_paise").eq("project_id", projectId).order("sort_order"),
  ]);
  if (n !== seq) return;
  const error = cos.error ?? sched.error ?? boqLines.error ?? boq.error;
  if (error) {
    set({ status: "error", error: friendlyError(error) });
    return;
  }
  const names = new Map(useData.getState().members.map((m) => [m.userId, m.name]));
  set({
    projectId,
    status: "ready",
    error: null,
    boqItems: (boq.data ?? []).map((b) => ({
      id: b.id,
      code: b.code,
      description: b.description,
      unit: b.unit,
      baselineQty: Number(b.baseline_qty),
      currentQty: Number(b.current_qty),
      currentRate: Number(b.current_rate_paise),
    })),
    orders: (cos.data ?? []).map(
      (r): ChangeOrder => ({
        id: r.id,
        projectId: r.project_id,
        number: r.number,
        title: r.title,
        kind: r.kind,
        reason: r.reason,
        description: r.description ?? "",
        phaseId: r.phase_id,
        activityId: r.activity_id,
        vendorId: r.vendor_id,
        costImpact: Number(r.cost_impact_paise),
        scheduleImpactDays: r.schedule_impact_days,
        status: r.status,
        requestedBy: r.requested_by,
        requestedByName: names.get(r.requested_by) ?? "Unknown",
        createdAt: r.created_at,
        submittedAt: r.submitted_at,
        decidedBy: r.decided_by,
        decidedByName: r.decided_by ? (names.get(r.decided_by) ?? "Unknown") : null,
        decidedAt: r.decided_at,
        decisionNote: r.decision_note ?? "",
        implementedAt: r.implemented_at,
        scheduleLines: (sched.data ?? [])
          .filter((l) => l.change_order_id === r.id)
          .map((l) => ({ activityId: l.activity_id, startShiftDays: l.start_shift_days, endShiftDays: l.end_shift_days })),
        boqLines: (boqLines.data ?? [])
          .filter((l) => l.change_order_id === r.id)
          .map((l) => ({ id: l.id, boqItemId: l.boq_item_id, description: l.description, qtyDelta: Number(l.qty_delta), rate: Number(l.rate_paise) })),
      }),
    ),
  });
}

export interface CoDraft {
  title: string;
  kind: ChangeOrderKind;
  reason: string;
  description: string;
  phaseId: string | null;
  activityId: string | null;
  vendorId: string | null;
  costImpact: number;
  scheduleImpactDays: number;
  scheduleLines: ScheduleLine[];
  boqLines: BoqLine[];
}

function headerRow(d: CoDraft) {
  return {
    title: d.title.trim(),
    kind: d.kind,
    reason: d.reason.trim(),
    description: d.description.trim() || null,
    phase_id: d.phaseId,
    activity_id: d.activityId,
    vendor_id: d.vendorId,
    cost_impact_paise: Math.round(d.costImpact),
    schedule_impact_days: d.scheduleImpactDays,
  };
}

/**
 * PM/Admin: create or edit a draft/submitted change order with its schedule and BOQ lines.
 * Contractor: `asRequest` raises a submitted request for their own vendor (header only).
 */
export async function saveChangeOrder(
  id: string | null,
  draft: CoDraft,
  opts: { submit?: boolean; asRequest?: boolean } = {},
): Promise<Result & { id?: string }> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  const sb = supabase();
  const uid = useSession.getState().profile?.id;
  let coId = id;

  if (id) {
    const { error } = await sb
      .from("change_orders")
      .update({ ...headerRow(draft), ...(opts.submit ? { status: "submitted" as const } : {}) })
      .eq("id", id);
    if (error) return fail(friendlyError(error));
  } else {
    let lastError: { message: string; code?: string } | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const num = await sb.rpc("next_change_order_number", { p_project: projectId });
      if (num.error) return fail(friendlyError(num.error));
      const { data, error } = await sb
        .from("change_orders")
        .insert({
          ...headerRow(draft),
          project_id: projectId,
          number: num.data,
          requested_by: uid ?? undefined,
          status: opts.asRequest || opts.submit ? "submitted" : "draft",
        })
        .select("id")
        .single();
      if (!error) {
        coId = data.id;
        lastError = null;
        break;
      }
      lastError = error;
      if (error.code !== "23505") break; // only retry a number clash
    }
    if (lastError) return fail(friendlyError(lastError));
  }

  if (!opts.asRequest) {
    const r = await replaceLines(coId!, projectId, draft);
    if (!r.ok) return r;
  }
  await loadChangeOrders(projectId, { quiet: true });
  return { ok: true, id: coId! };
}

async function replaceLines(coId: string, projectId: string, d: CoDraft): Promise<Result> {
  const sb = supabase();
  const [a, b] = await Promise.all([
    sb.from("change_order_schedule_lines").delete().eq("change_order_id", coId),
    sb.from("change_order_boq_lines").delete().eq("change_order_id", coId),
  ]);
  const delError = a.error ?? b.error;
  if (delError) return fail(friendlyError(delError));
  if (d.scheduleLines.length > 0) {
    const { error } = await sb.from("change_order_schedule_lines").insert(
      d.scheduleLines.map((l) => ({
        project_id: projectId,
        change_order_id: coId,
        activity_id: l.activityId,
        start_shift_days: l.startShiftDays,
        end_shift_days: l.endShiftDays,
      })),
    );
    if (error) return fail(friendlyError(error));
  }
  if (d.boqLines.length > 0) {
    const { error } = await sb.from("change_order_boq_lines").insert(
      d.boqLines.map((l) => ({
        project_id: projectId,
        change_order_id: coId,
        boq_item_id: l.boqItemId,
        description: l.description.trim() || "BOQ change",
        qty_delta: l.qtyDelta,
        rate_paise: Math.round(l.rate),
      })),
    );
    if (error) return fail(friendlyError(error));
  }
  return ok;
}

/** Submit / approve / reject. Approval and rejection are PM-only (enforced in the database too). */
export async function setChangeOrderStatus(id: string, status: "submitted" | "approved" | "rejected", note?: string): Promise<Result> {
  const { error, count } = await supabase()
    .from("change_orders")
    .update({ status, ...(note !== undefined ? { decision_note: note.trim() || null } : {}) }, { count: "exact" })
    .eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Your role isn't allowed to do this.");
  await loadChangeOrders(get().projectId, { quiet: true });
  return ok;
}

/** FR-12.4: apply an approved change order — shifts the plan (baseline kept) and updates BOQ. */
export async function implementChangeOrder(id: string): Promise<Result> {
  const { error } = await supabase().rpc("implement_change_order", { p_id: id });
  if (error) return fail(friendlyError(error));
  const projectId = get().projectId;
  await Promise.all([loadChangeOrders(projectId, { quiet: true }), loadProject(projectId, { quiet: true })]);
  return ok;
}

export async function deleteChangeOrder(id: string): Promise<Result> {
  const { error, count } = await supabase().from("change_orders").delete({ count: "exact" }).eq("id", id).eq("status", "draft");
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only draft change orders can be deleted.");
  set({ orders: get().orders.filter((o) => o.id !== id) });
  return ok;
}

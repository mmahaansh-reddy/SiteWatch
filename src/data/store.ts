"use client";

import { create } from "zustand";

import { cloneActivities, validateActivity } from "@/domain/schedule";
import type { Role } from "@/domain/permissions";
import type { Activity, Phase, Remark, Trade } from "@/domain/types";
import { todayISO } from "@/lib/dates";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import {
  activityFromRow,
  activityToRow,
  auditFromRow,
  phaseFromRow,
  projectFromRow,
  remarkFromRow,
  vendorFromRow,
} from "./mappers";
import type { DataSnapshot } from "./snapshot";

export type Result = { ok: true } | { ok: false; error: string; fieldErrors: Record<string, string> };

const ok: Result = { ok: true };
const fail = (error: string, fieldErrors: Record<string, string> = {}): Result => ({ ok: false, error, fieldErrors });

export interface Member {
  userId: string;
  name: string;
  email: string | null;
  role: Role;
  vendorId: string | null;
}

interface DataState extends Omit<DataSnapshot, "version"> {
  projectId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** True once the current project's data has loaded. */
  ready: boolean;
  members: Member[];
  /** Work orders per vendor on this project (for contract values). */
  workOrders: { id: string; vendorId: string; number: string; contractValue: number }[];
}

const EMPTY: Omit<DataState, "projectId" | "status" | "error" | "ready"> = {
  projects: [],
  phases: [],
  activities: [],
  vendors: [],
  remarks: [],
  audit: [],
  members: [],
  workOrders: [],
};

export const useData = create<DataState>()(() => ({
  ...EMPTY,
  projectId: null,
  status: "idle",
  error: null,
  ready: false,
}));

const set = useData.setState;
const get = useData.getState;

function me() {
  return useSession.getState().profile?.id ?? null;
}

/* ───────────────────────────── loading ───────────────────────────── */

let loadSeq = 0;

/** Load everything the current user may see for one project (RLS filters server-side). */
export async function loadProject(projectId: string | null, opts: { quiet?: boolean } = {}) {
  const seq = ++loadSeq;
  if (!projectId) {
    set({ ...EMPTY, projectId: null, status: "ready", ready: true, error: null });
    return;
  }
  if (!opts.quiet) set({ projectId, status: "loading", ready: false, error: null });

  const sb = supabase();
  const [proj, phases, acts, remarks, wos, members, audit, vendors] = await Promise.all([
    sb.from("projects").select("*").eq("id", projectId).maybeSingle(),
    sb.from("phases").select("*").eq("project_id", projectId).order("sort_order"),
    sb.from("activities").select("*").eq("project_id", projectId).order("sort_order"),
    sb.from("activity_remarks").select("*, profiles(full_name)").eq("project_id", projectId).order("created_at", { ascending: false }),
    sb.from("work_orders").select("id, vendor_id, number, contract_value_paise").eq("project_id", projectId),
    sb.from("project_members")
      .select("user_id, role, vendor_id, profile:profiles!project_members_user_id_fkey(full_name, email)")
      .eq("project_id", projectId),
    sb.from("audit_log").select("*").eq("project_id", projectId).order("at", { ascending: false }).limit(25),
    sb.from("vendors").select("*").eq("is_active", true).order("name"),
  ]);
  if (seq !== loadSeq) return; // a newer load started (project switched)

  const firstError = [proj, phases, acts, remarks, wos, members, audit, vendors].find((r) => r.error)?.error;
  if (firstError) {
    set({ status: "error", ready: false, error: friendlyError(firstError) });
    return;
  }

  const memberList: Member[] = (members.data ?? []).map((m) => ({
    userId: m.user_id,
    name: m.profile?.full_name ?? "Unknown",
    email: m.profile?.email ?? null,
    role: m.role,
    vendorId: m.vendor_id,
  }));
  const names = new Map(memberList.map((m) => [m.userId, m.name]));
  const workOrders = (wos.data ?? []).map((w) => ({
    id: w.id,
    vendorId: w.vendor_id,
    number: w.number,
    contractValue: Number(w.contract_value_paise),
  }));
  const contractByVendor = new Map<string, number>();
  for (const w of workOrders) contractByVendor.set(w.vendorId, (contractByVendor.get(w.vendorId) ?? 0) + w.contractValue);

  set({
    projectId,
    status: "ready",
    ready: true,
    error: null,
    projects: proj.data ? [projectFromRow(proj.data)] : [],
    phases: (phases.data ?? []).map(phaseFromRow),
    activities: (acts.data ?? []).map(activityFromRow),
    remarks: (remarks.data ?? []).map(remarkFromRow),
    vendors: (vendors.data ?? []).map((v) => vendorFromRow(v, contractByVendor.get(v.id) ?? 0)),
    members: memberList,
    workOrders,
    audit: (audit.data ?? []).map((a) => auditFromRow(a, names)),
  });
}

/** Re-fetch silently after a write so derived data (audit, milestones, triggers) stays true. */
function refreshSoon() {
  const id = get().projectId;
  if (id) void loadProject(id, { quiet: true });
}

/* ───────────────────────────── activities ───────────────────────────── */

export interface ActivityDraft {
  phaseId: string;
  name: string;
  trade: Trade;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  progress: number;
  status: Activity["status"];
  predecessorId: string | null;
  vendorId: string | null;
  engineerId: string | null;
}

function validationResult(input: Parameters<typeof validateActivity>[0]): Result | null {
  const errors = validateActivity(input) as Record<string, string>;
  const first = Object.values(errors)[0];
  return first ? fail(first, errors) : null;
}

export async function createActivity(draft: ActivityDraft): Promise<Result> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  const invalid = validationResult(draft);
  if (invalid) return invalid;

  const order = get().activities.filter((a) => a.phaseId === draft.phaseId).length;
  const { data, error } = await supabase()
    .from("activities")
    .insert({
      ...activityToRow({ ...draft, order }),
      project_id: projectId,
      phase_id: draft.phaseId,
      name: draft.name.trim(),
      planned_start: draft.plannedStart,
      planned_end: draft.plannedEnd,
      baseline_start: draft.plannedStart,
      baseline_end: draft.plannedEnd,
      created_by: me(),
    })
    .select()
    .single();
  if (error) return fail(friendlyError(error));
  set({ activities: [...get().activities, activityFromRow(data)] });
  refreshSoon();
  return ok;
}

/** Site roles pass only actualStart/actualEnd/progress; the database enforces this too. */
export async function updateActivity(id: string, patch: Partial<ActivityDraft>): Promise<Result> {
  const before = get().activities.find((a) => a.id === id);
  if (!before) return fail("Activity not found.");
  const merged = { ...before, ...patch };
  const invalid = validationResult(merged);
  if (invalid) return invalid;

  const { data, error } = await supabase().from("activities").update(activityToRow(patch)).eq("id", id).select().single();
  if (error) return fail(friendlyError(error));
  set({ activities: get().activities.map((a) => (a.id === id ? activityFromRow(data) : a)) });
  refreshSoon();
  return ok;
}

export async function deleteActivity(id: string): Promise<Result> {
  const { error, count } = await supabase().from("activities").delete({ count: "exact" }).eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Your role isn't allowed to delete this activity.");
  set({
    activities: get()
      .activities.filter((a) => a.id !== id)
      .map((a) => (a.predecessorId === id ? { ...a, predecessorId: null } : a)),
    remarks: get().remarks.filter((r) => r.activityId !== id),
  });
  refreshSoon();
  return ok;
}

/* ───────────────────────────── phases ───────────────────────────── */

export async function createPhase(input: { name: string; kind: Phase["kind"] }): Promise<Result> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  if (!input.name.trim()) return fail("Phase name is required.", { name: "Name is required." });
  const order = Math.max(-1, ...get().phases.map((p) => p.order)) + 1;
  const { data, error } = await supabase()
    .from("phases")
    .insert({ project_id: projectId, name: input.name.trim(), kind: input.kind, sort_order: order })
    .select()
    .single();
  if (error) return fail(friendlyError(error));
  set({ phases: [...get().phases, phaseFromRow(data)] });
  refreshSoon();
  return ok;
}

export async function updatePhase(id: string, input: { name: string; kind: Phase["kind"] }): Promise<Result> {
  if (!input.name.trim()) return fail("Phase name is required.", { name: "Name is required." });
  const { data, error } = await supabase()
    .from("phases")
    .update({ name: input.name.trim(), kind: input.kind })
    .eq("id", id)
    .select()
    .single();
  if (error) return fail(friendlyError(error));
  set({ phases: get().phases.map((p) => (p.id === id ? phaseFromRow(data) : p)) });
  refreshSoon();
  return ok;
}

export async function deletePhase(id: string): Promise<Result> {
  if (get().activities.some((a) => a.phaseId === id)) return fail("Move or delete this phase's activities first.");
  const { error } = await supabase().from("phases").delete().eq("id", id);
  if (error) return fail(friendlyError(error));
  set({ phases: get().phases.filter((p) => p.id !== id) });
  refreshSoon();
  return ok;
}

/** FR-1.3 floor template: copy a phase's activities to another phase, shifted by N days. */
export async function cloneFloor(input: { sourcePhaseId: string; targetPhaseId: string; offsetDays: number }): Promise<Result> {
  const projectId = get().projectId;
  const { phases, activities } = get();
  const source = phases.find((p) => p.id === input.sourcePhaseId);
  const target = phases.find((p) => p.id === input.targetPhaseId);
  if (!projectId || !source || !target) return fail("Choose both phases.");
  if (source.id === target.id) return fail("Choose a different target phase.");
  if (!Number.isInteger(input.offsetDays)) return fail("Offset must be a whole number of days.");
  const rows = activities.filter((a) => a.phaseId === source.id).sort((a, b) => a.order - b.order);
  if (rows.length === 0) return fail("The source phase has no activities.");

  const start = activities.filter((a) => a.phaseId === target.id).length;
  const copies = cloneActivities(
    rows,
    { phaseId: target.id, offsetDays: input.offsetDays, nameFrom: source.name, nameTo: target.name },
    () => crypto.randomUUID(),
  ).map((a, i) => ({ ...a, order: start + i }));

  const { data, error } = await supabase()
    .from("activities")
    .insert(
      copies.map((a) => ({
        ...activityToRow(a),
        id: a.id,
        project_id: projectId,
        phase_id: target.id,
        name: a.name,
        planned_start: a.plannedStart,
        planned_end: a.plannedEnd,
        baseline_start: a.plannedStart,
        baseline_end: a.plannedEnd,
        created_by: me(),
      })),
    )
    .select();
  if (error) return fail(friendlyError(error));
  set({ activities: [...get().activities, ...(data ?? []).map(activityFromRow)] });
  refreshSoon();
  return ok;
}

/* ───────────────────────────── remarks ───────────────────────────── */

export async function addRemark(input: { activityId: string; text: string; kind: Remark["kind"] }): Promise<Result> {
  const projectId = get().projectId;
  const text = input.text.trim();
  if (!projectId) return fail("No project selected.");
  if (!text) return fail("Write a remark first.", { text: "Required." });
  const { data, error } = await supabase()
    .from("activity_remarks")
    .insert({ project_id: projectId, activity_id: input.activityId, kind: input.kind, body: text, created_by: me() ?? undefined })
    .select("*, profiles(full_name)")
    .single();
  if (error) return fail(friendlyError(error));
  set({ remarks: [remarkFromRow(data), ...get().remarks] });
  refreshSoon();
  return ok;
}

/* ───────────────────────────── vendors ───────────────────────────── */

export interface VendorDraft {
  name: string;
  trade: Trade;
  contactName: string;
  phone: string;
  email: string;
  paymentTerms: string;
  /** Contract value on this project (paise); stored on the vendor's work order. */
  contractValue: number;
}

export async function saveVendor(id: string | null, draft: VendorDraft): Promise<Result> {
  const projectId = get().projectId;
  const errors: Record<string, string> = {};
  if (!draft.name.trim()) errors.name = "Name is required.";
  if (!Number.isFinite(draft.contractValue) || draft.contractValue < 0) errors.contractValue = "Enter a valid amount.";
  if (draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) errors.email = "Enter a valid email.";
  const first = Object.values(errors)[0];
  if (first) return fail(first, errors);

  const row = {
    name: draft.name.trim(),
    trade: draft.trade,
    contact_name: draft.contactName || null,
    phone: draft.phone || null,
    email: draft.email || null,
    payment_terms: draft.paymentTerms || null,
  };
  const sb = supabase();
  const res = id
    ? await sb.from("vendors").update(row).eq("id", id).select().single()
    : await sb.from("vendors").insert({ ...row, created_by: me() }).select().single();
  if (res.error) return fail(friendlyError(res.error));
  const vendorId = res.data.id;

  // Contract value lives on the vendor's work order for this project.
  if (projectId) {
    const existing = get().workOrders.find((w) => w.vendorId === vendorId);
    if (existing) {
      if (existing.contractValue !== draft.contractValue) {
        const { error } = await sb.from("work_orders").update({ contract_value_paise: draft.contractValue }).eq("id", existing.id);
        if (error) return fail(friendlyError(error));
      }
    } else if (draft.contractValue > 0) {
      const number = `WO-${String(get().workOrders.length + 1).padStart(3, "0")}`;
      const { error } = await sb.from("work_orders").insert({
        project_id: projectId,
        vendor_id: vendorId,
        number,
        title: `${row.name} — main contract`,
        contract_value_paise: draft.contractValue,
        created_by: me(),
      });
      if (error) return fail(friendlyError(error));
    }
  }
  await loadProject(projectId, { quiet: true });
  return ok;
}

/** Vendors are never hard-deleted (invoices and history point at them); they're deactivated. */
export async function deactivateVendor(id: string): Promise<Result> {
  const { error } = await supabase().from("vendors").update({ is_active: false }).eq("id", id);
  if (error) return fail(friendlyError(error));
  set({ vendors: get().vendors.filter((v) => v.id !== id) });
  refreshSoon();
  return ok;
}

/* ───────────────────────────── members (Admin, FR-8.2) ───────────────────────────── */

export async function addMember(input: { email: string; role: Role; vendorId: string | null }): Promise<Result> {
  const projectId = get().projectId;
  const email = input.email.trim().toLowerCase();
  if (!projectId) return fail("No project selected.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email.", { email: "Enter a valid email." });
  if (input.role === "contractor" && !input.vendorId) return fail("Choose the contractor's vendor.", { vendorId: "Required for contractors." });

  const sb = supabase();
  const { data: profile, error } = await sb.from("profiles").select("id").eq("email", email).maybeSingle();
  if (error) return fail(friendlyError(error));
  if (!profile) {
    return fail(`${email} hasn't signed in yet. Ask them to open SiteWatch and sign in once, then add them here.`, {
      email: "Not signed up yet.",
    });
  }
  const res = await sb.from("project_members").upsert({
    project_id: projectId,
    user_id: profile.id,
    role: input.role,
    vendor_id: input.role === "contractor" ? input.vendorId : null,
    added_by: me(),
  });
  if (res.error) return fail(friendlyError(res.error));
  await loadProject(projectId, { quiet: true });
  return ok;
}

export async function removeMember(userId: string): Promise<Result> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  if (userId === me()) return fail("You can't remove yourself.");
  const { error } = await supabase().from("project_members").delete().eq("project_id", projectId).eq("user_id", userId);
  if (error) return fail(friendlyError(error));
  set({ members: get().members.filter((m) => m.userId !== userId) });
  return ok;
}

/* ───────────────────────────── helpers for views ───────────────────────────── */

/** Snapshot of the current data, for read-only helpers. */
export function useSnapshot(): DataSnapshot {
  const projects = useData((s) => s.projects);
  const phases = useData((s) => s.phases);
  const activities = useData((s) => s.activities);
  const vendors = useData((s) => s.vendors);
  const remarks = useData((s) => s.remarks);
  const audit = useData((s) => s.audit);
  return { version: 1, projects, phases, activities, vendors, remarks, audit };
}

/** Download what you can see on this project as JSON (NFR-6 "export on demand"). */
export function downloadBackup() {
  const s = get();
  const data = {
    exportedAt: new Date().toISOString(),
    projects: s.projects,
    phases: s.phases,
    activities: s.activities,
    vendors: s.vendors,
    remarks: s.remarks,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sitewatch-export-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

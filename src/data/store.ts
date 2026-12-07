"use client";

import { create } from "zustand";

import { cloneActivities, normalizeProgress, reconcileProgressPatch, validateActivity } from "@/domain/schedule";
import type { Role } from "@/domain/permissions";
import type { ImportPlan } from "@/domain/schedule-csv";
import type { Activity, Phase, Remark, Trade } from "@/domain/types";
import { todayISO } from "@/lib/dates";
import { compressImage } from "@/lib/images";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import { enqueue, isNetworkError, markFailed, removeFromOutbox, useOutbox, type OutboxItem } from "./outbox";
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

export type Result = { ok: true; queued?: boolean } | { ok: false; error: string; fieldErrors: Record<string, string> };

const ok: Result = { ok: true };
const fail = (error: string, fieldErrors: Record<string, string> = {}): Result => ({ ok: false, error, fieldErrors });

export interface Attachment {
  id: string;
  activityId: string;
  storagePath: string;
  fileName: string | null;
  caption: string | null;
  uploadedBy: string;
  createdAt: string;
  /** Not yet uploaded (queued offline); shown from a local object URL. */
  pending?: boolean;
  localUrl?: string;
}

export interface PendingInvite {
  sentAt: string | null;
  sendCount: number;
  /** "sent" | "link_only" | "failed: …" */
  emailStatus: string | null;
}

export interface Member {
  userId: string;
  name: string;
  email: string | null;
  role: Role;
  vendorId: string | null;
  /** WhatsApp number (E.164), used to send invitations. */
  phone: string | null;
  /** Invited but hasn't signed in yet (visible to Admins). */
  invite?: PendingInvite;
}

interface DataState extends Omit<DataSnapshot, "version"> {
  projectId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** True once the current project's data has loaded. */
  ready: boolean;
  members: Member[];
  /** Photos/files attached to activities (metadata; URLs are signed on demand). */
  attachments: Attachment[];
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
  attachments: [],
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
      .select("user_id, role, vendor_id, profile:profiles!project_members_user_id_fkey(full_name, email, phone)")
      .eq("project_id", projectId),
    sb.from("audit_log").select("*").eq("project_id", projectId).order("at", { ascending: false }).limit(25),
    sb.from("vendors").select("*").eq("project_id", projectId).eq("is_active", true).order("name"),
  ]);
  const files = await sb
    .from("attachments")
    .select("id, entity_id, storage_path, file_name, caption, uploaded_by, created_at")
    .eq("project_id", projectId)
    .eq("entity_type", "activity")
    .order("created_at", { ascending: false });
  // Pending invitations (Admins only — RLS returns nothing for others).
  const invites = await sb
    .from("project_invites")
    .select("user_id, last_sent_at, send_count, email_status")
    .eq("project_id", projectId)
    .is("accepted_at", null);
  if (seq !== loadSeq) return; // a newer load started (project switched)

  const firstError = [proj, phases, acts, remarks, wos, members, audit, vendors, files].find((r) => r.error)?.error;
  if (firstError) {
    set({ status: "error", ready: false, error: friendlyError(firstError) });
    return;
  }

  type InviteRow = { user_id: string; last_sent_at: string | null; send_count: number; email_status: string | null };
  const pending = new Map(((invites.data ?? []) as InviteRow[]).map((i) => [i.user_id, i]));
  const memberList: Member[] = (members.data ?? []).map((m) => {
    const inv = pending.get(m.user_id);
    return {
      userId: m.user_id,
      name: m.profile?.full_name ?? "Unknown",
      email: m.profile?.email ?? null,
      phone: m.profile?.phone ?? null,
      role: m.role,
      vendorId: m.vendor_id,
      invite: inv ? { sentAt: inv.last_sent_at, sendCount: inv.send_count, emailStatus: inv.email_status } : undefined,
    };
  });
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
    attachments: (files.data ?? []).map((f) => ({
      id: f.id,
      activityId: f.entity_id,
      storagePath: f.storage_path,
      fileName: f.file_name,
      caption: f.caption,
      uploadedBy: f.uploaded_by,
      createdAt: f.created_at,
    })),
  });
  applyPendingOutbox(projectId);
}

/** Re-apply edits still waiting in the offline outbox, so a reload never "loses" them. */
function applyPendingOutbox(projectId: string) {
  const pending = useOutbox.getState().items.filter((i) => i.projectId === projectId && !i.failed);
  if (pending.length === 0) return;
  let { activities, remarks, attachments } = get();
  for (const item of pending) {
    if (item.kind === "activity-update") {
      const id = String(item.payload.id);
      const patch = item.payload.patch as Partial<Activity>;
      activities = activities.map((a) => (a.id === id ? normalizeProgress({ ...a, ...patch }, todayISO()) : a));
    } else if (item.kind === "remark" && !remarks.some((r) => r.id === item.payload.id)) {
      remarks = [item.payload.remark as Remark, ...remarks];
    } else if (item.kind === "photo" && !attachments.some((a) => a.id === item.payload.id)) {
      attachments = [
        {
          ...(item.payload.attachment as Attachment),
          pending: true,
          localUrl: item.blob ? URL.createObjectURL(item.blob) : undefined,
        },
        ...attachments,
      ];
    }
  }
  set({ activities, remarks, attachments });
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
  const errors = validateActivity(input, { today: todayISO() }) as Record<string, string>;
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
export async function updateActivity(id: string, rawPatch: Partial<ActivityDraft>): Promise<Result> {
  const before = get().activities.find((a) => a.id === id);
  if (!before) return fail("Activity not found.");
  const patch = reconcileProgressPatch(before, rawPatch);
  const merged = { ...before, ...patch };
  const invalid = validationResult(merged);
  if (invalid) return invalid;

  const queueIt = async () => {
    await enqueue({
      id: crypto.randomUUID(),
      kind: "activity-update",
      projectId: before.projectId,
      label: `Progress: ${before.name}`,
      payload: { id, patch },
    });
    set({ activities: get().activities.map((a) => (a.id === id ? normalizeProgress(merged, todayISO()) : a)) });
    return { ok: true as const, queued: true };
  };
  if (typeof window !== "undefined" && navigator.onLine === false) return queueIt();

  const { data, error } = await sendActivityUpdate(id, patch);
  if (error) return isNetworkError(error) ? queueIt() : fail(friendlyError(error));
  set({ activities: get().activities.map((a) => (a.id === id ? activityFromRow(data!) : a)) });
  refreshSoon();
  return ok;
}

function sendActivityUpdate(id: string, patch: Partial<ActivityDraft>) {
  return supabase().from("activities").update(activityToRow(patch)).eq("id", id).select().single();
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

/** Move an activity up/down within its phase (swaps sort order with its neighbour). */
export async function moveActivity(id: string, direction: -1 | 1): Promise<Result> {
  const a = get().activities.find((x) => x.id === id);
  if (!a) return fail("Activity not found.");
  const siblings = get()
    .activities.filter((x) => x.phaseId === a.phaseId)
    .sort((x, y) => x.order - y.order || x.name.localeCompare(y.name));
  const i = siblings.findIndex((x) => x.id === id);
  const other = siblings[i + direction];
  if (!other) return ok;
  // Re-number the whole phase so duplicate orders (e.g. after imports) resolve cleanly.
  const reordered = [...siblings];
  reordered[i] = other;
  reordered[i + direction] = a;
  const changes = reordered.map((x, n) => ({ id: x.id, order: n })).filter((c) => siblings.find((x) => x.id === c.id)!.order !== c.order);
  set({ activities: get().activities.map((x) => ({ ...x, order: changes.find((c) => c.id === x.id)?.order ?? x.order })) });
  const sb = supabase();
  const results = await Promise.all(changes.map((c) => sb.from("activities").update({ sort_order: c.order }).eq("id", c.id)));
  const error = results.find((r) => r.error)?.error;
  if (error) {
    refreshSoon();
    return fail(friendlyError(error));
  }
  return ok;
}

/** Bulk import from a validated CSV plan (§2.4). Creates missing phases; skips rows with errors/duplicates. */
export async function importActivities(plan: ImportPlan): Promise<Result & { imported?: number }> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  const rows = plan.rows.filter((r) => r.errors.length === 0 && !r.duplicate);
  if (rows.length === 0) return fail("Nothing to import — fix the errors shown first.");
  if (rows.length > 2000) return fail("Import at most 2,000 activities at a time.");
  const sb = supabase();
  const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");

  // 1. Phases
  const phaseId = new Map(get().phases.map((p) => [norm(p.name), p.id]));
  const missing = [...new Set(rows.map((r) => r.phaseName.trim()))].filter((n) => !phaseId.has(norm(n)));
  if (missing.length > 0) {
    const base = Math.max(-1, ...get().phases.map((p) => p.order)) + 1;
    const { data, error } = await sb
      .from("phases")
      .insert(
        missing.map((name, i) => ({
          project_id: projectId,
          name,
          kind: (/floor|slab/i.test(name) ? "floor" : /found|footing/i.test(name) ? "foundation" : "other") as Phase["kind"],
          sort_order: base + i,
        })),
      )
      .select();
    if (error) return fail(friendlyError(error));
    for (const p of data ?? []) phaseId.set(norm(p.name), p.id);
  }

  // 2. Activities (client ids so predecessors inside the file can be linked in one insert)
  const ids = new Map<string, string>(get().activities.map((a) => [norm(a.name), a.id]));
  const newIds = rows.map(() => crypto.randomUUID());
  rows.forEach((r, i) => ids.set(norm(r.name), newIds[i]!));
  const orderBase = new Map<string, number>();
  for (const a of get().activities) orderBase.set(a.phaseId, Math.max(orderBase.get(a.phaseId) ?? -1, a.order));
  const payload = rows.map((r, i) => {
    const ph = phaseId.get(norm(r.phaseName))!;
    const order = (orderBase.get(ph) ?? -1) + 1;
    orderBase.set(ph, order);
    const pred = r.predecessorName ? ids.get(norm(r.predecessorName)) ?? null : null;
    return {
      id: newIds[i]!,
      project_id: projectId,
      phase_id: ph,
      name: r.name.trim(),
      trade: r.trade,
      planned_start: r.plannedStart,
      planned_end: r.plannedEnd,
      baseline_start: r.plannedStart,
      baseline_end: r.plannedEnd,
      actual_start: r.actualStart,
      actual_end: r.actualEnd,
      progress: r.progress,
      status: r.status,
      vendor_id: r.vendorId,
      predecessor_id: pred === newIds[i] ? null : pred,
      sort_order: order,
      created_by: me(),
    };
  });
  for (let i = 0; i < payload.length; i += 500) {
    const { error } = await sb.from("activities").insert(payload.slice(i, i + 500));
    if (error) return fail(`${friendlyError(error)}${i > 0 ? ` (first ${i} rows were imported)` : ""}`);
  }
  await loadProject(projectId, { quiet: true });
  return { ok: true, imported: payload.length };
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
  const id = crypto.randomUUID();
  const row = { id, project_id: projectId, activity_id: input.activityId, kind: input.kind, body: text, created_by: me() ?? undefined };
  const optimistic: Remark = {
    id,
    activityId: input.activityId,
    kind: input.kind,
    text,
    userId: me() ?? "",
    userName: useSession.getState().profile?.name ?? "Me",
    at: new Date().toISOString(),
  };
  const queueIt = async () => {
    const activity = get().activities.find((a) => a.id === input.activityId);
    await enqueue({
      id: crypto.randomUUID(),
      kind: "remark",
      projectId,
      label: `Remark: ${activity?.name ?? "activity"}`,
      payload: { id, row, remark: optimistic },
    });
    set({ remarks: [optimistic, ...get().remarks] });
    return { ok: true as const, queued: true };
  };
  if (typeof window !== "undefined" && navigator.onLine === false) return queueIt();

  const { error } = await supabase().from("activity_remarks").insert(row);
  if (error) return isNetworkError(error) ? queueIt() : fail(friendlyError(error));
  set({ remarks: [optimistic, ...get().remarks] });
  refreshSoon();
  return ok;
}

/* ───────────────────────────── photos (FR-9.1, FR-9.3) ───────────────────────────── */

const BUCKET = "project-files";

export async function uploadActivityPhoto(activityId: string, file: File, caption?: string): Promise<Result> {
  const projectId = get().projectId;
  const activity = get().activities.find((a) => a.id === activityId);
  if (!projectId || !activity) return fail("Activity not found.");
  if (!file.type.startsWith("image/")) return fail("Choose a photo (JPG, PNG or HEIC).");
  if (file.size > 25 * 1024 * 1024) return fail("That photo is too large (max 25 MB).");

  const blob = await compressImage(file);
  const id = crypto.randomUUID();
  const ext = blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() ?? "jpg").toLowerCase();
  const attachment: Attachment = {
    id,
    activityId,
    storagePath: `${projectId}/activity/${activityId}/${id}.${ext}`,
    fileName: file.name,
    caption: caption?.trim() || null,
    uploadedBy: me() ?? "",
    createdAt: new Date().toISOString(),
  };
  const meta = { takenAt: file.lastModified ? new Date(file.lastModified).toISOString() : null, mime: blob.type || file.type, size: blob.size };

  const queueIt = async () => {
    await enqueue({ id: crypto.randomUUID(), kind: "photo", projectId, label: `Photo: ${activity.name}`, payload: { id, attachment, meta }, blob });
    set({ attachments: [{ ...attachment, pending: true, localUrl: URL.createObjectURL(blob) }, ...get().attachments] });
    return { ok: true as const, queued: true };
  };
  if (typeof window !== "undefined" && navigator.onLine === false) return queueIt();

  const error = await sendPhoto(projectId, attachment, meta, blob);
  if (error) return isNetworkError(error) ? queueIt() : fail(friendlyError(error));
  set({ attachments: [attachment, ...get().attachments] });
  return ok;
}

async function sendPhoto(
  projectId: string,
  a: Attachment,
  meta: { takenAt: string | null; mime: string; size: number },
  blob: Blob,
): Promise<{ message: string; code?: string } | null> {
  const sb = supabase();
  const up = await sb.storage.from(BUCKET).upload(a.storagePath, blob, { contentType: meta.mime, upsert: false });
  if (up.error && !/exists|duplicate/i.test(up.error.message)) return up.error;
  const ins = await sb.from("attachments").insert({
    id: a.id,
    project_id: projectId,
    entity_type: "activity",
    entity_id: a.activityId,
    kind: "photo",
    storage_path: a.storagePath,
    file_name: a.fileName,
    mime_type: meta.mime,
    size_bytes: meta.size,
    caption: a.caption,
    taken_at: meta.takenAt,
    uploaded_by: a.uploadedBy || undefined,
  });
  if (ins.error && ins.error.code !== "23505") return ins.error;
  return null;
}

/** Short-lived signed URLs for private photos. */
export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data } = await supabase().storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

export async function deleteActivityPhoto(attachmentId: string): Promise<Result> {
  const a = get().attachments.find((x) => x.id === attachmentId);
  if (!a) return fail("Photo not found.");
  const sb = supabase();
  const { error, count } = await sb.from("attachments").delete({ count: "exact" }).eq("id", attachmentId);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only the PM or Admin can delete photos.");
  await sb.storage.from(BUCKET).remove([a.storagePath]);
  set({ attachments: get().attachments.filter((x) => x.id !== attachmentId) });
  return ok;
}

/* ───────────────────────────── change history (FR-1.10) ───────────────────────────── */

export async function loadActivityHistory(activityId: string) {
  const { data, error } = await supabase()
    .from("audit_log")
    .select("*")
    .eq("table_name", "activities")
    .eq("row_id", activityId)
    .order("at", { ascending: false })
    .limit(100);
  if (error) return { ok: false as const, error: friendlyError(error), entries: [] };
  const names = new Map(get().members.map((m) => [m.userId, m.name]));
  return { ok: true as const, entries: (data ?? []).map((r) => auditFromRow(r, names)) };
}

/* ───────────────────────────── outbox sync ───────────────────────────── */

let flushing = false;

/** Send queued offline edits in order. Stops at the first network failure; server rejections are marked failed. */
export async function flushOutbox(): Promise<void> {
  if (flushing) return;
  if (typeof window !== "undefined" && navigator.onLine === false) return;
  flushing = true;
  useOutbox.setState({ syncing: true });
  try {
    const items = useOutbox.getState().items.filter((i) => !i.failed);
    for (const item of items) {
      const error = await sendOutboxItem(item);
      if (!error) {
        await removeFromOutbox(item.id);
        continue;
      }
      if (isNetworkError(error)) break;
      await markFailed(item.id, friendlyError(error));
    }
  } finally {
    flushing = false;
    useOutbox.setState({ syncing: false });
    refreshSoon();
  }
}

async function sendOutboxItem(item: OutboxItem): Promise<{ message: string; code?: string } | null> {
  const p = item.payload;
  if (item.kind === "activity-update") {
    const { error } = await sendActivityUpdate(String(p.id), p.patch as Partial<ActivityDraft>);
    return error;
  }
  if (item.kind === "remark") {
    const { error } = await supabase().from("activity_remarks").insert(p.row as never);
    return error && error.code !== "23505" ? error : null;
  }
  if (item.kind === "photo" && item.blob) {
    return sendPhoto(item.projectId, p.attachment as Attachment, p.meta as { takenAt: string | null; mime: string; size: number }, item.blob);
  }
  return null;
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
    : projectId
      ? await sb.from("vendors").insert({ ...row, project_id: projectId, created_by: me() }).select().single()
      : null;
  if (!res) return fail("Choose a project first.");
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

/** Deactivated vendors of the current project (Vendors page → "Show deactivated"). */
export async function loadInactiveVendors(): Promise<{ id: string; name: string; trade: Trade }[]> {
  const projectId = get().projectId;
  if (!projectId) return [];
  const { data } = await supabase()
    .from("vendors")
    .select("id, name, trade")
    .eq("project_id", projectId)
    .eq("is_active", false)
    .order("name");
  return (data ?? []) as { id: string; name: string; trade: Trade }[];
}

export async function reactivateVendor(id: string): Promise<Result> {
  const { error, count } = await supabase().from("vendors").update({ is_active: true }, { count: "exact" }).eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only this project's PM or Admin can reactivate vendors.");
  await loadProject(get().projectId, { quiet: true });
  return ok;
}

/** Vendors are never hard-deleted (invoices and history point at them); they're deactivated — on this project only. */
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

export type InviteResult =
  | {
      ok: true;
      status: "sent" | "link_only" | "failed" | "active";
      detail?: string;
      link?: string;
      email: string;
      phone: string | null;
      /** Automatic WhatsApp: sent, no number, WhatsApp Business not connected yet, or failed. */
      whatsapp: "sent" | "no_phone" | "not_set_up" | "failed";
      whatsappDetail?: string;
    }
  | { ok: false; error: string; fieldErrors: Record<string, string> };

/**
 * FR-8.2: invite someone who hasn't signed in yet. The server function creates their account, adds
 * them with the role, and emails a one-time link that also signs them in (or returns the link to
 * share when email isn't set up yet). Also used to re-send an invitation.
 */
export async function inviteMember(input: { email: string; role: Role; vendorId: string | null; phone?: string | null }): Promise<InviteResult> {
  const projectId = get().projectId;
  const email = input.email.trim().toLowerCase();
  if (!projectId) return { ok: false, error: "No project selected.", fieldErrors: {} };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter a valid email.", fieldErrors: { email: "Enter a valid email." } };
  if (input.role === "contractor" && !input.vendorId) {
    return { ok: false, error: "Choose the contractor's vendor.", fieldErrors: { vendorId: "Required for contractors." } };
  }
  const { data, error } = await supabase().functions.invoke("invite-member", {
    body: { projectId, email, role: input.role, vendorId: input.vendorId, phone: input.phone ?? null },
  });
  if (error) {
    // Function errors carry a JSON body with a readable message.
    let message = "Couldn't send the invitation. Try again.";
    try {
      const ctx = (error as { context?: Response }).context;
      const body = ctx ? await ctx.json() : null;
      if (body?.error) message = body.error;
    } catch {
      /* keep default */
    }
    if (/fetch|network/i.test(error.message)) message = "No connection. Check your internet and try again.";
    return { ok: false, error: message, fieldErrors: {} };
  }
  await loadProject(projectId, { quiet: true });
  const status = String(data?.status ?? "link_only");
  const wa = String(data?.whatsapp ?? "not_set_up");
  return {
    ok: true,
    email,
    phone: data?.phone ?? input.phone ?? null,
    status: status === "sent" ? "sent" : status === "active" ? "active" : status.startsWith("failed") ? "failed" : "link_only",
    detail: status.startsWith("failed") ? status.replace(/^failed:\s*/, "") : undefined,
    link: data?.link,
    whatsapp: wa === "sent" ? "sent" : wa === "no_phone" ? "no_phone" : wa.startsWith("failed") ? "failed" : "not_set_up",
    whatsappDetail: wa.startsWith("failed") ? wa.replace(/^failed:\s*/, "") : undefined,
  };
}

/** Set (or clear) the WhatsApp number of someone on this project (Admin). */
export async function setMemberPhone(userId: string, phone: string | null): Promise<Result> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  const { data, error } = await supabase().rpc("set_member_phone", { p_project: projectId, p_user: userId, p_phone: phone ?? "" });
  if (error) return fail(friendlyError(error), { phone: friendlyError(error) });
  set({ members: get().members.map((m) => (m.userId === userId ? { ...m, phone: (data as string | null) ?? null } : m)) });
  return ok;
}

/** FR-8.2: change someone's role on this project (Admin). Takes effect for them immediately. */
export async function updateMember(userId: string, role: Role, vendorId: string | null): Promise<Result> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  if (userId === me()) return fail("You can't change your own role — ask another Admin.");
  if (role === "contractor" && !vendorId) return fail("Choose the contractor's vendor.", { vendorId: "Required for contractors." });
  const { error, count } = await supabase()
    .from("project_members")
    .update({ role, vendor_id: role === "contractor" ? vendorId : null }, { count: "exact" })
    .eq("project_id", projectId)
    .eq("user_id", userId);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only an Admin can change roles.");
  set({ members: get().members.map((m) => (m.userId === userId ? { ...m, role, vendorId: role === "contractor" ? vendorId : null } : m)) });
  return ok;
}

export async function removeMember(userId: string): Promise<Result> {
  const projectId = get().projectId;
  if (!projectId) return fail("No project selected.");
  if (userId === me()) return fail("You can't remove yourself.");
  const { error, count } = await supabase()
    .from("project_members")
    .delete({ count: "exact" })
    .eq("project_id", projectId)
    .eq("user_id", userId);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only an Admin can remove people.");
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

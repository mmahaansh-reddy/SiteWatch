"use client";

/**
 * Permits register + document archive (FR-9.2, FR-13.1–13.5).
 * RLS decides who sees what: PM/Admin everything, Site Engineers read all, contractors only
 * their own vendor's documents (no permits). Files live under <project>/documents/<document>/.
 */
import { create } from "zustand";

import {
  documentPath,
  MAX_DOC_BYTES,
  parseTags,
  validateDocument,
  validatePermit,
  type DocCategory,
  type DocumentInput,
  type DocVersion,
  type Permit,
  type PermitInput,
  type ProjectDocument,
} from "@/domain/records";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import { useData, type Result } from "./store";

const BUCKET = "project-files";

interface RecordsState {
  projectId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  documents: ProjectDocument[];
  permits: Permit[];
  /** Project default reminder lead time (days). */
  permitReminderDays: number;
}

export const useRecords = create<RecordsState>()(() => ({
  projectId: null,
  status: "idle",
  error: null,
  documents: [],
  permits: [],
  permitReminderDays: 30,
}));

const set = useRecords.setState;
const get = useRecords.getState;
const ok: Result = { ok: true };
const fail = (error: string, fieldErrors: Record<string, string> = {}): Result => ({ ok: false, error, fieldErrors });
const me = () => useSession.getState().profile?.id ?? null;

let seq = 0;

export async function loadRecords(projectId: string | null, opts: { quiet?: boolean } = {}) {
  const n = ++seq;
  if (!projectId) {
    set({ projectId: null, status: "ready", documents: [], permits: [], error: null });
    return;
  }
  if (!opts.quiet || get().projectId !== projectId) set({ projectId, status: "loading", error: null });
  const sb = supabase();
  const [docs, versions, permits, project] = await Promise.all([
    sb.from("documents").select("id, project_id, vendor_id, category, title, description, tags, current_version, created_at, updated_at").eq("project_id", projectId).order("title"),
    sb.from("document_versions").select("*").eq("project_id", projectId).order("version", { ascending: false }),
    sb.from("permits").select("*").eq("project_id", projectId).order("permit_type"),
    sb.from("projects").select("permit_reminder_days").eq("id", projectId).maybeSingle(),
  ]);
  if (n !== seq) return;
  const error = docs.error ?? versions.error;
  if (error) {
    set({ status: "error", error: friendlyError(error) });
    return;
  }
  const names = new Map(useData.getState().members.map((m) => [m.userId, m.name]));
  const byDoc = new Map<string, DocVersion[]>();
  for (const v of versions.data ?? []) {
    const list = byDoc.get(v.document_id) ?? [];
    list.push({
      id: v.id,
      documentId: v.document_id,
      version: v.version,
      storagePath: v.storage_path,
      fileName: v.file_name,
      mimeType: v.mime_type,
      sizeBytes: v.size_bytes,
      notes: v.notes ?? "",
      uploadedBy: v.uploaded_by,
      uploadedByName: names.get(v.uploaded_by) ?? "Unknown",
      uploadedAt: v.uploaded_at,
    });
    byDoc.set(v.document_id, list);
  }
  set({
    projectId,
    status: "ready",
    error: null,
    permitReminderDays: project.data?.permit_reminder_days ?? 30,
    documents: (docs.data ?? []).map((d) => ({
      id: d.id,
      projectId: d.project_id,
      vendorId: d.vendor_id,
      category: d.category as DocCategory,
      title: d.title,
      description: d.description ?? "",
      tags: d.tags ?? [],
      currentVersion: d.current_version,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      versions: byDoc.get(d.id) ?? [],
    })),
    // Contractors can't read permits (RLS) — an error there just means "none".
    permits: (permits.data ?? []).map((p) => ({
      id: p.id,
      projectId: p.project_id,
      documentId: p.document_id,
      permitType: p.permit_type,
      issuingAuthority: p.issuing_authority,
      referenceNumber: p.reference_number ?? "",
      appliedOn: p.applied_on,
      approvedOn: p.approved_on,
      validUntil: p.valid_until,
      status: p.status,
      reminderDays: p.reminder_days,
      notes: p.notes ?? "",
    })),
  });
}

const reload = () => loadRecords(get().projectId ?? useData.getState().projectId, { quiet: true });

/* ───────────────────────────── documents ───────────────────────────── */

async function uploadVersion(projectId: string, documentId: string, file: File, notes: string): Promise<Result> {
  if (file.size > MAX_DOC_BYTES) return fail("Files can be up to 50 MB.", { file: "Too large (max 50 MB)." });
  const sb = supabase();
  const path = documentPath(projectId, documentId, file.name, Date.now().toString(36));
  const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (up.error) return fail(friendlyError(up.error));
  const ins = await sb.from("document_versions").insert({
    project_id: projectId,
    document_id: documentId,
    storage_path: path,
    file_name: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
    notes: notes.trim() || null,
    uploaded_by: me() ?? undefined,
  });
  if (ins.error) {
    await sb.storage.from(BUCKET).remove([path]);
    return fail(friendlyError(ins.error));
  }
  return ok;
}

/** Add a document with its first file. Returns the new document id. */
export async function createDocument(input: DocumentInput, file: File | null): Promise<Result & { id?: string }> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  const errors = validateDocument(input, { needsFile: true, hasFile: !!file });
  if (Object.keys(errors).length) return fail("Check the highlighted fields.", errors);
  const sb = supabase();
  const id = crypto.randomUUID();
  const ins = await sb.from("documents").insert({
    id,
    project_id: projectId,
    vendor_id: input.vendorId || null,
    category: input.category,
    title: input.title.trim(),
    description: input.description.trim() || null,
    tags: parseTags(input.tags),
    created_by: me() ?? undefined,
  });
  if (ins.error) return fail(friendlyError(ins.error));
  const up = await uploadVersion(projectId, id, file!, "");
  if (!up.ok) {
    await sb.from("documents").delete().eq("id", id);
    return up;
  }
  await reload();
  return { ok: true, id };
}

export async function updateDocument(id: string, input: DocumentInput): Promise<Result> {
  const errors = validateDocument(input, { needsFile: false, hasFile: false });
  if (Object.keys(errors).length) return fail("Check the highlighted fields.", errors);
  const { error, count } = await supabase()
    .from("documents")
    .update(
      {
        vendor_id: input.vendorId || null,
        category: input.category,
        title: input.title.trim(),
        description: input.description.trim() || null,
        tags: parseTags(input.tags),
      },
      { count: "exact" },
    )
    .eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only the PM or Admin can change documents.");
  await reload();
  return ok;
}

/** FR-13.4: re-upload keeps every earlier version. */
export async function addDocumentVersion(documentId: string, file: File, notes: string): Promise<Result> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  const r = await uploadVersion(projectId, documentId, file, notes);
  if (r.ok) await reload();
  return r;
}

/** Delete a document with all its versions (PM / Admin). Permits linked to it keep their details. */
export async function deleteDocument(id: string): Promise<Result> {
  const doc = get().documents.find((d) => d.id === id);
  const sb = supabase();
  const { error, count } = await sb.from("documents").delete({ count: "exact" }).eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only the PM or Admin can delete documents.");
  const paths = doc?.versions.map((v) => v.storagePath) ?? [];
  if (paths.length) await sb.storage.from(BUCKET).remove(paths);
  await reload();
  return ok;
}

/** A short-lived link to open / download one version. */
export async function documentUrl(path: string, download?: string): Promise<string | null> {
  const { data } = await supabase()
    .storage.from(BUCKET)
    .createSignedUrl(path, 60 * 10, download ? { download } : undefined);
  return data?.signedUrl ?? null;
}

/* ───────────────────────────── permits ───────────────────────────── */

/**
 * Save a permit. If a certificate file is given it's stored as a "Permit / approval" document
 * (a new version if the permit already has one) and linked to the permit (FR-13.2).
 */
export async function savePermit(id: string | null, input: PermitInput, certificate: File | null): Promise<Result> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  const errors = validatePermit(input);
  if (Object.keys(errors).length) return fail("Check the highlighted fields.", errors);
  const sb = supabase();
  const existing = id ? get().permits.find((p) => p.id === id) : null;

  let documentId = existing?.documentId ?? null;
  if (certificate) {
    if (documentId) {
      const r = await uploadVersion(projectId, documentId, certificate, "Re-uploaded from the permit register");
      if (!r.ok) return r;
    } else {
      const r = await createDocument(
        {
          title: input.permitType.trim(),
          category: "permit",
          vendorId: "",
          description: `${input.issuingAuthority.trim()}${input.referenceNumber.trim() ? ` · Ref ${input.referenceNumber.trim()}` : ""}`,
          tags: "permit",
        },
        certificate,
      );
      if (!r.ok) return r;
      documentId = r.id ?? null;
    }
  }

  const row = {
    project_id: projectId,
    document_id: documentId,
    permit_type: input.permitType.trim(),
    issuing_authority: input.issuingAuthority.trim(),
    reference_number: input.referenceNumber.trim() || null,
    applied_on: input.appliedOn || null,
    approved_on: input.approvedOn || null,
    valid_until: input.validUntil || null,
    status: input.status,
    reminder_days: input.reminderDays.trim() === "" ? null : Number(input.reminderDays),
    notes: input.notes.trim() || null,
  };
  const res = id
    ? await sb.from("permits").update(row, { count: "exact" }).eq("id", id)
    : await sb.from("permits").insert(row, { count: "exact" });
  if (res.error) return fail(friendlyError(res.error));
  if (!res.count) return fail("Only the PM or Admin can change permits.");
  await reload();
  return ok;
}

export async function deletePermit(id: string): Promise<Result> {
  const { error, count } = await supabase().from("permits").delete({ count: "exact" }).eq("id", id);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only the PM or Admin can delete permits.");
  await reload();
  return ok;
}

/** Project default reminder lead time (Admin / PM). */
export async function setPermitReminderDays(days: number): Promise<Result> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  if (!Number.isInteger(days) || days < 0 || days > 365) return fail("0 to 365 days.");
  const { error, count } = await supabase()
    .from("projects")
    .update({ permit_reminder_days: days }, { count: "exact" })
    .eq("id", projectId);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("Only the PM or Admin can change this.");
  set({ permitReminderDays: days });
  return ok;
}

"use client";

import { create } from "zustand";

import { istDayRange, type DiaryEntry, type LabourLine, type Weather } from "@/domain/diary";
import type { Activity, Remark } from "@/domain/types";
import { compressImage } from "@/lib/images";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import { activityFromRow } from "./mappers";
import { signedPhotoUrls, useData, type Result } from "./store";

export interface DiaryPhoto {
  id: string;
  diaryId: string;
  storagePath: string;
  fileName: string | null;
  createdAt: string;
}

interface DiaryState {
  projectId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  entries: DiaryEntry[];
  photos: DiaryPhoto[];
}

export const useDiary = create<DiaryState>()(() => ({
  projectId: null,
  status: "idle",
  error: null,
  entries: [],
  photos: [],
}));

const set = useDiary.setState;
const get = useDiary.getState;
const ok: Result = { ok: true };
const fail = (error: string, fieldErrors: Record<string, string> = {}): Result => ({ ok: false, error, fieldErrors });
const me = () => useSession.getState().profile?.id ?? null;

let seq = 0;

/** All diary entries of a project (everyone on the project may read them — §6). */
export async function loadDiary(projectId: string | null, opts: { quiet?: boolean } = {}) {
  const n = ++seq;
  if (!projectId) {
    set({ projectId: null, status: "ready", entries: [], photos: [], error: null });
    return;
  }
  if (!opts.quiet || get().projectId !== projectId) set({ projectId, status: "loading", error: null });
  const sb = supabase();
  const [entries, labour, files] = await Promise.all([
    sb.from("site_diary_entries").select("*").eq("project_id", projectId).order("entry_date", { ascending: false }),
    sb.from("diary_labour").select("*").eq("project_id", projectId),
    sb
      .from("attachments")
      .select("id, entity_id, storage_path, file_name, created_at")
      .eq("project_id", projectId)
      .eq("entity_type", "diary")
      .order("created_at"),
  ]);
  if (n !== seq) return;
  const error = entries.error ?? labour.error ?? files.error;
  if (error) {
    set({ status: "error", error: friendlyError(error) });
    return;
  }
  const names = new Map(useData.getState().members.map((m) => [m.userId, m.name]));
  const byDiary = new Map<string, LabourLine[]>();
  for (const l of labour.data ?? []) {
    const list = byDiary.get(l.diary_id) ?? [];
    list.push({ id: l.id, trade: l.trade, vendorId: l.vendor_id, headcount: l.headcount });
    byDiary.set(l.diary_id, list);
  }
  set({
    projectId,
    status: "ready",
    error: null,
    entries: (entries.data ?? []).map(
      (r): DiaryEntry => ({
        id: r.id,
        projectId: r.project_id,
        date: r.entry_date,
        weather: r.weather as Weather,
        weatherNote: r.weather_note ?? "",
        visitors: r.visitors ?? "",
        equipmentOnSite: r.equipment_on_site ?? "",
        workSummary: r.work_summary,
        status: r.status,
        authorId: r.author_id,
        authorName: names.get(r.author_id) ?? "Unknown",
        submittedAt: r.submitted_at,
        updatedAt: r.updated_at,
        labour: (byDiary.get(r.id) ?? []).sort((a, b) => b.headcount - a.headcount),
      }),
    ),
    photos: (files.data ?? []).map((f) => ({
      id: f.id,
      diaryId: f.entity_id,
      storagePath: f.storage_path,
      fileName: f.file_name,
      createdAt: f.created_at,
    })),
  });
}

export interface DiaryDraft {
  date: string;
  weather: Weather;
  weatherNote: string;
  visitors: string;
  equipmentOnSite: string;
  workSummary: string;
  labour: LabourLine[];
}

/** Create or update the day's entry and its labour lines. `submit` locks it as the day's record. */
export async function saveDiary(id: string | null, draft: DiaryDraft, submit: boolean): Promise<Result & { id?: string }> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  const sb = supabase();
  const row = {
    entry_date: draft.date,
    weather: draft.weather,
    weather_note: draft.weatherNote.trim() || null,
    visitors: draft.visitors.trim() || null,
    equipment_on_site: draft.equipmentOnSite.trim() || null,
    work_summary: draft.workSummary.trim(),
    ...(submit ? { status: "submitted" as const } : {}),
  };
  let diaryId = id;
  if (id) {
    const { error } = await sb.from("site_diary_entries").update(row).eq("id", id);
    if (error) return fail(friendlyError(error));
  } else {
    const { data, error } = await sb
      .from("site_diary_entries")
      .insert({ ...row, project_id: projectId, author_id: me() ?? undefined })
      .select("id")
      .single();
    if (error) {
      return fail(
        error.code === "23505" ? `There's already a diary for ${draft.date}. Open it from the list to edit.` : friendlyError(error),
      );
    }
    diaryId = data.id;
  }

  // Replace labour lines (small set; delete + insert keeps it simple and exact).
  const del = await sb.from("diary_labour").delete().eq("diary_id", diaryId!);
  if (del.error) return fail(friendlyError(del.error));
  const lines = draft.labour.filter((l) => l.headcount > 0);
  if (lines.length > 0) {
    const ins = await sb.from("diary_labour").insert(
      lines.map((l) => ({ project_id: projectId, diary_id: diaryId!, trade: l.trade, vendor_id: l.vendorId, headcount: l.headcount })),
    );
    if (ins.error) return fail(friendlyError(ins.error));
  }
  await loadDiary(projectId, { quiet: true });
  return { ok: true, id: diaryId! };
}

/** FR-10.2: what happened on site that day, from activity updates and remarks the user can see. */
export async function loadDayActivity(date: string): Promise<{ touched: Activity[]; remarks: Remark[] }> {
  const { projectId, remarks, activities } = useData.getState();
  if (!projectId) return { touched: [], remarks: [] };
  const { from, to } = istDayRange(date);
  const { data } = await supabase()
    .from("activities")
    .select("*")
    .eq("project_id", projectId)
    .or(`and(updated_at.gte.${from},updated_at.lt.${to}),actual_start.eq.${date},actual_end.eq.${date}`);
  const touched = (data ?? []).map(activityFromRow);
  // Prefer the in-memory copy (includes offline edits not yet synced).
  const merged = touched.map((t) => activities.find((a) => a.id === t.id) ?? t);
  const dayRemarks = remarks.filter((r) => r.at >= from && r.at < to);
  return { touched: merged, remarks: dayRemarks };
}

export async function uploadDiaryPhoto(diaryId: string, file: File): Promise<Result> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  if (!file.type.startsWith("image/")) return fail("Choose a photo.");
  if (file.size > 25 * 1024 * 1024) return fail("That photo is too large (max 25 MB).");
  const blob = await compressImage(file);
  const id = crypto.randomUUID();
  const path = `${projectId}/diary/${diaryId}/${id}.${blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() ?? "jpg")}`;
  const sb = supabase();
  const up = await sb.storage.from("project-files").upload(path, blob, { contentType: blob.type || file.type });
  if (up.error) return fail(friendlyError(up.error));
  const ins = await sb.from("attachments").insert({
    id,
    project_id: projectId,
    entity_type: "diary",
    entity_id: diaryId,
    kind: "photo",
    storage_path: path,
    file_name: file.name,
    mime_type: blob.type || file.type,
    size_bytes: blob.size,
    taken_at: file.lastModified ? new Date(file.lastModified).toISOString() : null,
    uploaded_by: me() ?? undefined,
  });
  if (ins.error) return fail(friendlyError(ins.error));
  set({ photos: [...get().photos, { id, diaryId, storagePath: path, fileName: file.name, createdAt: new Date().toISOString() }] });
  return ok;
}

/** Delete a diary entry that is still a draft (author, PM or Admin), with its workforce lines and photos. */
export async function deleteDiaryDraft(diaryId: string): Promise<Result> {
  const projectId = useData.getState().projectId;
  if (!projectId) return fail("No project selected.");
  const sb = supabase();
  const { data, error } = await sb.rpc("delete_diary_draft", { p_diary: diaryId });
  if (error) return fail(friendlyError(error));
  const paths = (data as string[] | null) ?? [];
  if (paths.length) await sb.storage.from("project-files").remove(paths);
  set({
    entries: get().entries.filter((e) => e.id !== diaryId),
    photos: get().photos.filter((p) => p.diaryId !== diaryId),
  });
  return ok;
}

/** A progress photo taken or uploaded on a given day (activity or remark photo). */
export interface DayPhoto {
  id: string;
  storagePath: string;
  fileName: string | null;
  activityName: string | null;
}

/** FR-10.2: progress photos from that day's activity updates and remarks (uploaded or taken that day, IST). */
export async function loadDayPhotos(date: string): Promise<DayPhoto[]> {
  const { projectId, activities, remarks } = useData.getState();
  if (!projectId) return [];
  const { from, to } = istDayRange(date);
  const { data } = await supabase()
    .from("attachments")
    .select("id, entity_type, entity_id, storage_path, file_name")
    .eq("project_id", projectId)
    .in("entity_type", ["activity", "remark"])
    .eq("kind", "photo")
    .or(`and(created_at.gte.${from},created_at.lt.${to}),and(taken_at.gte.${from},taken_at.lt.${to})`)
    .order("created_at", { ascending: true });
  const nameOf = (type: string, id: string) => {
    const activityId = type === "remark" ? remarks.find((r) => r.id === id)?.activityId : id;
    return activities.find((a) => a.id === activityId)?.name ?? null;
  };
  return (data ?? []).map((f) => ({
    id: f.id,
    storagePath: f.storage_path,
    fileName: f.file_name,
    activityName: nameOf(f.entity_type, f.entity_id),
  }));
}

/**
 * Copy the day's progress photos into a diary entry (each copied once — re-filling skips ones
 * already there). Copies the file, so deleting it from the diary leaves the activity photo alone.
 */
export async function importDayPhotos(
  diaryId: string,
  photos: DayPhoto[],
): Promise<{ ok: true; added: number; skipped: number } | { ok: false; error: string }> {
  const projectId = useData.getState().projectId;
  if (!projectId) return { ok: false, error: "No project selected." };
  const sb = supabase();
  const already = get()
    .photos.filter((p) => p.diaryId === diaryId)
    .map((p) => p.storagePath);
  let added = 0;
  let skipped = 0;
  let lastError: string | null = null;
  for (const p of photos) {
    if (already.some((path) => path.includes(`/from-${p.id}.`))) {
      skipped++;
      continue;
    }
    const ext = p.storagePath.split(".").pop() || "jpg";
    const dest = `${projectId}/diary/${diaryId}/from-${p.id}.${ext}`;
    const copied = await sb.storage.from("project-files").copy(p.storagePath, dest);
    if (copied.error && !/exists/i.test(copied.error.message)) {
      lastError = friendlyError(copied.error);
      continue;
    }
    const id = crypto.randomUUID();
    const ins = await sb.from("attachments").insert({
      id,
      project_id: projectId,
      entity_type: "diary",
      entity_id: diaryId,
      kind: "photo",
      storage_path: dest,
      file_name: p.fileName,
      caption: p.activityName ? `From ${p.activityName}` : null,
      uploaded_by: me() ?? undefined,
    });
    if (ins.error) {
      if (ins.error.code === "23505") skipped++;
      else lastError = friendlyError(ins.error);
      continue;
    }
    added++;
    set({ photos: [...get().photos, { id, diaryId, storagePath: dest, fileName: p.fileName, createdAt: new Date().toISOString() }] });
  }
  if (added === 0 && lastError) return { ok: false, error: lastError };
  return { ok: true, added, skipped };
}

/** Remove a diary photo — the entry's author (draft or when editing after submission) or PM / Admin. */
export async function deleteDiaryPhoto(photoId: string): Promise<Result> {
  const photo = get().photos.find((p) => p.id === photoId);
  if (!photo) return fail("Photo not found.");
  const sb = supabase();
  const { error, count } = await sb.from("attachments").delete({ count: "exact" }).eq("id", photoId);
  if (error) return fail(friendlyError(error));
  if (!count) return fail("You can only remove photos from diary entries you can edit.");
  await sb.storage.from("project-files").remove([photo.storagePath]);
  set({ photos: get().photos.filter((p) => p.id !== photoId) });
  return ok;
}

export { signedPhotoUrls };

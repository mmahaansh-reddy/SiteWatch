"use client";

import { loadSession } from "@/components/auth/session-provider";
import { isValidISODate } from "@/lib/dates";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/stores/session";

import { friendlyError } from "./errors";
import { loadProject, type Result } from "./store";

export interface ProjectDraft {
  code: string;
  name: string;
  location: string;
  client: string;
  contractor: string;
  baselineStart: string;
  baselineEnd: string;
  budgetAlertPct: number;
  criticalDelayDays: number;
}

export function validateProject(d: ProjectDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.name.trim()) e.name = "Give the project a name.";
  if (!/^[A-Za-z0-9][A-Za-z0-9-_/]{1,19}$/.test(d.code.trim())) e.code = "2–20 letters, digits or - _ / (e.g. FX-VNP).";
  if (!isValidISODate(d.baselineStart)) e.baselineStart = "Pick the start date.";
  if (!isValidISODate(d.baselineEnd)) e.baselineEnd = "Pick the handover date.";
  else if (!e.baselineStart && d.baselineEnd < d.baselineStart) e.baselineEnd = "Handover can't be before the start.";
  if (!Number.isFinite(d.budgetAlertPct) || d.budgetAlertPct < 1 || d.budgetAlertPct > 100) e.budgetAlertPct = "1–100 %.";
  if (!Number.isInteger(d.criticalDelayDays) || d.criticalDelayDays < 0) e.criticalDelayDays = "Whole days, 0 or more.";
  return e;
}

const row = (d: ProjectDraft) => ({
  code: d.code.trim().toUpperCase(),
  name: d.name.trim(),
  location: d.location.trim() || null,
  client_name: d.client.trim() || null,
  main_contractor: d.contractor.trim() || null,
  baseline_start: d.baselineStart,
  baseline_end: d.baselineEnd,
  budget_alert_pct: d.budgetAlertPct,
  critical_delay_days: d.criticalDelayDays,
});

/** Platform admin creates a project and becomes its Founder's Office / PM. */
export async function createProject(d: ProjectDraft): Promise<Result & { id?: string }> {
  const errors = validateProject(d);
  if (Object.keys(errors).length) return { ok: false, error: Object.values(errors)[0]!, fieldErrors: errors };
  const me = useSession.getState().profile?.id;
  if (!me) return { ok: false, error: "Sign in again.", fieldErrors: {} };
  const sb = supabase();
  const { data, error } = await sb.from("projects").insert({ ...row(d), created_by: me }).select("id").single();
  if (error) {
    return {
      ok: false,
      error: error.code === "23505" ? `Project code ${d.code.toUpperCase()} is already used.` : friendlyError(error),
      fieldErrors: error.code === "23505" ? { code: "Already used." } : {},
    };
  }
  const m = await sb.from("project_members").insert({ project_id: data.id, user_id: me, role: "pm" });
  if (m.error) return { ok: false, error: friendlyError(m.error), fieldErrors: {} };
  await loadSession();
  useSession.getState().setCurrentProject(data.id);
  return { ok: true, id: data.id };
}

export async function updateProject(id: string, d: ProjectDraft): Promise<Result> {
  const errors = validateProject(d);
  if (Object.keys(errors).length) return { ok: false, error: Object.values(errors)[0]!, fieldErrors: errors };
  const { error } = await supabase().from("projects").update(row(d)).eq("id", id);
  if (error) return { ok: false, error: error.code === "23505" ? "That project code is already used." : friendlyError(error), fieldErrors: {} };
  await Promise.all([loadSession(), loadProject(id, { quiet: true })]);
  return { ok: true };
}

/**
 * Site diary rules (FR-10.1–10.5, FR-5.1/5.2). Pure functions — unit-tested.
 */
import { addDays } from "@/lib/dates";

import type { Activity, ISODate, Remark, Trade } from "./types";
import { REMARK_KIND_LABELS } from "./types";

export type Weather = "sunny" | "cloudy" | "rain" | "heavy_rain" | "windy" | "other";

export const WEATHER_LABELS: Record<Weather, string> = {
  sunny: "Sunny",
  cloudy: "Cloudy",
  rain: "Rain",
  heavy_rain: "Heavy rain",
  windy: "Windy",
  other: "Other",
};
export const WEATHERS = Object.keys(WEATHER_LABELS) as Weather[];

export interface LabourLine {
  id?: string;
  trade: Trade;
  vendorId: string | null;
  headcount: number;
}

export interface DiaryEntry {
  id: string;
  projectId: string;
  date: ISODate;
  weather: Weather;
  weatherNote: string;
  visitors: string;
  equipmentOnSite: string;
  workSummary: string;
  status: "draft" | "submitted";
  authorId: string;
  authorName: string;
  submittedAt: string | null;
  updatedAt: string;
  labour: LabourLine[];
}

export function totalHeadcount(labour: LabourLine[]): number {
  return labour.reduce((s, l) => s + (Number.isFinite(l.headcount) ? l.headcount : 0), 0);
}

/**
 * FR-10.5: days in [from, to] with no SUBMITTED entry. Today is never flagged
 * (the day isn't over); a saved draft still counts as missing until it is submitted.
 */
export function missingDiaryDays(
  entries: Pick<DiaryEntry, "date" | "status">[],
  from: ISODate,
  to: ISODate,
  today: ISODate,
): ISODate[] {
  const done = new Set(entries.filter((e) => e.status === "submitted").map((e) => e.date));
  const last = to < today ? to : addDays(today, -1);
  const out: ISODate[] = [];
  for (let d = from; d <= last; d = addDays(d, 1)) if (!done.has(d)) out.push(d);
  return out;
}

export interface DiaryValidation {
  date?: string;
  workSummary?: string;
  labour?: string;
}

export function validateDiary(
  input: Pick<DiaryEntry, "date" | "workSummary" | "labour">,
  opts: { today: ISODate; submitting: boolean },
): DiaryValidation {
  const errors: DiaryValidation = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors.date = "Pick a date.";
  else if (input.date > opts.today) errors.date = "A diary can't be dated in the future.";
  if (opts.submitting && input.workSummary.trim().length < 10) {
    errors.workSummary = "Describe the work done (at least a short sentence) before submitting.";
  }
  const bad = input.labour.find((l) => !Number.isInteger(l.headcount) || l.headcount < 0 || l.headcount > 5000);
  if (bad) errors.labour = "Headcount must be a whole number from 0 to 5000.";
  const keys = input.labour.map((l) => `${l.trade}|${l.vendorId ?? ""}`);
  if (new Set(keys).size !== keys.length) errors.labour = "Each trade/vendor pair can appear only once.";
  return errors;
}

/**
 * FR-10.2: draft "work executed" text from the day's activity updates and remarks,
 * so the engineer doesn't type the same thing twice.
 */
export function draftWorkSummary(
  touched: Pick<Activity, "id" | "name" | "progress" | "actualStart" | "actualEnd">[],
  remarks: Pick<Remark, "activityId" | "kind" | "text">[],
  date: ISODate,
): string {
  const lines: string[] = [];
  for (const a of touched) {
    const what =
      a.actualEnd === date ? "completed" : a.actualStart === date ? `started (${a.progress}%)` : `progress ${a.progress}%`;
    lines.push(`• ${a.name} — ${what}`);
  }
  const names = new Map(touched.map((a) => [a.id, a.name]));
  for (const r of remarks) {
    const label = r.kind === "note" ? "Note" : REMARK_KIND_LABELS[r.kind];
    lines.push(`• ${label}${names.get(r.activityId) ? ` (${names.get(r.activityId)})` : ""}: ${r.text}`);
  }
  return lines.join("\n");
}

/** FR-5.2: daily headcount series for the last `days` days (0 where no entry). */
export function labourSeries(entries: Pick<DiaryEntry, "date" | "labour">[], end: ISODate, days: number) {
  const byDate = new Map(entries.map((e) => [e.date, totalHeadcount(e.labour)]));
  const out: { date: ISODate; headcount: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(end, -i);
    out.push({ date: d, headcount: byDate.has(d) ? byDate.get(d)! : null });
  }
  return out;
}

/** IST day → UTC instant range, for "updated on this day" queries. */
export function istDayRange(date: ISODate): { from: string; to: string } {
  const start = new Date(`${date}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 24 * 3600_000);
  return { from: start.toISOString(), to: end.toISOString() };
}

/**
 * Gantt geometry (FR-1.7): pure date → pixel maths, unit-tested.
 */
import { addDays, diffDays, parseISODate, toISODate } from "@/lib/dates";

import { projectedEnd } from "./schedule";
import type { Activity, ISODate } from "./types";

export type GanttZoom = "week" | "month" | "quarter";

/** Pixels per day for each zoom level. */
export const PX_PER_DAY: Record<GanttZoom, number> = { week: 28, month: 8, quarter: 3 };

export interface GanttRange {
  start: ISODate;
  end: ISODate;
  days: number;
}

/** Date window covering every bar (baseline, plan, actual, projection) plus padding. */
export function ganttRange(activities: Activity[], today: ISODate, padDays = 7): GanttRange {
  let min = today;
  let max = today;
  for (const a of activities) {
    const dates = [a.baselineStart, a.baselineEnd, a.plannedStart, a.plannedEnd, projectedEnd(a, today)];
    if (a.actualStart) dates.push(a.actualStart);
    if (a.actualEnd) dates.push(a.actualEnd);
    for (const d of dates) {
      if (d < min) min = d;
      if (d > max) max = d;
    }
  }
  // Start on the first of the month so the axis reads cleanly.
  const s = parseISODate(addDays(min, -padDays));
  const start = toISODate(new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1)));
  const end = addDays(max, padDays);
  return { start, end, days: diffDays(start, end) + 1 };
}

/** Left offset (px) of the start of a day. */
export function xOf(range: GanttRange, date: ISODate, ppd: number): number {
  return diffDays(range.start, date) * ppd;
}

/** Width (px) of an inclusive date span (at least one pixel so it stays visible). */
export function widthOf(start: ISODate, end: ISODate, ppd: number): number {
  return Math.max(1, (diffDays(start, end) + 1) * ppd);
}

export interface Tick {
  date: ISODate;
  x: number;
  label: string;
  major: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Axis ticks: months always; ISO-week Mondays when zoomed to weeks. */
export function ganttTicks(range: GanttRange, zoom: GanttZoom): Tick[] {
  const ppd = PX_PER_DAY[zoom];
  const ticks: Tick[] = [];
  for (let i = 0; i < range.days; i++) {
    const date = addDays(range.start, i);
    const d = parseISODate(date);
    const isMonthStart = d.getUTCDate() === 1;
    const isQuarterStart = isMonthStart && d.getUTCMonth() % 3 === 0;
    const isMonday = d.getUTCDay() === 1;
    if (zoom === "quarter" ? isMonthStart : isMonthStart || (zoom === "week" && isMonday)) {
      ticks.push({
        date,
        x: i * ppd,
        major: zoom === "quarter" ? isQuarterStart : isMonthStart,
        label: isMonthStart
          ? `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`
          : String(d.getUTCDate()),
      });
    }
  }
  return ticks;
}

export interface Bars {
  baseline: { x: number; w: number } | null;
  planned: { x: number; w: number };
  /** Actual (or actual-to-projected for in-progress work). */
  actual: { x: number; w: number; projected: boolean } | null;
  progressW: number;
}

/** Bar geometry for one activity. Baseline is only drawn when it differs from the plan. */
export function activityBars(a: Activity, range: GanttRange, ppd: number, today: ISODate): Bars {
  const planned = { x: xOf(range, a.plannedStart, ppd), w: widthOf(a.plannedStart, a.plannedEnd, ppd) };
  const baseline =
    a.baselineStart !== a.plannedStart || a.baselineEnd !== a.plannedEnd
      ? { x: xOf(range, a.baselineStart, ppd), w: widthOf(a.baselineStart, a.baselineEnd, ppd) }
      : null;
  let actual: Bars["actual"] = null;
  if (a.actualStart) {
    const end = a.actualEnd ?? projectedEnd(a, today);
    actual = { x: xOf(range, a.actualStart, ppd), w: widthOf(a.actualStart, end, ppd), projected: !a.actualEnd };
  }
  const base = actual ?? planned;
  return { baseline, planned, actual, progressW: Math.round((base.w * a.progress) / 100) };
}

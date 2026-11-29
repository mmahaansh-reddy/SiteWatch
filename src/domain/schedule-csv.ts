/**
 * Programme CSV: Excel-compatible export (FR-6.5) and import with validation (§2.4).
 * Pure functions — no I/O — so the rules are unit-tested.
 */
import { formatDate, isValidISODate } from "@/lib/dates";

import { baselineSlipDays, displayStatus, DISPLAY_STATUS_LABELS, normalizeProgress, slipDays, validateActivity } from "./schedule";
import { STATUS_LABELS, TRADE_LABELS, TRADES, type Activity, type Phase, type Trade, type Vendor } from "./types";

/* ───────────────────────────── CSV text ───────────────────────────── */

function cell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  // BOM so Excel opens UTF-8 (₹, Telugu names) correctly; CRLF per RFC 4180.
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** RFC 4180 parser: quoted fields, escaped quotes, embedded newlines, CRLF/LF, BOM, ; or , or tab. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delim = [",", ";", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/* ───────────────────────────── dates & values ───────────────────────────── */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Accepts 2026-06-21, 21-06-2026, 21/06/2026, 21.06.26, 21-Jun-26, 21 Jun 2026. Day-first (India). */
export function parseFlexibleDate(raw: string): string | null | "invalid" {
  const s = raw.trim();
  if (!s || s === "—" || s === "-") return null;
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*[-/. ,]+(\d{2}|\d{4})$/))) {
    d = Number(match[1]);
    m = MONTHS.indexOf(match[2]!.toLowerCase()) + 1;
    y = Number(match[3]);
    if (m === 0) return "invalid";
  } else return "invalid";
  if (y < 100) y += 2000;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidISODate(iso) ? iso : "invalid";
}

export function parseTrade(raw: string): Trade | null {
  const s = raw.trim().toLowerCase();
  if (!s) return "general";
  const byKey = TRADES.find((t) => t === s);
  if (byKey) return byKey;
  const byLabel = TRADES.find((t) => TRADE_LABELS[t].toLowerCase() === s || TRADE_LABELS[t].toLowerCase().startsWith(s));
  return byLabel ?? null;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/* ───────────────────────────── export ───────────────────────────── */

export const EXPORT_HEADER = [
  "Phase",
  "Activity",
  "Trade",
  "Vendor",
  "Site engineer",
  "Baseline start",
  "Baseline finish",
  "Planned start",
  "Planned finish",
  "Actual start",
  "Actual finish",
  "Progress %",
  "Status",
  "Slip vs plan (days)",
  "Slip vs baseline (days)",
  "Predecessor",
];

export function exportRows(
  activities: Activity[],
  ctx: { phases: Phase[]; vendors: Vendor[]; engineers: Map<string, string>; today: string },
): unknown[][] {
  const phaseOrder = new Map(ctx.phases.map((p) => [p.id, p.order]));
  const byId = new Map(activities.map((a) => [a.id, a]));
  const sorted = [...activities].sort(
    (a, b) => (phaseOrder.get(a.phaseId) ?? 0) - (phaseOrder.get(b.phaseId) ?? 0) || a.order - b.order,
  );
  return [
    EXPORT_HEADER,
    ...sorted.map((a) => [
      ctx.phases.find((p) => p.id === a.phaseId)?.name ?? "",
      a.name,
      TRADE_LABELS[a.trade],
      ctx.vendors.find((v) => v.id === a.vendorId)?.name ?? "",
      (a.engineerId && ctx.engineers.get(a.engineerId)) || "",
      formatDate(a.baselineStart),
      formatDate(a.baselineEnd),
      formatDate(a.plannedStart),
      formatDate(a.plannedEnd),
      a.actualStart ? formatDate(a.actualStart) : "",
      a.actualEnd ? formatDate(a.actualEnd) : "",
      a.progress,
      a.status === "on_hold" ? STATUS_LABELS.on_hold : DISPLAY_STATUS_LABELS[displayStatus(a, ctx.today)],
      slipDays(a, ctx.today),
      baselineSlipDays(a, ctx.today),
      (a.predecessorId && byId.get(a.predecessorId)?.name) || "",
    ]),
  ];
}

/** Blank import template with one example row. */
export function templateRows(): string[][] {
  return [
    IMPORT_COLUMNS.map((c) => c.label),
    ["Ground floor", "Columns casting", "RCC", "2026-07-01", "2026-07-10", "", "", "0", "Sri Sai Constructions", "Footing casting"],
  ];
}

/* ───────────────────────────── import ───────────────────────────── */

type ImportKey =
  | "phase"
  | "name"
  | "trade"
  | "plannedStart"
  | "plannedEnd"
  | "actualStart"
  | "actualEnd"
  | "progress"
  | "vendor"
  | "predecessor";

export const IMPORT_COLUMNS: { key: ImportKey; label: string; aliases: string[]; required?: boolean }[] = [
  { key: "phase", label: "Phase", aliases: ["phase", "floor", "stage", "phase name"], required: true },
  { key: "name", label: "Activity", aliases: ["activity", "activity name", "name", "task", "description", "item"], required: true },
  { key: "trade", label: "Trade", aliases: ["trade", "category", "type"] },
  { key: "plannedStart", label: "Planned start", aliases: ["planned start", "start", "start date", "plan start", "baseline start"], required: true },
  { key: "plannedEnd", label: "Planned finish", aliases: ["planned finish", "planned end", "finish", "end", "end date", "finish date", "plan finish", "baseline finish"], required: true },
  { key: "actualStart", label: "Actual start", aliases: ["actual start"] },
  { key: "actualEnd", label: "Actual finish", aliases: ["actual finish", "actual end"] },
  { key: "progress", label: "Progress %", aliases: ["progress %", "progress", "% complete", "percent complete", "complete %"] },
  { key: "vendor", label: "Vendor", aliases: ["vendor", "contractor", "subcontractor", "agency"] },
  { key: "predecessor", label: "Predecessor", aliases: ["predecessor", "depends on", "after"] },
];

export interface ImportRow {
  line: number;
  phaseName: string;
  name: string;
  trade: Trade;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  progress: number;
  status: Activity["status"];
  vendorId: string | null;
  vendorName: string;
  predecessorName: string;
  errors: string[];
  warnings: string[];
  /** Same phase + name already exists in the project. */
  duplicate: boolean;
}

export interface ImportPlan {
  rows: ImportRow[];
  missingColumns: string[];
  /** Phase names in the file that don't exist yet (will be created). */
  newPhases: string[];
  valid: number;
}

export function planImport(
  table: string[][],
  ctx: { phases: Phase[]; vendors: Vendor[]; existing: Activity[]; today: string },
): ImportPlan {
  const [header = [], ...body] = table;
  const colIndex = new Map<ImportKey, number>();
  header.forEach((h, i) => {
    const n = norm(h);
    const col = IMPORT_COLUMNS.find((c) => c.aliases.includes(n) || norm(c.label) === n);
    if (col && !colIndex.has(col.key)) colIndex.set(col.key, i);
  });
  const missingColumns = IMPORT_COLUMNS.filter((c) => c.required && !colIndex.has(c.key)).map((c) => c.label);
  if (missingColumns.length > 0) return { rows: [], missingColumns, newPhases: [], valid: 0 };

  const get = (r: string[], k: ImportKey) => {
    const i = colIndex.get(k);
    return i === undefined ? "" : (r[i] ?? "").trim();
  };
  const phaseByName = new Map(ctx.phases.map((p) => [norm(p.name), p]));
  const vendorByName = new Map(ctx.vendors.map((v) => [norm(v.name), v]));
  const existingKeys = new Set(
    ctx.existing.map((a) => `${norm(ctx.phases.find((p) => p.id === a.phaseId)?.name ?? "")}|${norm(a.name)}`),
  );
  const knownNames = new Set([...ctx.existing.map((a) => norm(a.name))]);
  const newPhases: string[] = [];
  const seen = new Set<string>();

  const rows: ImportRow[] = body.map((r, i) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const phaseName = get(r, "phase");
    const name = get(r, "name");
    if (!phaseName) errors.push("Phase is missing.");
    else if (!phaseByName.has(norm(phaseName)) && !newPhases.some((p) => norm(p) === norm(phaseName))) newPhases.push(phaseName);

    const tradeRaw = get(r, "trade");
    let trade = parseTrade(tradeRaw);
    if (!trade) {
      warnings.push(`Unknown trade "${tradeRaw}" — set to General.`);
      trade = "general";
    }

    const date = (k: ImportKey, label: string) => {
      const v = parseFlexibleDate(get(r, k));
      if (v === "invalid") {
        errors.push(`${label} "${get(r, k)}" isn't a date (use YYYY-MM-DD or DD-MM-YYYY).`);
        return null;
      }
      return v;
    };
    const plannedStart = date("plannedStart", "Planned start") ?? "";
    const plannedEnd = date("plannedEnd", "Planned finish") ?? "";
    const actualStart = date("actualStart", "Actual start");
    const actualEnd = date("actualEnd", "Actual finish");

    const progressRaw = get(r, "progress").replace("%", "").trim();
    let progress = progressRaw === "" ? 0 : Number(progressRaw);
    if (Number.isFinite(progress) && progress > 0 && progress <= 1 && progressRaw.includes(".")) progress = Math.round(progress * 100);

    const v = validateActivity({ name, plannedStart, plannedEnd, actualStart, actualEnd, progress });
    if (v.name) errors.push("Activity name is missing.");
    if (!get(r, "plannedStart")) errors.push("Planned start is missing.");
    if (!get(r, "plannedEnd")) errors.push("Planned finish is missing.");
    const relational: Partial<Record<string, string>> = {
      plannedEnd: "Planned finish can't be before planned start.",
      actualStart: "Actual finish given without an actual start.",
      actualEnd: "Actual finish can't be before actual start.",
      progress: "Progress must be 0–100.",
    };
    for (const k of ["plannedEnd", "actualStart", "actualEnd", "progress"] as const) {
      const msg = v[k];
      if (msg && !/valid date|Invalid date/i.test(msg)) errors.push(relational[k] ?? msg);
    }
    if (actualStart && actualStart > ctx.today) errors.push("Actual start is in the future.");
    if (actualEnd && actualEnd > ctx.today) errors.push("Actual finish is in the future.");

    const vendorName = get(r, "vendor");
    const vendor = vendorName ? vendorByName.get(norm(vendorName)) : undefined;
    if (vendorName && !vendor) warnings.push(`Vendor "${vendorName}" not found — left unassigned.`);

    const key = `${norm(phaseName)}|${norm(name)}`;
    const duplicate = existingKeys.has(key);
    if (duplicate) warnings.push("Already in the programme — will be skipped.");
    else if (seen.has(key)) errors.push("Duplicate of an earlier row in this file.");
    seen.add(key);
    knownNames.add(norm(name));

    const normalized = normalizeProgress(
      {
        plannedStart,
        plannedEnd,
        actualStart,
        actualEnd,
        progress: Number.isFinite(progress) ? Math.round(progress) : 0,
        status: "not_started" as Activity["status"],
      },
      ctx.today,
    );
    return {
      line: i + 2,
      phaseName,
      name,
      trade,
      plannedStart,
      plannedEnd,
      actualStart: normalized.actualStart,
      actualEnd: normalized.actualEnd,
      progress: normalized.progress,
      status: normalized.status,
      vendorId: vendor?.id ?? null,
      vendorName,
      predecessorName: get(r, "predecessor"),
      errors,
      warnings,
      duplicate,
    };
  });

  for (const row of rows) {
    if (row.predecessorName && !knownNames.has(norm(row.predecessorName))) {
      row.warnings.push(`Predecessor "${row.predecessorName}" not found — left blank.`);
      row.predecessorName = "";
    } else if (row.predecessorName && norm(row.predecessorName) === norm(row.name)) {
      row.warnings.push("An activity can't depend on itself — predecessor left blank.");
      row.predecessorName = "";
    }
  }

  const valid = rows.filter((r) => r.errors.length === 0 && !r.duplicate).length;
  return {
    rows,
    missingColumns,
    newPhases: newPhases.filter((p) => rows.some((r) => r.errors.length === 0 && !r.duplicate && norm(r.phaseName) === norm(p))),
    valid,
  };
}

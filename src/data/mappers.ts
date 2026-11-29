/**
 * Database rows (snake_case, from Supabase) ⇄ domain objects (camelCase, used by the UI).
 */
import type { Activity, AuditEntry, Phase, Project, Remark, Vendor } from "@/domain/types";
import type { Database } from "@/lib/supabase/database.types";

type T<N extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][N]["Row"];

export function projectFromRow(r: T<"projects">): Project {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    location: r.location ?? "",
    client: r.client_name ?? "",
    contractor: r.main_contractor ?? "",
    baselineStart: r.baseline_start,
    baselineEnd: r.baseline_end,
    settings: {
      criticalDelayDays: r.critical_delay_days,
      budgetAlertPct: Number(r.budget_alert_pct),
    },
  };
}

export function phaseFromRow(r: T<"phases">): Phase {
  return { id: r.id, projectId: r.project_id, name: r.name, kind: r.kind, order: r.sort_order };
}

export function activityFromRow(r: T<"activities">): Activity {
  return {
    id: r.id,
    projectId: r.project_id,
    phaseId: r.phase_id,
    name: r.name,
    trade: r.trade,
    baselineStart: r.baseline_start,
    baselineEnd: r.baseline_end,
    plannedStart: r.planned_start,
    plannedEnd: r.planned_end,
    actualStart: r.actual_start,
    actualEnd: r.actual_end,
    progress: Number(r.progress),
    status: r.status,
    predecessorId: r.predecessor_id,
    vendorId: r.vendor_id,
    engineerId: r.engineer_id,
    order: r.sort_order,
  };
}

/** Activity fields as DB columns, for inserts/updates. Only defined keys are included. */
export function activityToRow(a: Partial<Activity>) {
  const row: Partial<Database["public"]["Tables"]["activities"]["Insert"]> = {};
  if (a.phaseId !== undefined) row.phase_id = a.phaseId;
  if (a.name !== undefined) row.name = a.name.trim();
  if (a.trade !== undefined) row.trade = a.trade;
  if (a.plannedStart !== undefined) row.planned_start = a.plannedStart;
  if (a.plannedEnd !== undefined) row.planned_end = a.plannedEnd;
  if (a.actualStart !== undefined) row.actual_start = a.actualStart;
  if (a.actualEnd !== undefined) row.actual_end = a.actualEnd;
  if (a.progress !== undefined) row.progress = a.progress;
  if (a.status !== undefined) row.status = a.status;
  if (a.predecessorId !== undefined) row.predecessor_id = a.predecessorId;
  if (a.vendorId !== undefined) row.vendor_id = a.vendorId;
  if (a.engineerId !== undefined) row.engineer_id = a.engineerId;
  if (a.order !== undefined) row.sort_order = a.order;
  return row;
}

export function vendorFromRow(r: T<"vendors">, contractValuePaise: number): Vendor {
  return {
    id: r.id,
    name: r.name,
    trade: r.trade,
    contactName: r.contact_name ?? "",
    phone: r.phone ?? "",
    email: r.email ?? "",
    contractValue: contractValuePaise,
    paymentTerms: r.payment_terms ?? "",
  };
}

export function remarkFromRow(r: T<"activity_remarks"> & { profiles: { full_name: string } | null }): Remark {
  return {
    id: r.id,
    activityId: r.activity_id,
    kind: r.kind,
    text: r.body,
    userId: r.created_by,
    userName: r.profiles?.full_name ?? "Team member",
    at: r.created_at,
  };
}

const ENTITY: Record<string, AuditEntry["entity"]> = {
  projects: "project",
  phases: "phase",
  activities: "activity",
  vendors: "vendor",
  activity_remarks: "remark",
};

export function auditFromRow(r: T<"audit_log">, names: Map<string, string>): AuditEntry {
  const data = (r.new_data ?? r.old_data ?? {}) as Record<string, unknown>;
  const label = String(data.name ?? data.title ?? data.label ?? data.body ?? data.invoice_number ?? "");
  const oldData = (r.old_data ?? {}) as Record<string, unknown>;
  const newData = (r.new_data ?? {}) as Record<string, unknown>;
  return {
    id: String(r.id),
    at: r.at,
    userId: r.actor_id ?? "",
    userName: (r.actor_id && names.get(r.actor_id)) || "System",
    action: r.action === "insert" ? "create" : r.action === "delete" ? "delete" : "update",
    entity: ENTITY[r.table_name] ?? "data",
    entityId: r.row_id,
    label: label || r.table_name.replace(/_/g, " "),
    changes: (r.changed_fields ?? [])
      .filter((f) => !["updated_at", "created_at"].includes(f))
      .map((f) => ({ field: f, from: oldData[f] ?? null, to: newData[f] ?? null })),
  };
}

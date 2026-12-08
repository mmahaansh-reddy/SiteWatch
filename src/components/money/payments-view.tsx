"use client";

import * as React from "react";
import { AlertTriangle, Banknote, CalendarClock, CheckCircle2, Download, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { ProgressBar } from "@/components/common/status-badge";
import { TabBar, useHashTab } from "@/components/common/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteMilestone, useMoney } from "@/data/money";
import { useData } from "@/data/store";
import {
  cashflow,
  MILESTONE_STATUS_LABELS,
  paidOn,
  projectedDueDate,
  scheduledShare,
  triggerProgress,
  vendorBalances,
  type Milestone,
  type MilestoneStatus,
  type WorkOrder,
} from "@/domain/budget";
import { toCsv } from "@/domain/schedule-csv";
import { usePermissions } from "@/hooks/use-permissions";
import { useMoneyData } from "@/hooks/use-module-data";
import { formatDate, formatDateTime, istDateOf, todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";

import { compactINR, downloadCsv, MilestoneStatusBadge, PaymentDialog, Tile } from "./money-common";
import { ApproveMilestoneDialog, MilestoneDialog, WorkOrderDialog } from "./payment-dialogs";

const TABS = ["schedule", "upcoming", "balances", "payments"] as const;

export function PaymentsView() {
  return (
    <DataReady>
      <PaymentsInner />
    </DataReady>
  );
}

function PaymentsInner() {
  const status = useMoneyData();
  const error = useMoney((s) => s.error);
  const milestones = useMoney((s) => s.milestones);
  const workOrders = useMoney((s) => s.workOrders);
  const invoices = useMoney((s) => s.invoices);
  const payments = useMoney((s) => s.payments);
  const activities = useData((s) => s.activities);
  const { can } = usePermissions();
  const [tab, setTab] = useHashTab(TABS, "schedule");
  const [woDialog, setWoDialog] = React.useState<{ wo: WorkOrder | null } | null>(null);
  const today = todayISO();

  const due = milestones.filter((m) => m.status === "due");
  const approvedUnpaid = milestones.filter((m) => m.status === "approved");
  const flow = cashflow({ milestones, workOrders, invoices, payments, activities }, today, 3);
  const next90 = flow.reduce((s, m) => s + m.dueNow + m.projected, 0);
  const paidTotal = payments.reduce((s, p) => s + p.amount, 0);
  const canManage = can("payments", "create");

  return (
    <>
      <PageHeader
        title="Payment schedule"
        description="Vendor contracts with milestones that fall due when the linked phase or activity is completed."
        actions={
          canManage ? (
            <Button onClick={() => setWoDialog({ wo: null })}>
              <Plus aria-hidden /> Work order
            </Button>
          ) : null
        }
      />
      {status === "error" ? <p className="text-destructive mb-4 text-sm">{error}</p> : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Due — awaiting approval" value={compactINR(due.reduce((s, m) => s + m.amount, 0))} hint={`${due.length} milestone(s)`} tone={due.length ? "warn" : undefined} />
        <Tile label="Approved — to pay" value={compactINR(approvedUnpaid.reduce((s, m) => s + m.amount, 0))} hint={`${approvedUnpaid.length} milestone(s)`} tone={approvedUnpaid.length ? "bad" : undefined} />
        <Tile label="Cash needed, next 3 months" value={compactINR(next90)} hint="Milestones (projected) + approved invoices" />
        <Tile label="Paid to date" value={compactINR(paidTotal)} hint={`${payments.length} payment(s)`} />
      </div>

      <TabBar
        tabs={[
          { id: "schedule", label: "Schedule", count: due.length, alert: due.length > 0 },
          { id: "upcoming", label: "Upcoming payments" },
          { id: "balances", label: "Vendor balances" },
          { id: "payments", label: "Payments made", count: payments.length },
        ]}
        value={tab}
        onChange={setTab}
      />

      {status === "loading" && workOrders.length === 0 ? (
        <div className="bg-muted h-64 animate-pulse rounded-xl" />
      ) : tab === "schedule" ? (
        <ScheduleTab onEditWo={(wo) => setWoDialog({ wo })} />
      ) : tab === "upcoming" ? (
        <UpcomingTab />
      ) : tab === "balances" ? (
        <BalancesTab />
      ) : (
        <PaymentsTab />
      )}

      <WorkOrderDialog open={!!woDialog} onOpenChange={(o) => !o && setWoDialog(null)} workOrder={woDialog?.wo ?? null} />
    </>
  );
}

/* ───────────────────────────── schedule (FR-14.1–14.3, 14.5) ───────────────────────────── */

function ScheduleTab({ onEditWo }: { onEditWo: (wo: WorkOrder) => void }) {
  const workOrders = useMoney((s) => s.workOrders);
  const milestones = useMoney((s) => s.milestones);
  const payments = useMoney((s) => s.payments);
  const links = useMoney((s) => s.workOrderActivities);
  const activities = useData((s) => s.activities);
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const { can } = usePermissions();
  const [vendorFilter, setVendorFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<MilestoneStatus | "">("");
  const [msDialog, setMsDialog] = React.useState<{ wo: WorkOrder; ms: Milestone | null } | null>(null);
  const [approving, setApproving] = React.useState<Milestone | null>(null);
  const [paying, setPaying] = React.useState<Milestone | null>(null);
  const [deleting, setDeleting] = React.useState<Milestone | null>(null);
  const today = todayISO();

  const canManage = can("payments", "create");
  const canApprove = can("payments", "approve");
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? "—";
  const woOf = (m: Milestone) => workOrders.find((w) => w.id === m.workOrderId);
  const triggerName = (m: Milestone) =>
    m.triggerActivityId
      ? (activities.find((a) => a.id === m.triggerActivityId)?.name ?? "Activity")
      : m.triggerPhaseId
        ? `${phases.find((p) => p.id === m.triggerPhaseId)?.name ?? "Phase"} (whole phase)`
        : "Advance (not linked to work)";

  const shownWos = workOrders.filter((w) => !vendorFilter || w.vendorId === vendorFilter);
  if (workOrders.length === 0) {
    return (
      <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">
        No work orders yet. {canManage ? "Create one per vendor contract, then add its payment milestones." : ""}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <NativeSelect value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} className="w-56" aria-label="Vendor">
          <option value="">All vendors</option>
          {vendors
            .filter((v) => workOrders.some((w) => w.vendorId === v.id))
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
        </NativeSelect>
        <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as MilestoneStatus | "")} className="w-48" aria-label="Milestone status">
          <option value="">All milestones</option>
          {(Object.keys(MILESTONE_STATUS_LABELS) as MilestoneStatus[]).map((s) => (
            <option key={s} value={s}>
              {MILESTONE_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </div>

      {shownWos.map((wo) => {
        const ms = milestones.filter((m) => m.workOrderId === wo.id && (!statusFilter || m.status === statusFilter)).sort((a, b) => a.order - b.order);
        if (statusFilter && ms.length === 0) return null;
        const share = scheduledShare(wo, milestones);
        const paid = payments.filter((p) => p.vendorId === wo.vendorId).reduce((s, p) => s + p.amount, 0);
        return (
          <Card key={wo.id} className="gap-0 py-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3">
              <div className="min-w-0">
                <div className="font-semibold">
                  <span className="text-muted-foreground tabular-nums">{wo.number}</span> {vendorName(wo.vendorId)}
                </div>
                <div className="text-muted-foreground text-xs">
                  {wo.title} · {formatINR(wo.contractValue)} · retention {wo.retentionPct}% · {(links[wo.id] ?? []).length} activities
                  {wo.status !== "active" ? ` · ${wo.status}` : ""}
                </div>
              </div>
              <Badge variant={share.pct === 100 ? "secondary" : "warning"} className="ml-auto">
                {share.pct}% scheduled
              </Badge>
              <span className="text-muted-foreground text-xs tabular-nums">Paid {compactINR(paid)}</span>
              {canManage ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setMsDialog({ wo, ms: null })}>
                    <Plus aria-hidden /> Milestone
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={`Edit ${wo.number}`} onClick={() => onEditWo(wo)}>
                    <Pencil />
                  </Button>
                </>
              ) : null}
            </div>
            {ms.length === 0 ? (
              <p className="text-muted-foreground px-4 py-4 text-sm">No milestones yet.</p>
            ) : (
              <ul className="divide-y">
                {ms.map((m) => {
                  const live = triggerProgress(m, activities);
                  const projected = projectedDueDate(m, activities, today);
                  const paidAmt = paidOn(payments, { milestoneId: m.id });
                  return (
                    <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{m.label}</span>
                          <MilestoneStatusBadge status={m.status} />
                        </div>
                        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                          <span>When: {triggerName(m)}</span>
                          <ProgressBar value={live} />
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {m.status === "not_due" ? (
                            <>
                              <CalendarClock className="mr-1 inline size-3" aria-hidden />
                              Projected due {projected ? formatDate(projected) : "—"}
                            </>
                          ) : m.dueAt ? (
                            <>Fell due {formatDate(istDateOf(m.dueAt))}{m.triggeredProgress !== null ? ` at ${m.triggeredProgress}%` : ""}</>
                          ) : (
                            "Approved ahead of trigger"
                          )}
                          {m.approvedAt ? ` · approved ${formatDate(istDateOf(m.approvedAt))} by ${m.approvedByName}` : ""}
                          {m.paidOn ? ` · paid ${formatDate(m.paidOn)}` : ""}
                        </div>
                        {m.offTriggerReason ? (
                          <div className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden /> {m.offTriggerReason}
                          </div>
                        ) : null}
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-medium">{formatINR(m.amount)}</div>
                        <div className="text-muted-foreground text-xs">{m.pctOfContract !== null ? `${m.pctOfContract}% of contract` : ""}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        {canApprove && (m.status === "due" || m.status === "not_due") ? (
                          <Button size="sm" variant={m.status === "due" ? "default" : "ghost"} onClick={() => setApproving(m)}>
                            <CheckCircle2 aria-hidden /> {m.status === "due" ? "Approve" : "Approve early"}
                          </Button>
                        ) : null}
                        {canManage && m.status === "approved" && paidAmt === 0 ? (
                          <Button size="sm" onClick={() => setPaying(m)}>
                            <Banknote aria-hidden /> Pay
                          </Button>
                        ) : null}
                        {canManage && (m.status === "not_due" || m.status === "due") ? (
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" aria-label={`Options for ${m.label}`}>
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => setMsDialog({ wo, ms: m })}>
                                <Pencil /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(m)}>
                                <Trash2 /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}

      <MilestoneDialog open={!!msDialog} onOpenChange={(o) => !o && setMsDialog(null)} workOrder={msDialog?.wo ?? null} milestone={msDialog?.ms ?? null} />
      <ApproveMilestoneDialog milestone={approving} vendorName={approving ? vendorName(woOf(approving)?.vendorId ?? "") : ""} onClose={() => setApproving(null)} />
      <PaymentDialog
        target={
          paying
            ? {
                title: paying.label,
                vendorName: vendorName(woOf(paying)?.vendorId ?? ""),
                outstanding: paying.amount,
                draft: { vendorId: woOf(paying)?.vendorId ?? "", invoiceId: null, milestoneId: paying.id },
                milestone: paying,
              }
            : null
        }
        onClose={() => setPaying(null)}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete milestone?"
        description={`"${deleting?.label ?? ""}" will be removed from the schedule. This is recorded in the change log.`}
        onConfirm={() => (deleting ? deleteMilestone(deleting.id) : { ok: true as const })}
      />
    </div>
  );
}

/* ───────────────────────────── upcoming (FR-14.4) ───────────────────────────── */

function UpcomingTab() {
  const milestones = useMoney((s) => s.milestones);
  const workOrders = useMoney((s) => s.workOrders);
  const invoices = useMoney((s) => s.invoices);
  const payments = useMoney((s) => s.payments);
  const activities = useData((s) => s.activities);
  const vendors = useData((s) => s.vendors);
  const [months, setMonths] = React.useState(6);
  const today = todayISO();
  const flow = cashflow({ milestones, workOrders, invoices, payments, activities }, today, months);
  const peak = Math.max(1, ...flow.map((m) => m.dueNow + m.projected));
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? "—";

  function exportFlow() {
    const rows: unknown[][] = [["Month", "Item", "Vendor", "Date (projected / due)", "Status", "Amount (₹)"]];
    for (const m of flow) for (const i of m.items) rows.push([m.label, i.label, vendorName(i.vendorId), formatDate(i.date), i.kind === "invoice" ? "Invoice approved" : MILESTONE_STATUS_LABELS[i.status as MilestoneStatus], i.amount / 100]);
    downloadCsv(`cash-flow-${today}.csv`, toCsv(rows));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-muted-foreground text-sm">Projected from the current schedule — milestones move when their activities slip.</p>
        <NativeSelect value={String(months)} onChange={(e) => setMonths(Number(e.target.value))} className="ml-auto w-36" aria-label="Months">
          {[3, 6, 12].map((n) => (
            <option key={n} value={n}>
              Next {n} months
            </option>
          ))}
        </NativeSelect>
        <Button variant="outline" onClick={exportFlow}>
          <Download aria-hidden /> Export
        </Button>
      </div>
      <Card className="gap-2 py-4">
        <CardContent>
          <div className="flex h-44 items-stretch gap-2">
            {flow.map((m) => {
              const total = m.dueNow + m.projected;
              return (
                <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-muted-foreground text-[11px] tabular-nums">{total ? compactINR(total) : ""}</span>
                  <div className="flex w-full max-w-16 flex-col justify-end" style={{ height: `${(total / peak) * 75}%`, minHeight: total ? 4 : 1 }}>
                    <div className="bg-primary/40 w-full rounded-t-sm" style={{ height: `${total ? (m.projected / total) * 100 : 0}%` }} title={`Projected ${formatINR(m.projected)}`} />
                    <div className="bg-primary w-full" style={{ height: `${total ? (m.dueNow / total) * 100 : 0}%` }} title={`Due now ${formatINR(m.dueNow)}`} />
                  </div>
                  <span className="text-xs">{m.label}</span>
                </div>
              );
            })}
          </div>
          <div className="text-muted-foreground mt-2 flex gap-4 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="bg-primary inline-block size-2.5 rounded-sm" /> Due / approved now
            </span>
            <span className="flex items-center gap-1.5">
              <span className="bg-primary/40 inline-block size-2.5 rounded-sm" /> Projected from schedule
            </span>
          </div>
        </CardContent>
      </Card>
      {flow.map((m) =>
        m.items.length ? (
          <Card key={m.month} className="gap-0 py-0">
            <div className="flex items-center justify-between border-b px-4 py-2.5">
              <span className="font-medium">{m.label}</span>
              <span className="tabular-nums">{formatINR(m.dueNow + m.projected)}</span>
            </div>
            <ul className="divide-y text-sm">
              {m.items.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                  <span className="min-w-0">
                    {i.label}
                    <span className="text-muted-foreground"> · {vendorName(i.vendorId)}</span>
                  </span>
                  <span className="flex items-center gap-3 text-xs tabular-nums">
                    {i.kind === "invoice" ? <Badge variant="success">Invoice approved</Badge> : <MilestoneStatusBadge status={i.status as MilestoneStatus} />}
                    <span className="text-muted-foreground">{i.status === "not_due" ? `~${formatDate(i.date)}` : formatDate(i.date)}</span>
                    <span className="text-foreground w-24 text-right text-sm">{formatINR(i.amount)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null,
      )}
    </div>
  );
}

/* ───────────────────────────── vendor balances (FR-4.3) ───────────────────────────── */

function BalancesTab() {
  const workOrders = useMoney((s) => s.workOrders);
  const invoices = useMoney((s) => s.invoices);
  const milestones = useMoney((s) => s.milestones);
  const payments = useMoney((s) => s.payments);
  const vendors = useData((s) => s.vendors);
  const rows = vendorBalances(vendors, workOrders, invoices, milestones, payments).sort((a, b) => b.outstanding - a.outstanding || b.contract - a.contract);
  const name = (id: string) => vendors.find((v) => v.id === id)?.name ?? "—";
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((s, r) => s + (r[k] as number), 0);

  function exportBalances() {
    downloadCsv(
      `vendor-balances-${todayISO()}.csv`,
      toCsv([
        ["Vendor", "Contract (₹)", "Invoiced (₹)", "Awaiting approval (₹)", "Approved invoices (₹)", "Approved milestones (₹)", "Paid (₹)", "Outstanding (₹)"],
        ...rows.map((r) => [name(r.vendorId), r.contract / 100, r.invoiced / 100, r.pending / 100, r.approved / 100, r.milestonesApproved / 100, r.paid / 100, r.outstanding / 100]),
      ]),
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex">
        <p className="text-muted-foreground text-sm">Invoices incl. tax. Outstanding = approved invoices + approved milestones − paid.</p>
        <Button variant="outline" className="ml-auto" onClick={exportBalances} disabled={!rows.length}>
          <Download aria-hidden /> Export
        </Button>
      </div>
      <Card className="gap-0 overflow-x-auto py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Vendor</TableHead>
              <TableHead className="text-right">Contract</TableHead>
              <TableHead className="text-right">Invoiced</TableHead>
              <TableHead className="text-right">Approved</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="pr-4 text-right">Outstanding</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.vendorId}>
                <TableCell className="pl-4 font-medium">
                  {name(r.vendorId)}
                  {r.pending ? <div className="text-xs font-normal text-amber-700 dark:text-amber-400">{formatINR(r.pending)} awaiting approval</div> : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{compactINR(r.contract)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(r.invoiced)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatINR(r.approved + r.milestonesApproved)}
                  {r.milestonesApproved ? <div className="text-muted-foreground text-xs">incl. milestones {formatINR(r.milestonesApproved)}</div> : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(r.paid)}</TableCell>
                <TableCell className={`pr-4 text-right font-medium tabular-nums ${r.outstanding ? "text-destructive" : ""}`}>{formatINR(r.outstanding)}</TableCell>
              </TableRow>
            ))}
            <TableRow className="bg-muted/40 font-medium">
              <TableCell className="pl-4">Total</TableCell>
              <TableCell className="text-right tabular-nums">{compactINR(sum("contract"))}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(sum("invoiced"))}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(sum("approved") + sum("milestonesApproved"))}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(sum("paid"))}</TableCell>
              <TableCell className="pr-4 text-right tabular-nums">{formatINR(sum("outstanding"))}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

/* ───────────────────────────── payments log ───────────────────────────── */

function PaymentsTab() {
  const payments = useMoney((s) => s.payments);
  const invoices = useMoney((s) => s.invoices);
  const milestones = useMoney((s) => s.milestones);
  const vendors = useData((s) => s.vendors);
  const name = (id: string) => vendors.find((v) => v.id === id)?.name ?? "—";
  const what = (p: (typeof payments)[number]) =>
    p.invoiceId ? `Invoice ${invoices.find((i) => i.id === p.invoiceId)?.number ?? ""}` : p.milestoneId ? (milestones.find((m) => m.id === p.milestoneId)?.label ?? "Milestone") : "—";

  if (!payments.length) return <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">No payments recorded yet.</Card>;
  return (
    <div className="space-y-3">
      <div className="flex">
        <Button
          variant="outline"
          className="ml-auto"
          onClick={() =>
            downloadCsv(
              `payments-${todayISO()}.csv`,
              toCsv([["Date", "Vendor", "For", "Amount (₹)", "Mode", "Reference", "Recorded by", "Recorded at"], ...payments.map((p) => [formatDate(p.paidOn), name(p.vendorId), what(p), p.amount / 100, p.mode, p.reference, p.recordedByName, formatDateTime(p.createdAt)])]),
            )
          }
        >
          <Download aria-hidden /> Export
        </Button>
      </div>
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div>
                <div className="font-medium">{name(p.vendorId)}</div>
                <div className="text-muted-foreground text-xs">
                  {what(p)} · {formatDate(p.paidOn)}
                  {p.mode ? ` · ${p.mode}` : ""}
                  {p.reference ? ` · ${p.reference}` : ""} · by {p.recordedByName}
                </div>
              </div>
              <span className="font-medium tabular-nums">{formatINR(p.amount)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

"use client";

import * as React from "react";
import { CheckCircle2, Download, FileDiff, Hammer, Pencil, Plus, Send, Trash2, XCircle } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { Field, FormError } from "@/components/common/field";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteChangeOrder,
  implementChangeOrder,
  setChangeOrderStatus,
  useChangeOrders,
} from "@/data/change-orders";
import { useData } from "@/data/store";
import {
  allowedActions,
  CO_KIND_LABELS,
  CO_STATUS_LABELS,
  cumulativeImpact,
  runningTotals,
  shiftedPlan,
  type ChangeOrder,
  type ChangeOrderStatus,
} from "@/domain/change-orders";
import { toCsv } from "@/domain/schedule-csv";
import { usePermissions } from "@/hooks/use-permissions";
import { useChangeOrderData } from "@/hooks/use-module-data";
import { addDays, formatDate, formatDateTime, istDateOf } from "@/lib/dates";
import { formatINR } from "@/lib/money";

import { ChangeOrderDialog } from "./change-order-dialog";

export function ChangeOrdersView() {
  return (
    <DataReady>
      <ChangeOrdersInner />
    </DataReady>
  );
}

const STATUS_VARIANT: Record<ChangeOrderStatus, "outline" | "warning" | "success" | "destructive" | "secondary"> = {
  draft: "outline",
  submitted: "warning",
  approved: "success",
  rejected: "destructive",
  implemented: "secondary",
};

export function CoStatusBadge({ status }: { status: ChangeOrderStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{CO_STATUS_LABELS[status]}</Badge>;
}

export function signedINR(paise: number) {
  return paise === 0 ? formatINR(0) : `${paise > 0 ? "+" : "−"}${formatINR(Math.abs(paise))}`;
}
export function signedDays(d: number) {
  return d === 0 ? "0 days" : `${d > 0 ? "+" : "−"}${Math.abs(d)} day${Math.abs(d) === 1 ? "" : "s"}`;
}

function ChangeOrdersInner() {
  const status = useChangeOrderData();
  const error = useChangeOrders((s) => s.error);
  const orders = useChangeOrders((s) => s.orders);
  const { can, roles } = usePermissions();
  const [statusFilter, setStatusFilter] = React.useState<ChangeOrderStatus | "">("");
  const [editing, setEditing] = React.useState<{ order: ChangeOrder | null; mode: "manage" | "request" } | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);

  const canCreate = can("change_orders", "create");
  const canRequest = !canCreate && can("change_orders", "request");
  const totals = cumulativeImpact(orders);
  const running = runningTotals(orders);
  const shown = orders
    .filter((o) => !statusFilter || o.status === statusFilter)
    .sort((a, b) => b.number.localeCompare(a.number, undefined, { numeric: true }));

  function exportCsv() {
    const rows: unknown[][] = [["Number", "Title", "Type", "Reason", "Status", "Cost impact (₹)", "Schedule impact (days)", "Cumulative cost to date (₹)", "Cumulative days to date", "Requested by", "Raised", "Decided by", "Decided", "Implemented"]];
    for (const o of [...orders].sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))) {
      const r = running.get(o.id)!;
      rows.push([o.number, o.title, CO_KIND_LABELS[o.kind], o.reason, CO_STATUS_LABELS[o.status], o.costImpact / 100, o.scheduleImpactDays, r.cost / 100, r.days, o.requestedByName, formatDate(istDateOf(o.createdAt)), o.decidedByName ?? "", o.decidedAt ? formatDate(istDateOf(o.decidedAt)) : "", o.implementedAt ? formatDate(istDateOf(o.implementedAt)) : ""]);
    }
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "change-order-log.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <PageHeader
        title="Change orders"
        description={
          canRequest
            ? "Your change requests and their status."
            : "Scope additions and omissions with their own cost and schedule impact. Baselines are never overwritten."
        }
        actions={
          <>
            <Button variant="outline" onClick={exportCsv} disabled={orders.length === 0}>
              <Download aria-hidden /> Export log
            </Button>
            {canCreate ? (
              <Button onClick={() => setEditing({ order: null, mode: "manage" })}>
                <Plus aria-hidden /> New change order
              </Button>
            ) : canRequest ? (
              <Button onClick={() => setEditing({ order: null, mode: "request" })}>
                <Plus aria-hidden /> Request a change
              </Button>
            ) : null}
          </>
        }
      />

      {status === "error" ? <p className="text-destructive mb-4 text-sm">{error}</p> : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Approved cost impact (to date)" value={signedINR(totals.committedCost)} tone={totals.committedCost > 0 ? "bad" : undefined} />
        <Stat label="Approved schedule impact" value={signedDays(totals.committedDays)} tone={totals.committedDays > 0 ? "bad" : undefined} />
        <Stat label="Awaiting approval" value={`${totals.pendingCount}`} hint={totals.pendingCount ? `${signedINR(totals.pendingCost)} · ${signedDays(totals.pendingDays)}` : undefined} tone={totals.pendingCount ? "warn" : undefined} />
        <Stat label="Change orders" value={orders.length} hint={`${totals.committedCount} approved / implemented`} />
      </div>

      <div className="mb-3 flex items-center gap-2">
        <NativeSelect className="max-w-56" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as ChangeOrderStatus | "")} aria-label="Filter by status">
          <option value="">All statuses</option>
          {(Object.keys(CO_STATUS_LABELS) as ChangeOrderStatus[]).map((s) => (
            <option key={s} value={s}>
              {CO_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </div>

      {status === "loading" && orders.length === 0 ? (
        <div className="bg-muted h-40 animate-pulse rounded-xl" />
      ) : shown.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
            <FileDiff className="size-6" aria-hidden />
            {orders.length === 0 ? "No change orders yet." : "None with this status."}
          </CardContent>
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Change order</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Days</TableHead>
                  <TableHead className="text-right" title="Approved + implemented, up to and including this one">
                    Cumulative
                  </TableHead>
                  <TableHead className="pr-4">Raised by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((o) => {
                  const r = running.get(o.id)!;
                  return (
                    <TableRow key={o.id} className="cursor-pointer" onClick={() => setOpenId(o.id)}>
                      <TableCell className="max-w-[340px] pl-4 whitespace-normal">
                        <div className="font-medium">
                          <span className="text-muted-foreground tabular-nums">{o.number}</span> {o.title}
                        </div>
                        <div className="text-muted-foreground truncate text-xs">{o.reason}</div>
                      </TableCell>
                      <TableCell>{CO_KIND_LABELS[o.kind]}</TableCell>
                      <TableCell>
                        <CoStatusBadge status={o.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{signedINR(o.costImpact)}</TableCell>
                      <TableCell className="text-right tabular-nums">{o.scheduleImpactDays > 0 ? `+${o.scheduleImpactDays}` : o.scheduleImpactDays}</TableCell>
                      <TableCell className="text-muted-foreground text-right text-xs tabular-nums">
                        {signedINR(r.cost)}
                        <br />
                        {signedDays(r.days)}
                      </TableCell>
                      <TableCell className="pr-4 text-sm">
                        {o.requestedByName}
                        <div className="text-muted-foreground text-xs">{formatDate(istDateOf(o.createdAt))}</div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-y md:hidden">
            {shown.map((o) => (
              <li key={o.id}>
                <button className="w-full space-y-1 px-4 py-3 text-left" onClick={() => setOpenId(o.id)}>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs tabular-nums">{o.number}</span>
                    <CoStatusBadge status={o.status} />
                  </div>
                  <div className="font-medium">{o.title}</div>
                  <div className="text-muted-foreground text-xs tabular-nums">
                    {signedINR(o.costImpact)} · {signedDays(o.scheduleImpactDays)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ChangeOrderSheet
        order={orders.find((o) => o.id === openId) ?? null}
        roles={roles}
        onOpenChange={(o) => !o && setOpenId(null)}
        onEdit={(order) => setEditing({ order, mode: "manage" })}
      />
      <ChangeOrderDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        order={editing?.order ?? null}
        mode={editing?.mode ?? "manage"}
      />
    </>
  );
}

function ChangeOrderSheet({
  order: o,
  roles,
  onOpenChange,
  onEdit,
}: {
  order: ChangeOrder | null;
  roles: Parameters<typeof allowedActions>[1];
  onOpenChange: (open: boolean) => void;
  onEdit: (o: ChangeOrder) => void;
}) {
  const activities = useData((s) => s.activities);
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const boqItems = useChangeOrders((s) => s.boqItems);
  const [decision, setDecision] = React.useState<"approved" | "rejected" | null>(null);
  const [confirm, setConfirm] = React.useState<"implement" | "delete" | "submit" | null>(null);

  const actions = o ? allowedActions(o, roles) : [];
  const act = (id: string | null) => activities.find((a) => a.id === id);

  return (
    <Sheet open={!!o} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        {o ? (
          <>
            <SheetHeader className="border-b pr-10">
              <div className="text-muted-foreground flex items-center gap-2 text-xs">
                <span className="tabular-nums">{o.number}</span>· {CO_KIND_LABELS[o.kind]} of scope
              </div>
              <SheetTitle className="text-lg leading-snug">{o.title}</SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap items-center gap-2">
                  <CoStatusBadge status={o.status} />
                  <span className="tabular-nums">{signedINR(o.costImpact)}</span>·<span className="tabular-nums">{signedDays(o.scheduleImpactDays)}</span>
                </div>
              </SheetDescription>
              {actions.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  {actions.includes("edit") ? (
                    <Button size="sm" variant="outline" onClick={() => onEdit(o)}>
                      <Pencil aria-hidden /> Edit
                    </Button>
                  ) : null}
                  {actions.includes("submit") ? (
                    <Button size="sm" onClick={() => setConfirm("submit")}>
                      <Send aria-hidden /> Submit for approval
                    </Button>
                  ) : null}
                  {actions.includes("approve") ? (
                    <Button size="sm" onClick={() => setDecision("approved")}>
                      <CheckCircle2 aria-hidden /> Approve
                    </Button>
                  ) : null}
                  {actions.includes("reject") ? (
                    <Button size="sm" variant="outline" onClick={() => setDecision("rejected")}>
                      <XCircle aria-hidden /> Reject
                    </Button>
                  ) : null}
                  {actions.includes("implement") ? (
                    <Button size="sm" onClick={() => setConfirm("implement")}>
                      <Hammer aria-hidden /> Implement
                    </Button>
                  ) : null}
                  {actions.includes("delete") ? (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm("delete")}>
                      <Trash2 aria-hidden /> Delete draft
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </SheetHeader>

            <div className="space-y-5 p-4 text-sm">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Reason" value={o.reason} wide />
                {o.description ? <Fact label="Details" value={<span className="whitespace-pre-wrap">{o.description}</span>} wide /> : null}
                <Fact label="Phase" value={phases.find((p) => p.id === o.phaseId)?.name ?? "—"} />
                <Fact label="Linked activity" value={act(o.activityId)?.name ?? "—"} />
                <Fact label="Vendor" value={vendors.find((v) => v.id === o.vendorId)?.name ?? "—"} />
                <Fact label="Raised by" value={`${o.requestedByName} · ${formatDate(istDateOf(o.createdAt))}`} />
              </dl>

              <section className="space-y-2">
                <h3 className="font-medium">Schedule changes</h3>
                {o.scheduleLines.length === 0 ? (
                  <p className="text-muted-foreground">No activity dates change.</p>
                ) : (
                  <ul className="divide-y rounded-md border">
                    {o.scheduleLines.map((l) => {
                      const a = act(l.activityId);
                      const implemented = o.status === "implemented";
                      const after = a ? shiftedPlan(a, l, addDays) : null;
                      return (
                        <li key={l.activityId} className="space-y-0.5 px-3 py-2">
                          <div className="font-medium">{a?.name ?? "Deleted activity"}</div>
                          {a ? (
                            <div className="text-muted-foreground text-xs tabular-nums">
                              Baseline {formatDate(a.baselineStart)}–{formatDate(a.baselineEnd)} ·{" "}
                              {implemented
                                ? `Plan now ${formatDate(a.plannedStart)}–${formatDate(a.plannedEnd)}`
                                : `Plan ${formatDate(a.plannedStart)}–${formatDate(a.plannedEnd)} → ${formatDate(after!.start)}–${formatDate(after!.end)}`}
                            </div>
                          ) : null}
                          <div className="text-xs">
                            Start {signedDays(l.startShiftDays)} · Finish {signedDays(l.endShiftDays)}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="font-medium">BOQ changes</h3>
                {o.boqLines.length === 0 ? (
                  <p className="text-muted-foreground">No BOQ lines — cost entered directly.</p>
                ) : (
                  <ul className="divide-y rounded-md border">
                    {o.boqLines.map((l, i) => {
                      const item = boqItems.find((b) => b.id === l.boqItemId);
                      return (
                        <li key={l.id ?? i} className="flex items-start justify-between gap-3 px-3 py-2">
                          <div>
                            <div className="font-medium">{item ? `${item.code} · ${item.description}` : l.description}</div>
                            <div className="text-muted-foreground text-xs">
                              {item ? `Qty ${l.qtyDelta > 0 ? "+" : ""}${l.qtyDelta} ${item.unit}` : `New item · qty ${l.qtyDelta}`} @ {formatINR(l.rate)}
                            </div>
                          </div>
                          <span className="tabular-nums">{signedINR(Math.round(l.qtyDelta * l.rate))}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="font-medium">Timeline</h3>
                <ol className="text-muted-foreground space-y-1 text-xs">
                  <li>Raised {formatDateTime(o.createdAt)} by {o.requestedByName}</li>
                  {o.submittedAt ? <li>Submitted {formatDateTime(o.submittedAt)}</li> : null}
                  {o.decidedAt ? (
                    <li>
                      {o.status === "rejected" ? "Rejected" : "Approved"} {formatDateTime(o.decidedAt)} by {o.decidedByName}
                      {o.decisionNote ? <span className="text-foreground block">“{o.decisionNote}”</span> : null}
                    </li>
                  ) : null}
                  {o.implementedAt ? <li>Implemented {formatDateTime(o.implementedAt)} — plan and BOQ updated, baseline kept</li> : null}
                </ol>
              </section>
            </div>

            <DecisionDialog order={o} decision={decision} onClose={() => setDecision(null)} />
            <ConfirmDialog
              open={confirm === "implement"}
              onOpenChange={(v) => !v && setConfirm(null)}
              title={`Implement ${o.number}?`}
              description={`This shifts ${o.scheduleLines.length} activit${o.scheduleLines.length === 1 ? "y" : "ies"} in the current plan and applies ${o.boqLines.length} BOQ change(s). Baseline dates and baseline BOQ stay as they are. This can't be undone.`}
              confirmLabel="Implement"
              onConfirm={() => implementChangeOrder(o.id)}
            />
            <ConfirmDialog
              open={confirm === "submit"}
              onOpenChange={(v) => !v && setConfirm(null)}
              title={`Submit ${o.number} for approval?`}
              description="The Founder's Office / PM will review it. It can still be edited until it's decided."
              confirmLabel="Submit"
              onConfirm={() => setChangeOrderStatus(o.id, "submitted")}
            />
            <ConfirmDialog
              open={confirm === "delete"}
              onOpenChange={(v) => !v && setConfirm(null)}
              title={`Delete draft ${o.number}?`}
              description="The draft and its lines are removed. This is recorded in the change log."
              onConfirm={async () => {
                const r = await deleteChangeOrder(o.id);
                if (r.ok) onOpenChange(false);
                return r;
              }}
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function DecisionDialog({ order, decision, onClose }: { order: ChangeOrder; decision: "approved" | "rejected" | null; onClose: () => void }) {
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setNote("");
    setError(null);
  }, [decision]);
  const reject = decision === "rejected";
  return (
    <Dialog open={!!decision} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {reject ? "Reject" : "Approve"} {order.number}?
          </DialogTitle>
          <DialogDescription>
            {reject
              ? "The requester sees your reason. A rejected change order is final; raise a new one if needed."
              : `Commits ${signedINR(order.costImpact)} and ${signedDays(order.scheduleImpactDays)} to the change log. Implement it afterwards to update the plan and BOQ.`}
          </DialogDescription>
        </DialogHeader>
        <Field label={reject ? "Reason (required)" : "Note (optional)"} htmlFor="co-note">
          <Textarea id="co-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={reject ? "destructive" : "default"}
            disabled={busy || (reject && !note.trim())}
            onClick={async () => {
              setBusy(true);
              const r = await setChangeOrderStatus(order.id, decision!, note);
              setBusy(false);
              if (r.ok) onClose();
              else setError(r.error);
            }}
          >
            {busy ? "Saving…" : reject ? "Reject" : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Fact({ label, value, wide }: { label: string; value: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "bad" | "warn" }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent>
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className={`text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : ""}`}>{value}</p>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

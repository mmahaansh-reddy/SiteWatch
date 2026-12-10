"use client";

import Link from "next/link";
import * as React from "react";

import { Field, FormError } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { approveMilestone, nextWorkOrderNumber, saveMilestone, saveWorkOrder, useMoney } from "@/data/money";
import { useData } from "@/data/store";
import { useMoneyData } from "@/hooks/use-module-data";
import { scheduledShare, triggerProgress, type Milestone, type WorkOrder } from "@/domain/budget";
import { formatINR } from "@/lib/money";

/** FR-4.2: vendor contract — value, retention, dates and the activities it covers. */
export function WorkOrderDialog({ open, onOpenChange, workOrder }: { open: boolean; onOpenChange: (o: boolean) => void; workOrder: WorkOrder | null }) {
  const vendors = useData((s) => s.vendors);
  const activities = useData((s) => s.activities);
  const phases = useData((s) => s.phases);
  const links = useMoney((s) => s.workOrderActivities);
  const blank = { vendorId: "", number: "", title: "", scope: "", value: "", retention: "5", start: "", end: "", status: "active" as WorkOrder["status"], activityIds: [] as string[] };
  const [f, setF] = React.useState(blank);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (workOrder) {
      setF({
        vendorId: workOrder.vendorId,
        number: workOrder.number,
        title: workOrder.title,
        scope: workOrder.scope,
        value: String(workOrder.contractValue / 100),
        retention: String(workOrder.retentionPct),
        start: workOrder.startDate ?? "",
        end: workOrder.endDate ?? "",
        status: workOrder.status,
        activityIds: links[workOrder.id] ?? [],
      });
    } else {
      setF(blank);
      void nextWorkOrderNumber().then((n) => setF((s) => ({ ...s, number: n })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workOrder]);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const vendor = vendors.find((v) => v.id === f.vendorId);
  const suggested = activities.filter((a) => a.vendorId === f.vendorId);

  async function save() {
    setBusy(true);
    const r = await saveWorkOrder(workOrder?.id ?? null, {
      vendorId: f.vendorId,
      number: f.number,
      title: f.title || (vendor ? `${vendor.name} — contract` : ""),
      scope: f.scope,
      contractValue: Math.round(Number(f.value || 0) * 100),
      retentionPct: Number(f.retention || 0),
      startDate: f.start || null,
      endDate: f.end || null,
      status: f.status,
      activityIds: f.activityIds,
    });
    setBusy(false);
    if (r.ok) onOpenChange(false);
    else setError(r.error);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{workOrder ? `Work order ${workOrder.number}` : "New work order"}</DialogTitle>
          <DialogDescription>The vendor contract that payment milestones and invoices are paid against.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Field label="Vendor" htmlFor="wo-v">
              <NativeSelect id="wo-v" value={f.vendorId} disabled={!!workOrder} onChange={(e) => set("vendorId", e.target.value)}>
                <option value="">Choose…</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Number" htmlFor="wo-n">
              <Input id="wo-n" value={f.number} onChange={(e) => set("number", e.target.value)} />
            </Field>
          </div>
          <Field label="Title" htmlFor="wo-t">
            <Input id="wo-t" value={f.title} onChange={(e) => set("title", e.target.value)} placeholder={vendor ? `${vendor.name} — contract` : "e.g. RCC works, all floors"} />
          </Field>
          <Field label="Agreed scope" htmlFor="wo-s">
            <Textarea id="wo-s" rows={2} value={f.scope} onChange={(e) => set("scope", e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Contract value (₹)" htmlFor="wo-val" className="sm:col-span-2">
              <Input id="wo-val" type="number" inputMode="decimal" min={0} value={f.value} onChange={(e) => set("value", e.target.value)} />
            </Field>
            <Field label="Retention %" htmlFor="wo-ret">
              <Input id="wo-ret" type="number" min={0} max={100} value={f.retention} onChange={(e) => set("retention", e.target.value)} />
            </Field>
            <Field label="Status" htmlFor="wo-st">
              <NativeSelect id="wo-st" value={f.status} onChange={(e) => set("status", e.target.value as WorkOrder["status"])}>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="terminated">Terminated</option>
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Start" htmlFor="wo-sd">
              <Input id="wo-sd" type="date" value={f.start} onChange={(e) => set("start", e.target.value)} />
            </Field>
            <Field label="End" htmlFor="wo-ed">
              <Input id="wo-ed" type="date" value={f.end} onChange={(e) => set("end", e.target.value)} />
            </Field>
          </div>
          <fieldset className="grid gap-2 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">Activities covered ({f.activityIds.length})</legend>
            {suggested.length > 0 && f.activityIds.length === 0 ? (
              <Button type="button" size="sm" variant="outline" className="justify-self-start" onClick={() => set("activityIds", suggested.map((a) => a.id))}>
                Add all {suggested.length} activities assigned to this vendor
              </Button>
            ) : null}
            <div className="grid max-h-48 gap-1 overflow-y-auto text-sm">
              {phases.map((p) => {
                // This vendor's activities, plus any with no vendor yet (e.g. imported from a CSV), plus ones already ticked.
                const acts = activities.filter(
                  (a) => a.phaseId === p.id && ((!!f.vendorId && a.vendorId === f.vendorId) || !a.vendorId || f.activityIds.includes(a.id)),
                );
                if (!acts.length) return null;
                return (
                  <div key={p.id}>
                    <p className="text-muted-foreground text-xs font-medium">{p.name}</p>
                    {acts.map((a) => (
                      <label key={a.id} className="flex items-center gap-2 py-0.5">
                        <input
                          type="checkbox"
                          className="accent-primary size-4"
                          checked={f.activityIds.includes(a.id)}
                          onChange={(e) => set("activityIds", e.target.checked ? [...f.activityIds, a.id] : f.activityIds.filter((x) => x !== a.id))}
                        />
                        {a.name}
                        {!a.vendorId ? <span className="text-muted-foreground text-xs">· no vendor yet</span> : null}
                      </label>
                    ))}
                  </div>
                );
              })}
              {!f.vendorId ? <p className="text-muted-foreground">Choose a vendor to also see the activities already assigned to it.</p> : null}
            </div>
          </fieldset>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : workOrder ? "Save" : "Create work order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Opened from an activity's menu: loads payment data, then the milestone form preset to that activity. */
export function ActivityMilestoneDialog({ activityId, onClose }: { activityId: string; onClose: () => void }) {
  useMoneyData();
  return <MilestoneDialog open onOpenChange={(o) => !o && onClose()} workOrder={null} milestone={null} presetActivityId={activityId} />;
}

/** FR-14.1: milestone tied to completing a phase or an activity, not a calendar date. */
export function MilestoneDialog({
  open,
  onOpenChange,
  workOrder: fixedWorkOrder,
  milestone,
  presetActivityId = null,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** null + presetActivityId = opened from an activity: the person picks the work order here. */
  workOrder: WorkOrder | null;
  milestone: Milestone | null;
  presetActivityId?: string | null;
}) {
  const phases = useData((s) => s.phases);
  const activities = useData((s) => s.activities);
  const milestones = useMoney((s) => s.milestones);
  const links = useMoney((s) => s.workOrderActivities);
  const workOrders = useMoney((s) => s.workOrders);
  const [f, setF] = React.useState({ label: "", pct: "", amount: "", kind: "phase" as "phase" | "activity" | "advance", phaseId: "", activityId: "" });
  const [woId, setWoId] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const choosing = !fixedWorkOrder && !!presetActivityId;
  const workOrder = fixedWorkOrder ?? workOrders.find((w) => w.id === woId) ?? null;

  // From an activity: default to the work order that covers it, else one for its vendor, else the only one.
  React.useEffect(() => {
    if (!open || !choosing) return;
    const act = activities.find((a) => a.id === presetActivityId);
    const open_ = workOrders.filter((w) => w.status !== "terminated");
    const pick =
      open_.find((w) => (links[w.id] ?? []).includes(presetActivityId!)) ??
      open_.find((w) => !!act?.vendorId && w.vendorId === act.vendorId) ??
      (open_.length === 1 ? open_[0] : undefined);
    setWoId(pick?.id ?? "");
  }, [open, choosing, presetActivityId, workOrders, links, activities]);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setF(
      milestone
        ? {
            label: milestone.label,
            pct: milestone.pctOfContract === null ? "" : String(milestone.pctOfContract),
            amount: String(milestone.amount / 100),
            kind: milestone.triggerActivityId ? "activity" : milestone.triggerPhaseId ? "phase" : "advance",
            phaseId: milestone.triggerPhaseId ?? "",
            activityId: milestone.triggerActivityId ?? "",
          }
        : presetActivityId
          ? {
              label: `On completion of ${activities.find((a) => a.id === presetActivityId)?.name ?? "this activity"}`,
              pct: "",
              amount: "",
              kind: "activity",
              phaseId: "",
              activityId: presetActivityId,
            }
          : { label: "", pct: "", amount: "", kind: "phase", phaseId: "", activityId: "" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when (re)opened
  }, [open, milestone, presetActivityId]);

  if (!workOrder && choosing) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Link to payment schedule</DialogTitle>
            <DialogDescription>A payment milestone belongs to a vendor&apos;s work order. Choose which one pays for this activity.</DialogDescription>
          </DialogHeader>
          {workOrders.filter((w) => w.status !== "terminated").length === 0 ? (
            <p className="text-sm">
              There are no work orders yet. Create one under <Link href="/payments" className="font-medium underline">Payment Schedule → + Work order</Link>, then come back.
            </p>
          ) : (
            <Field label="Work order" htmlFor="ms-wo">
              <NativeSelect id="ms-wo" value={woId} onChange={(e) => setWoId(e.target.value)}>
                <option value="">Choose…</option>
                {workOrders
                  .filter((w) => w.status !== "terminated")
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.number} · {w.title}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  if (!workOrder) return null;
  const covered = links[workOrder.id] ?? [];
  // This work order's own activities first, then every other activity grouped by phase (any activity
  // can trigger a payment; activities imported without a vendor or work-order link must still be pickable).
  const ownActs = activities.filter((a) => covered.includes(a.id) || a.vendorId === workOrder.vendorId);
  const ownIds = new Set(ownActs.map((a) => a.id));
  const otherByPhase = [...phases]
    .sort((x, y) => x.order - y.order)
    .map((p) => ({ phase: p, acts: activities.filter((a) => a.phaseId === p.id && !ownIds.has(a.id)) }))
    .filter((g) => g.acts.length > 0);
  const others = milestones.filter((m) => m.workOrderId === workOrder.id && m.id !== milestone?.id);
  const share = scheduledShare(workOrder, others);
  const amount = Math.round(Number(f.amount || 0) * 100);
  const after = workOrder.contractValue ? Math.round((1000 * (share.total + amount)) / workOrder.contractValue) / 10 : 0;
  const live = triggerProgress({ triggerActivityId: f.kind === "activity" ? f.activityId || null : null, triggerPhaseId: f.kind === "phase" ? f.phaseId || null : null }, activities);
  const locked = milestone && (milestone.status === "approved" || milestone.status === "paid");

  function setPct(v: string) {
    setF((s) => ({ ...s, pct: v, amount: v === "" ? s.amount : String(Math.round(workOrder!.contractValue * Number(v)) / 10000) }));
  }

  async function save() {
    setBusy(true);
    const r = await saveMilestone(milestone?.id ?? null, {
      workOrderId: workOrder!.id,
      label: f.label,
      pctOfContract: f.pct === "" ? null : Number(f.pct),
      amount,
      triggerPhaseId: f.kind === "phase" ? f.phaseId || null : null,
      triggerActivityId: f.kind === "activity" ? f.activityId || null : null,
    });
    setBusy(false);
    if (r.ok) onOpenChange(false);
    else setError(r.error);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{milestone ? "Edit milestone" : "Add payment milestone"}</DialogTitle>
          <DialogDescription>
            {workOrder.number} · contract {formatINR(workOrder.contractValue)}. It falls due automatically when the linked work is completed
            — or straight away for an advance.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {choosing ? (
            <Field label="Work order" htmlFor="ms-wo2">
              <NativeSelect id="ms-wo2" value={woId} onChange={(e) => setWoId(e.target.value)}>
                {workOrders
                  .filter((w) => w.status !== "terminated")
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.number} · {w.title}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
          ) : null}
          <Field label="Milestone" htmlFor="ms-l">
            <Input id="ms-l" value={f.label} disabled={!!locked} onChange={(e) => setF((s) => ({ ...s, label: e.target.value }))} placeholder="e.g. 40% on basement roof slab completion" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="% of contract" htmlFor="ms-p">
              <Input id="ms-p" type="number" min={0} max={100} step="0.5" value={f.pct} disabled={!!locked} onChange={(e) => setPct(e.target.value)} />
            </Field>
            <Field label="Amount (₹)" htmlFor="ms-a" hint={`Scheduled after this: ${after}% of contract`}>
              <Input id="ms-a" type="number" min={0} value={f.amount} disabled={!!locked} onChange={(e) => setF((s) => ({ ...s, amount: e.target.value, pct: "" }))} />
            </Field>
          </div>
          {after > 100 ? <p className="text-destructive text-sm">Milestones would exceed the contract value ({after}%).</p> : null}
          <Field label="Becomes due when" htmlFor="ms-k">
            <NativeSelect id="ms-k" value={f.kind} disabled={!!locked} onChange={(e) => setF((s) => ({ ...s, kind: e.target.value as "phase" | "activity" | "advance" }))}>
              <option value="phase">A whole phase is complete</option>
              <option value="activity">An activity is complete</option>
              <option value="advance">Advance — due straight away (not linked to work)</option>
            </NativeSelect>
          </Field>
          {f.kind === "advance" ? (
            <p className="text-muted-foreground text-sm">
              Due as soon as it&apos;s added, so it can be approved and paid right away (e.g. mobilisation advance on signing).
            </p>
          ) : f.kind === "phase" ? (
            <Field label="Phase" htmlFor="ms-ph">
              <NativeSelect id="ms-ph" value={f.phaseId} disabled={!!locked} onChange={(e) => setF((s) => ({ ...s, phaseId: e.target.value }))}>
                <option value="">Choose…</option>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : (
            <Field label="Activity" htmlFor="ms-ac">
              <NativeSelect id="ms-ac" value={f.activityId} disabled={!!locked} onChange={(e) => setF((s) => ({ ...s, activityId: e.target.value }))}>
                <option value="">Choose…</option>
                {ownActs.length ? (
                  <optgroup label={`In ${workOrder.number}`}>
                    {ownActs.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {otherByPhase.map((g) => (
                  <optgroup key={g.phase.id} label={g.phase.name}>
                    {g.acts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </NativeSelect>
            </Field>
          )}
          {f.kind !== "advance" && (f.phaseId || f.activityId) ? <p className="text-muted-foreground text-sm">Linked work is {live}% complete now.</p> : null}
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy || !!locked} onClick={() => void save()}>
            {busy ? "Saving…" : milestone ? "Save" : "Add milestone"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** PM approval; approving before the trigger completes records why (FR-14.5). */
export function ApproveMilestoneDialog({ milestone, vendorName, onClose }: { milestone: Milestone | null; vendorName: string; onClose: () => void }) {
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setReason("");
    setError(null);
  }, [milestone]);
  const ahead = milestone?.status === "not_due";
  return (
    <Dialog open={!!milestone} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Approve milestone{ahead ? " ahead of its trigger" : ""}?</DialogTitle>
          <DialogDescription>
            {milestone?.label} · {vendorName} · {formatINR(milestone?.amount ?? 0)}.
            {ahead ? " The linked work isn't complete yet, so the reason is kept on record for audit." : " Approve, then record the payment when it's made."}
          </DialogDescription>
        </DialogHeader>
        {ahead ? (
          <Field label="Reason (required)" htmlFor="ms-reason">
            <Textarea id="ms-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Mobilisation advance agreed in contract" />
          </Field>
        ) : null}
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || (ahead && !reason.trim())}
            onClick={async () => {
              setBusy(true);
              const r = await approveMilestone(milestone!.id, ahead ? reason : undefined);
              setBusy(false);
              if (r.ok) onClose();
              else setError(r.error);
            }}
          >
            {busy ? "Saving…" : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import * as React from "react";
import { GitBranch, Plus, Trash2 } from "lucide-react";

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
import { saveChangeOrder, useChangeOrders, type CoDraft } from "@/data/change-orders";
import * as ops from "@/data/ops";
import { useData } from "@/data/store";
import {
  boqLinesCost,
  CO_KIND_LABELS,
  shiftedPlan,
  successorChain,
  validateChangeOrder,
  type BoqLine,
  type ChangeOrder,
  type ChangeOrderKind,
  type ScheduleLine,
} from "@/domain/change-orders";
import { addDays, formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { useCurrentUser } from "@/stores/session";

interface FormState {
  title: string;
  kind: ChangeOrderKind;
  reason: string;
  description: string;
  phaseId: string;
  activityId: string;
  vendorId: string;
  /** Rupees as typed (sign follows kind). */
  cost: string;
  days: string;
  scheduleLines: ScheduleLine[];
  boqLines: (BoqLine & { rateRupees: string; qty: string })[];
}

function initial(o: ChangeOrder | null): FormState {
  return o
    ? {
        title: o.title,
        kind: o.kind,
        reason: o.reason,
        description: o.description,
        phaseId: o.phaseId ?? "",
        activityId: o.activityId ?? "",
        vendorId: o.vendorId ?? "",
        cost: String(Math.abs(o.costImpact) / 100),
        days: String(o.scheduleImpactDays),
        scheduleLines: o.scheduleLines.map((l) => ({ ...l })),
        boqLines: o.boqLines.map((l) => ({ ...l, rateRupees: String(l.rate / 100), qty: String(l.qtyDelta) })),
      }
    : {
        title: "",
        kind: "addition",
        reason: "",
        description: "",
        phaseId: "",
        activityId: "",
        vendorId: "",
        cost: "",
        days: "0",
        scheduleLines: [],
        boqLines: [],
      };
}

/**
 * FR-12.1/12.2: raise or edit a change order. Managers capture schedule shifts and BOQ lines;
 * contractors (`request`) send a submitted request with an estimate for the PM to work up.
 */
export function ChangeOrderDialog({
  open,
  onOpenChange,
  order,
  mode,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  order: ChangeOrder | null;
  mode: "manage" | "request";
}) {
  const user = useCurrentUser();
  const phases = useData((s) => s.phases);
  const activities = useData((s) => s.activities);
  const vendors = useData((s) => s.vendors);
  const boqItems = useChangeOrders((s) => s.boqItems);
  const [form, setForm] = React.useState<FormState>(() => initial(order));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"draft" | "submit" | null>(null);

  React.useEffect(() => {
    if (open) {
      const f = initial(order);
      if (!order && mode === "request" && user.vendorId) f.vendorId = user.vendorId;
      setForm(f);
      setErrors({});
      setFormError(null);
    }
  }, [open, order, mode, user.vendorId]);

  const request = mode === "request";
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const phaseActivities = activities
    .filter((a) => (!form.phaseId || a.phaseId === form.phaseId) && (!request || ops.isOwnActivity(user, a)))
    .sort((a, b) => a.plannedStart.localeCompare(b.plannedStart));
  const actName = (id: string) => activities.find((a) => a.id === id)?.name ?? "—";

  const parsedBoq: BoqLine[] = form.boqLines.map((l) => ({
    id: l.id,
    boqItemId: l.boqItemId,
    description: l.description,
    qtyDelta: Number(l.qty),
    rate: Math.round(Number(l.rateRupees) * 100),
  }));
  const linesCost = boqLinesCost(parsedBoq);
  const sign = form.kind === "omission" ? -1 : 1;
  const costPaise = form.boqLines.length > 0 ? linesCost : sign * Math.round(Math.abs(Number(form.cost || 0)) * 100);

  function draft(): CoDraft {
    return {
      title: form.title,
      kind: form.kind,
      reason: form.reason,
      description: form.description,
      phaseId: form.phaseId || null,
      activityId: form.activityId || null,
      vendorId: form.vendorId || null,
      costImpact: costPaise,
      scheduleImpactDays: Number(form.days),
      scheduleLines: request ? [] : form.scheduleLines,
      boqLines: request ? [] : parsedBoq,
    };
  }

  async function save(submit: boolean) {
    const d = draft();
    const v = validateChangeOrder(d);
    if (form.cost !== "" && !Number.isFinite(Number(form.cost))) v.costImpact = "Enter the cost in rupees.";
    setErrors(v);
    if (Object.keys(v).length) {
      setFormError(Object.values(v)[0] ?? null);
      return;
    }
    setBusy(submit ? "submit" : "draft");
    const r = await saveChangeOrder(order?.id ?? null, d, { submit, asRequest: request });
    setBusy(null);
    if (!r.ok) setFormError(r.error);
    else onOpenChange(false);
  }

  function addScheduleLine(activityId: string, withSuccessors: boolean) {
    const days = Number(form.days) || 0;
    const ids = [activityId, ...(withSuccessors ? successorChain(activities, activityId) : [])];
    setForm((f) => {
      const existing = new Set(f.scheduleLines.map((l) => l.activityId));
      const add = ids
        .filter((id) => !existing.has(id))
        .map((id, i) => ({ activityId: id, startShiftDays: i === 0 ? 0 : days, endShiftDays: days }));
      return { ...f, scheduleLines: [...f.scheduleLines, ...add] };
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{order ? `${order.number} · ${order.title}` : request ? "Request a change" : "New change order"}</DialogTitle>
          <DialogDescription>
            {request
              ? "Describe the scope change and your estimate. The Founder's Office / PM reviews it."
              : "Cost and schedule impact are kept separate from the BOQ baseline and baseline schedule until the change is implemented."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <Field label="Title" htmlFor="co-title" error={errors.title}>
              <Input id="co-title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Additional column at grid C-4" />
            </Field>
            <Field label="Type" htmlFor="co-kind">
              <NativeSelect id="co-kind" value={form.kind} onChange={(e) => set("kind", e.target.value as ChangeOrderKind)}>
                {(Object.keys(CO_KIND_LABELS) as ChangeOrderKind[]).map((k) => (
                  <option key={k} value={k}>
                    {CO_KIND_LABELS[k]} of scope
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Reason" htmlFor="co-reason" error={errors.reason}>
            <Input id="co-reason" value={form.reason} onChange={(e) => set("reason", e.target.value)} placeholder="e.g. Client request, design revision R3, site condition" />
          </Field>
          <Field label="Details" htmlFor="co-desc">
            <Textarea id="co-desc" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Phase" htmlFor="co-phase">
              <NativeSelect id="co-phase" value={form.phaseId} onChange={(e) => setForm((f) => ({ ...f, phaseId: e.target.value, activityId: "" }))}>
                <option value="">—</option>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Linked activity" htmlFor="co-act">
              <NativeSelect id="co-act" value={form.activityId} onChange={(e) => set("activityId", e.target.value)}>
                <option value="">—</option>
                {phaseActivities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Vendor" htmlFor="co-vendor">
              <NativeSelect id="co-vendor" value={form.vendorId} disabled={request} onChange={(e) => set("vendorId", e.target.value)}>
                <option value="">—</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={`Cost impact (₹) — ${form.kind === "omission" ? "saving" : "extra"}`}
              htmlFor="co-cost"
              error={errors.costImpact}
              hint={form.boqLines.length > 0 ? `Priced from BOQ lines: ${formatINR(linesCost)}` : undefined}
            >
              <Input
                id="co-cost"
                type="number"
                inputMode="decimal"
                min={0}
                value={form.boqLines.length > 0 ? String(Math.abs(linesCost) / 100) : form.cost}
                disabled={form.boqLines.length > 0}
                onChange={(e) => set("cost", e.target.value)}
                placeholder="0"
              />
            </Field>
            <Field label="Schedule impact (days, + delays / − saves)" htmlFor="co-days" error={errors.scheduleImpactDays}>
              <Input id="co-days" type="number" inputMode="numeric" value={form.days} onChange={(e) => set("days", e.target.value)} />
            </Field>
          </div>

          {!request ? (
            <>
              <fieldset className="grid gap-2 rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">Schedule changes (applied on implement; baseline is kept)</legend>
                {form.scheduleLines.length === 0 ? <p className="text-muted-foreground text-sm">No activities shifted.</p> : null}
                {form.scheduleLines.map((l, i) => {
                  const a = activities.find((x) => x.id === l.activityId);
                  const after = a ? shiftedPlan(a, l, addDays) : null;
                  return (
                    <div key={l.activityId} className="grid grid-cols-[1fr_5.5rem_5.5rem_auto] items-center gap-2 text-sm">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{actName(l.activityId)}</div>
                        {a && after ? (
                          <div className="text-muted-foreground text-xs tabular-nums">
                            {formatDate(a.plannedStart)}–{formatDate(a.plannedEnd)} → {formatDate(after.start)}–{formatDate(after.end)}
                          </div>
                        ) : null}
                      </div>
                      <Input
                        aria-label="Start shift (days)"
                        type="number"
                        value={l.startShiftDays}
                        onChange={(e) =>
                          set("scheduleLines", form.scheduleLines.map((x, n) => (n === i ? { ...x, startShiftDays: Math.trunc(Number(e.target.value) || 0) } : x)))
                        }
                      />
                      <Input
                        aria-label="Finish shift (days)"
                        type="number"
                        value={l.endShiftDays}
                        onChange={(e) =>
                          set("scheduleLines", form.scheduleLines.map((x, n) => (n === i ? { ...x, endShiftDays: Math.trunc(Number(e.target.value) || 0) } : x)))
                        }
                      />
                      <Button type="button" size="icon" variant="ghost" aria-label="Remove" onClick={() => set("scheduleLines", form.scheduleLines.filter((_, n) => n !== i))}>
                        <Trash2 />
                      </Button>
                    </div>
                  );
                })}
                {form.scheduleLines.length > 0 ? (
                  <p className="text-muted-foreground text-xs">Columns: start shift · finish shift (days).</p>
                ) : null}
                {errors.scheduleLines ? <p className="text-destructive text-xs">{errors.scheduleLines}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <NativeSelect
                    aria-label="Add activity"
                    className="max-w-xs"
                    value=""
                    onChange={(e) => e.target.value && addScheduleLine(e.target.value, false)}
                  >
                    <option value="">+ Add activity…</option>
                    {phaseActivities
                      .filter((a) => !form.scheduleLines.some((l) => l.activityId === a.id) && a.status !== "completed")
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </NativeSelect>
                  {form.activityId ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => addScheduleLine(form.activityId, true)}>
                      <GitBranch aria-hidden /> Linked activity + everything after it
                    </Button>
                  ) : null}
                </div>
              </fieldset>

              <fieldset className="grid gap-2 rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">BOQ changes (optional — prices the change)</legend>
                {form.boqLines.length === 0 ? <p className="text-muted-foreground text-sm">No BOQ lines. The cost above is used.</p> : null}
                {form.boqLines.map((l, i) => {
                  const upd = (patch: Partial<FormState["boqLines"][number]>) =>
                    set("boqLines", form.boqLines.map((x, n) => (n === i ? { ...x, ...patch } : x)));
                  return (
                    <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem_7rem_auto] sm:items-center">
                      <NativeSelect
                        aria-label="BOQ item"
                        value={l.boqItemId ?? ""}
                        onChange={(e) => {
                          const item = boqItems.find((b) => b.id === e.target.value);
                          upd({ boqItemId: e.target.value || null, description: item ? item.description : l.description, rateRupees: item ? String(item.currentRate / 100) : l.rateRupees });
                        }}
                      >
                        <option value="">New BOQ item</option>
                        {boqItems.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} · {b.description}
                          </option>
                        ))}
                      </NativeSelect>
                      <Input aria-label="Description" value={l.description} disabled={!!l.boqItemId} onChange={(e) => upd({ description: e.target.value })} placeholder="Description" />
                      <Input aria-label="Quantity change" type="number" value={l.qty} onChange={(e) => upd({ qty: e.target.value })} placeholder="Qty ±" />
                      <Input aria-label="Rate (₹)" type="number" min={0} value={l.rateRupees} onChange={(e) => upd({ rateRupees: e.target.value })} placeholder="Rate ₹" />
                      <Button type="button" size="icon" variant="ghost" aria-label="Remove" onClick={() => set("boqLines", form.boqLines.filter((_, n) => n !== i))}>
                        <Trash2 />
                      </Button>
                    </div>
                  );
                })}
                {errors.boqLines ? <p className="text-destructive text-xs">{errors.boqLines}</p> : null}
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => set("boqLines", [...form.boqLines, { boqItemId: null, description: "", qtyDelta: 0, rate: 0, qty: "", rateRupees: "" }])}
                  >
                    <Plus aria-hidden /> Add BOQ line
                  </Button>
                </div>
              </fieldset>
            </>
          ) : null}

          <FormError message={formError} />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {!request && (!order || order.status === "draft") ? (
            <Button variant="outline" disabled={busy !== null} onClick={() => void save(false)}>
              {busy === "draft" ? "Saving…" : "Save draft"}
            </Button>
          ) : null}
          <Button disabled={busy !== null} onClick={() => void save(!order || order.status === "draft")}>
            {busy === "submit" ? "Saving…" : request ? "Send request" : order?.status === "submitted" ? "Save changes" : "Submit for approval"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

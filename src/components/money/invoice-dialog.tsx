"use client";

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
import { submitInvoice, updateInvoice, useMoney } from "@/data/money";
import { useData } from "@/data/store";
import { validateInvoice, type Invoice } from "@/domain/budget";
import { todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { useCurrentUser } from "@/stores/session";

/** FR-2.3: an invoice is billed against a BOQ line or a work order, then approved by the PM. */
export function InvoiceDialog({
  open,
  onOpenChange,
  invoice,
  presetBoqItemId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  invoice: Invoice | null;
  presetBoqItemId?: string | null;
}) {
  const user = useCurrentUser();
  const vendors = useData((s) => s.vendors);
  const boq = useMoney((s) => s.boq);
  const workOrders = useMoney((s) => s.workOrders);
  const today = todayISO();
  const ownVendor = user.role === "contractor" ? user.vendorId : null;
  const blank = { vendorId: ownVendor ?? "", workOrderId: "", boqItemId: presetBoqItemId ?? "", number: "", date: today, amount: "", tax: "", description: "", gst: "18" };
  const [f, setF] = React.useState(blank);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    setError(null);
    setF(
      invoice
        ? {
            vendorId: invoice.vendorId,
            workOrderId: invoice.workOrderId ?? "",
            boqItemId: invoice.boqItemId ?? "",
            number: invoice.number,
            date: invoice.date,
            amount: String(invoice.amount / 100),
            tax: String(invoice.tax / 100),
            description: invoice.description,
            gst: "",
          }
        : blank,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice, presetBoqItemId]);

  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const vendorWos = workOrders.filter((w) => !f.vendorId || w.vendorId === f.vendorId);
  const amount = Math.round(Number(f.amount || 0) * 100);
  const tax = Math.round(Number(f.tax || 0) * 100);

  function applyGst(rate: string) {
    setF((s) => ({ ...s, gst: rate, tax: rate === "" ? s.tax : String(Math.round(Number(s.amount || 0) * Number(rate)) / 100) }));
  }

  async function save() {
    const d = {
      vendorId: f.vendorId,
      workOrderId: f.workOrderId || null,
      boqItemId: f.boqItemId || null,
      number: f.number,
      date: f.date,
      amount,
      tax,
      description: f.description,
    };
    const v = validateInvoice(d, today);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    const r = invoice ? await updateInvoice(invoice.id, d) : await submitInvoice(d);
    setBusy(false);
    if (r.ok) onOpenChange(false);
    else setError(r.error);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{invoice ? `Invoice ${invoice.number}` : "Submit an invoice"}</DialogTitle>
          <DialogDescription>Bill against a BOQ line or a work order. The Founder&apos;s Office / PM approves it before it counts as spend.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Vendor" htmlFor="i-vendor" error={errors.vendorId}>
            <NativeSelect
              id="i-vendor"
              value={f.vendorId}
              disabled={!!ownVendor}
              onChange={(e) => {
                const wo = workOrders.find((w) => w.vendorId === e.target.value);
                setF((s) => ({ ...s, vendorId: e.target.value, workOrderId: wo?.id ?? "" }));
              }}
            >
              <option value="">Choose…</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="BOQ line" htmlFor="i-boq" error={errors.boqItemId}>
              <NativeSelect id="i-boq" value={f.boqItemId} onChange={(e) => set("boqItemId", e.target.value)}>
                <option value="">— (bill to work order)</option>
                {boq.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.description}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Work order" htmlFor="i-wo">
              <NativeSelect id="i-wo" value={f.workOrderId} onChange={(e) => set("workOrderId", e.target.value)}>
                <option value="">—</option>
                {vendorWos.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.number} · {w.title}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Invoice number" htmlFor="i-num" error={errors.number}>
              <Input id="i-num" value={f.number} onChange={(e) => set("number", e.target.value)} placeholder="e.g. SMC/2026-27/041" />
            </Field>
            <Field label="Invoice date" htmlFor="i-date" error={errors.date}>
              <Input id="i-date" type="date" max={today} value={f.date} onChange={(e) => set("date", e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Amount excl. tax (₹)" htmlFor="i-amt" error={errors.amount}>
              <Input
                id="i-amt"
                type="number"
                inputMode="decimal"
                min={0}
                value={f.amount}
                onChange={(e) => {
                  const v = e.target.value;
                  setF((s) => ({ ...s, amount: v, tax: s.gst ? String(Math.round(Number(v || 0) * Number(s.gst)) / 100) : s.tax }));
                }}
              />
            </Field>
            <Field label="GST" htmlFor="i-gst">
              <NativeSelect id="i-gst" value={f.gst} onChange={(e) => applyGst(e.target.value)}>
                <option value="">Manual</option>
                {["0", "5", "12", "18", "28"].map((g) => (
                  <option key={g} value={g}>
                    {g}%
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Tax (₹)" htmlFor="i-tax" error={errors.tax}>
              <Input id="i-tax" type="number" inputMode="decimal" min={0} value={f.tax} onChange={(e) => setF((s) => ({ ...s, tax: e.target.value, gst: "" }))} />
            </Field>
          </div>
          <p className="text-muted-foreground text-sm">
            Invoice total: <span className="text-foreground font-medium tabular-nums">{formatINR(amount + tax)}</span>
            <span className="ml-1">(budget counts the amount excl. tax)</span>
          </p>
          <Field label="Description" htmlFor="i-desc">
            <Textarea id="i-desc" rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="e.g. RA bill 3 — First Floor columns" />
          </Field>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : invoice ? "Save" : "Submit invoice"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

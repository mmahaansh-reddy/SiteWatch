"use client";

import * as React from "react";

import { Field, FormError } from "@/components/common/field";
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
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { recordPayment, type PaymentDraft } from "@/data/money";
import type { Result } from "@/data/store";
import {
  INVOICE_STATUS_LABELS,
  LATE_PAYMENT_DAYS,
  MILESTONE_STATUS_LABELS,
  PAYMENT_MODES,
  paymentTiming,
  validatePayment,
  type InvoiceStatus,
  type Milestone,
  type MilestoneStatus,
} from "@/domain/budget";
import { formatDate, todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";

const INV_VARIANT: Record<InvoiceStatus, "warning" | "success" | "destructive" | "secondary" | "outline"> = {
  submitted: "warning",
  approved: "success",
  rejected: "destructive",
  partially_paid: "outline",
  paid: "secondary",
};
export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return <Badge variant={INV_VARIANT[status]}>{INVOICE_STATUS_LABELS[status]}</Badge>;
}

const MS_VARIANT: Record<MilestoneStatus, "outline" | "warning" | "success" | "secondary"> = {
  not_due: "outline",
  due: "warning",
  approved: "success",
  paid: "secondary",
};
export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  return <Badge variant={MS_VARIANT[status]}>{MILESTONE_STATUS_LABELS[status]}</Badge>;
}

/** ₹ in lakhs/crores for compact tiles: ₹4.20 Cr, ₹18.5 L. */
export function compactINR(paise: number): string {
  const r = Math.abs(paise) / 100;
  const sign = paise < 0 ? "−" : "";
  if (r >= 1e7) return `${sign}₹${(r / 1e7).toFixed(2)} Cr`;
  if (r >= 1e5) return `${sign}₹${(r / 1e5).toFixed(1)} L`;
  return `${sign}${formatINR(Math.abs(paise))}`;
}

export function pct(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)}%`;
}

/** Budget utilisation bar: amber at the alert threshold, red at 100 %. */
export function UtilBar({ value, threshold }: { value: number | null; threshold: number }) {
  const v = value ?? 0;
  const tone = v > 100 ? "bg-red-500" : v >= threshold ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted h-2 w-24 overflow-hidden rounded-full" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full ${tone}`} style={{ width: `${Math.min(100, v)}%` }} />
      </div>
      <span className={`text-xs tabular-nums ${v > 100 ? "text-destructive font-medium" : v >= threshold ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>{pct(value)}</span>
    </div>
  );
}

export function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "bad" | "warn" | "good" }) {
  const cls = tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : tone === "good" ? "text-emerald-600 dark:text-emerald-400" : "";
  return (
    <Card className="gap-1 py-4">
      <CardContent>
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className={`text-2xl font-semibold tabular-nums ${cls}`}>{value}</p>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Approve / reject with a note (reason required to reject). */
export function DecisionDialog({
  open,
  decision,
  title,
  summary,
  onClose,
  onDecide,
}: {
  open: boolean;
  decision: "approved" | "rejected";
  title: string;
  summary: string;
  onClose: () => void;
  onDecide: (note: string) => Promise<Result>;
}) {
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setNote("");
      setError(null);
    }
  }, [open]);
  const reject = decision === "rejected";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{summary}</DialogDescription>
        </DialogHeader>
        <Field label={reject ? "Reason (required)" : "Note (optional)"} htmlFor="dec-note">
          <Textarea id="dec-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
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
              const r = await onDecide(note);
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

/** Record money paid against an invoice or an approved milestone. */
export function PaymentDialog({
  target,
  onClose,
}: {
  target: { title: string; vendorName: string; outstanding: number; draft: Omit<PaymentDraft, "amount" | "paidOn" | "mode" | "reference">; milestone?: Milestone } | null;
  onClose: () => void;
}) {
  const today = todayISO();
  const [amount, setAmount] = React.useState("");
  const [paidOn, setPaidOn] = React.useState(today);
  const [mode, setMode] = React.useState<string>("NEFT");
  const [reference, setReference] = React.useState("");
  const [lateReason, setLateReason] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (target) {
      setAmount(String(target.outstanding / 100));
      setPaidOn(today);
      setMode("NEFT");
      setReference("");
      setLateReason("");
      setErrors({});
      setError(null);
    }
  }, [target, today]);

  const late = target?.milestone ? paymentTiming(target.milestone, paidOn) === "behind" : false;

  async function save() {
    if (!target) return;
    const paise = Math.round(Number(amount) * 100);
    const v = validatePayment({ amount: paise, paidOn, outstanding: target.outstanding }, today);
    if (late && !lateReason.trim()) v.lateReason = `Paid more than ${LATE_PAYMENT_DAYS} days after falling due — note why (kept for audit).`;
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    const r = await recordPayment({ ...target.draft, amount: paise, paidOn, mode, reference }, { lateReason: late ? lateReason : undefined });
    setBusy(false);
    if (r.ok) onClose();
    else setError(r.error);
  }

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {target?.title} · {target?.vendorName}. Still due: {formatINR(target?.outstanding ?? 0)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)" htmlFor="pay-amt" error={errors.amount}>
              <Input id="pay-amt" type="number" inputMode="decimal" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Paid on" htmlFor="pay-date" error={errors.paidOn}>
              <Input id="pay-date" type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mode" htmlFor="pay-mode">
              <NativeSelect id="pay-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                {PAYMENT_MODES.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Reference / UTR" htmlFor="pay-ref">
              <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. UTR / cheque no." />
            </Field>
          </div>
          {late ? (
            <Field
              label="Reason for late payment"
              htmlFor="pay-late"
              error={errors.lateReason}
              hint={target?.milestone?.dueAt ? `Fell due ${formatDate(target.milestone.dueAt.slice(0, 10))}.` : undefined}
            >
              <Textarea id="pay-late" rows={2} value={lateReason} onChange={(e) => setLateReason(e.target.value)} />
            </Field>
          ) : null}
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Record payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function downloadCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

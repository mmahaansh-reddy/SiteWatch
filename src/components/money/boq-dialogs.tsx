"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, FileDown, Upload, XCircle } from "lucide-react";

import { Field, FormError } from "@/components/common/field";
import { Badge } from "@/components/ui/badge";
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
import { importBoq, saveBoqItem, useMoney } from "@/data/money";
import { useData } from "@/data/store";
import { amountOf, applyBoqDefaults, nextBoqCode, BOQ_TEMPLATE, planBoqImport, validateBoqItem, type BoqItem, type BoqImportRow } from "@/domain/budget";
import { parseCsv, toCsv } from "@/domain/schedule-csv";
import { TRADE_LABELS, TRADES, type Trade } from "@/domain/types";
import { formatINR } from "@/lib/money";

import { downloadCsv } from "./money-common";

/** FR-2.1/2.2: add or edit a BOQ line. */
export function BoqItemDialog({ open, onOpenChange, item }: { open: boolean; onOpenChange: (o: boolean) => void; item: BoqItem | null }) {
  const phases = useData((s) => s.phases);
  const activities = useData((s) => s.activities);
  const boq = useMoney((s) => s.boq);
  const blank = {
    code: "",
    description: "",
    trade: "" as Trade | "",
    phaseId: "",
    activityId: "",
    unit: "",
    qty: "",
    rate: "",
    actualQty: "0",
  };
  const [f, setF] = React.useState(blank);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    setError(null);
    if (item) {
      setF({
        code: item.code,
        description: item.description,
        trade: item.trade,
        phaseId: item.phaseId ?? "",
        activityId: item.activityId ?? "",
        unit: item.unit,
        qty: String(item.baselineQty),
        rate: String(item.baselineRate / 100),
        actualQty: String(item.actualQty),
      });
    } else {
      setF({ ...blank });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item]);

  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const phaseActs = activities.filter((a) => !f.phaseId || a.phaseId === f.phaseId);
  const qty = f.qty.trim() === "" ? 1 : Number(f.qty);
  const rate = Math.round(Number(f.rate || 0) * 100);
  const coChanged = item && (item.currentQty !== item.baselineQty || item.currentRate !== item.baselineRate);

  async function save() {
    const draft = {
      ...applyBoqDefaults(
        {
          code: f.code,
          description: f.description,
          unit: f.unit,
          trade: f.trade,
          phaseId: f.phaseId || null,
          activityId: f.activityId || null,
          qtyText: f.qty,
        },
        { activities, nextCode: nextBoqCode(boq.filter((b) => b.id !== item?.id)) },
      ),
      baselineRate: rate,
      actualQty: Number(f.actualQty || 0),
    };
    const v = validateBoqItem({ ...draft, rateMissing: f.rate.trim() === "" });
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    const r = await saveBoqItem(item?.id ?? null, draft);
    setBusy(false);
    if (r.ok) onOpenChange(false);
    else setError(r.error);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? `BOQ line ${item.code}` : "New BOQ line"}</DialogTitle>
          <DialogDescription>
            Only the activity and the rate are required. Leave quantity empty for a lump sum (1 LS). Quantity × rate is the
            line&apos;s baseline budget; approved change orders adjust the current budget, never the baseline.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <Field label="Code (optional)" htmlFor="b-code" error={errors.code}>
              <Input id="b-code" value={f.code} onChange={(e) => set("code", e.target.value)} placeholder={item ? "" : nextBoqCode(boq)} />
            </Field>
            <Field label="Description (optional)" htmlFor="b-desc" error={errors.description}>
              <Input id="b-desc" value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Defaults to the activity name" />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Trade (optional)" htmlFor="b-trade">
              <NativeSelect id="b-trade" value={f.trade} onChange={(e) => set("trade", e.target.value)}>
                <option value="">Same as activity</option>
                {TRADES.map((t) => (
                  <option key={t} value={t}>
                    {TRADE_LABELS[t]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Phase (optional)" htmlFor="b-phase">
              <NativeSelect id="b-phase" value={f.phaseId} onChange={(e) => setF((s) => ({ ...s, phaseId: e.target.value, activityId: "" }))}>
                <option value="">All phases</option>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Activity *" htmlFor="b-act" error={errors.activityId}>
              <NativeSelect
                id="b-act"
                value={f.activityId}
                onChange={(e) => {
                  const a = activities.find((x) => x.id === e.target.value);
                  setF((s) => ({ ...s, activityId: e.target.value, phaseId: a?.phaseId ?? s.phaseId, trade: a?.trade ?? s.trade }));
                }}
              >
                <option value="">Choose activity…</option>
                {phaseActs.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Unit (optional)" htmlFor="b-unit" error={errors.unit}>
              <Input id="b-unit" value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="LS" list="units" />
              <datalist id="units">
                {["cum", "sqm", "rmt", "kg", "MT", "nos", "bags", "LS", "item"].map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
            <Field label="Quantity (optional)" htmlFor="b-qty" error={errors.baselineQty}>
              <Input id="b-qty" type="number" inputMode="decimal" min={0} value={f.qty} onChange={(e) => set("qty", e.target.value)} placeholder="1" />
            </Field>
            <Field label="Rate (₹) *" htmlFor="b-rate" error={errors.baselineRate}>
              <Input id="b-rate" type="number" inputMode="decimal" min={0} value={f.rate} onChange={(e) => set("rate", e.target.value)} />
            </Field>
            <Field label="Executed qty" htmlFor="b-act-qty" error={errors.actualQty}>
              <Input id="b-act-qty" type="number" inputMode="decimal" min={0} value={f.actualQty} onChange={(e) => set("actualQty", e.target.value)} />
            </Field>
          </div>
          <p className="text-muted-foreground text-sm">
            Estimated cost: <span className="text-foreground font-medium tabular-nums">{formatINR(amountOf(qty, rate))}</span>
            {coChanged ? (
              <span className="ml-2">
                · Current budget after change orders:{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {formatINR(amountOf(Math.max(0, item!.currentQty + (qty - item!.baselineQty)), item!.currentRate === item!.baselineRate ? rate : item!.currentRate))}
                </span>
              </span>
            ) : null}
          </p>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : item ? "Save" : "Add line"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** FR-2.1: load a BOQ from Excel (saved as CSV) with a checked preview. */
export function BoqImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const phases = useData((s) => s.phases);
  const activities = useData((s) => s.activities);
  const boq = useMoney((s) => s.boq);
  const [plan, setPlan] = React.useState<{ rows: BoqImportRow[]; missingColumns: string[]; valid: number } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<number | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) {
      setPlan(null);
      setError(null);
      setDone(null);
    }
  }, [open]);

  async function onFile(file?: File) {
    if (!file) return;
    setError(null);
    if (/\.xlsx?$/i.test(file.name)) {
      setError("Save the sheet as CSV first (Excel: File → Save As → CSV UTF-8), then choose that file.");
      return;
    }
    const table = parseCsv(await file.text());
    if (table.length < 2) {
      setError("The file has no rows under the header.");
      return;
    }
    setPlan(planBoqImport(table, { phases, activities, existing: boq }));
    if (input.current) input.current.value = "";
  }

  const total = plan?.rows.filter((r) => !r.errors.length && !r.duplicate).reduce((s, r) => s + amountOf(r.qty, r.rate), 0) ?? 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Import BOQ from CSV</DialogTitle>
          <DialogDescription>
            Columns: Code, Description, Trade, Phase, Activity, Unit, Qty, Rate (₹). Only Activity and Rate are required — the
            activity must already be in the Schedule. Empty Qty = lump sum (1 LS); description, phase and trade default to the activity&apos;s.
          </DialogDescription>
        </DialogHeader>
        {done !== null ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <CheckCircle2 className="size-10 text-emerald-500" aria-hidden />
            <p className="font-medium">{done} BOQ lines imported.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <input ref={input} type="file" accept=".csv,text/csv,.xlsx,.xls" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
              <Button onClick={() => input.current?.click()}>
                <Upload aria-hidden /> {plan ? "Choose another file" : "Choose CSV file"}
              </Button>
              <Button variant="outline" onClick={() => downloadCsv("sitewatch-boq-template.csv", toCsv(BOQ_TEMPLATE))}>
                <FileDown aria-hidden /> Download template
              </Button>
            </div>
            {plan?.missingColumns.length ? <FormError message={`Missing column(s): ${plan.missingColumns.join(", ")}.`} /> : null}
            {plan && plan.rows.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="success">{plan.valid} ready · {formatINR(total)}</Badge>
                  {plan.rows.some((r) => r.errors.length) ? <Badge variant="destructive">{plan.rows.filter((r) => r.errors.length).length} with errors (skipped)</Badge> : null}
                  {plan.rows.some((r) => r.duplicate) ? <Badge variant="outline">{plan.rows.filter((r) => r.duplicate).length} already exist (skipped)</Badge> : null}
                </div>
                <div className="max-h-[45dvh] overflow-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted sticky top-0 text-left">
                      <tr>
                        <th className="px-2 py-1.5">Row</th>
                        <th className="px-2 py-1.5">Code</th>
                        <th className="px-2 py-1.5">Description</th>
                        <th className="px-2 py-1.5">Trade</th>
                        <th className="px-2 py-1.5 text-right">Qty</th>
                        <th className="px-2 py-1.5 text-right">Rate</th>
                        <th className="px-2 py-1.5 text-right">Amount</th>
                        <th className="px-2 py-1.5">Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.rows.map((r) => (
                        <tr key={r.line} className={`border-t align-top ${r.errors.length ? "bg-destructive/5" : r.duplicate ? "opacity-60" : ""}`}>
                          <td className="text-muted-foreground px-2 py-1.5">{r.line}</td>
                          <td className="px-2 py-1.5">{r.code}</td>
                          <td className="px-2 py-1.5">{r.description || "—"}</td>
                          <td className="px-2 py-1.5">{TRADE_LABELS[r.trade]}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {r.qty} {r.unit}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(r.rate)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(amountOf(r.qty, r.rate))}</td>
                          <td className="px-2 py-1.5">
                            {r.errors.map((e) => (
                              <div key={e} className="text-destructive flex gap-1">
                                <XCircle className="mt-px size-3.5 shrink-0" aria-hidden />
                                {e}
                              </div>
                            ))}
                            {r.warnings.map((w) => (
                              <div key={w} className="flex gap-1 text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                                {w}
                              </div>
                            ))}
                            {!r.errors.length && !r.warnings.length ? <CheckCircle2 className="size-3.5 text-emerald-500" aria-label="OK" /> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
            <FormError message={error} />
          </>
        )}
        <DialogFooter>
          {done !== null ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                disabled={!plan || plan.valid === 0 || busy}
                onClick={async () => {
                  setBusy(true);
                  const r = await importBoq(plan!.rows);
                  setBusy(false);
                  if (r.ok) setDone(r.imported ?? 0);
                  else setError(r.error);
                }}
              >
                {busy ? "Importing…" : `Import ${plan?.valid ?? 0} lines`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

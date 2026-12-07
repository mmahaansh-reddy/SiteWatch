"use client";

import * as React from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";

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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import * as ops from "@/data/ops";
import { deactivateVendor, loadInactiveVendors, reactivateVendor, saveVendor, useSnapshot, type VendorDraft } from "@/data/store";
import { TRADES, TRADE_LABELS, type Trade, type Vendor } from "@/domain/types";
import { useMoney } from "@/data/money";
import { vendorBalances } from "@/domain/budget";
import { useMoneyData } from "@/hooks/use-module-data";
import { usePermissions } from "@/hooks/use-permissions";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";
import { useCurrentUser } from "@/stores/session";

export function VendorsView() {
  return (
    <DataReady>
      <VendorsInner />
    </DataReady>
  );
}

function VendorsInner() {
  const snapshot = useSnapshot();
  const actor = useCurrentUser();
  const { can } = usePermissions();
  const [editing, setEditing] = React.useState<Vendor | null | "new">(null);
  const [deleting, setDeleting] = React.useState<Vendor | null>(null);

  const vendors = ops.visibleVendors(snapshot, actor);
  const activityCount = (id: string) => snapshot.activities.filter((a) => a.vendorId === id).length;
  const total = vendors.reduce((sum, v) => sum + v.contractValue, 0);
  // FR-4.3: payment status per vendor (only for roles that can see payments).
  const seesMoney = can("payments", "view");
  useMoneyData();
  const money = useMoney((s) => s);
  const balances = seesMoney ? vendorBalances(vendors, money.workOrders, money.invoices, money.milestones, money.payments) : [];
  const balanceOf = (id: string) => balances.find((b) => b.vendorId === id);

  return (
    <>
      <PageHeader
        title="Vendors"
        description="This project's vendors and contractors: trade, contacts, contract value and payment terms. Each project keeps its own list."
        actions={
          can("vendors", "create") ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden /> Vendor
            </Button>
          ) : null
        }
      />

      <Card className="py-0">
        {vendors.length === 0 ? (
          <CardContent className="text-muted-foreground py-10 text-center text-sm">No vendors to show.</CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Vendor</TableHead>
                <TableHead>Trade</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead className="text-right">Contract value</TableHead>
                <TableHead>Payment terms</TableHead>
                {seesMoney ? <TableHead className="text-right">Payment status</TableHead> : null}
                <TableHead className="text-right">Activities</TableHead>
                <TableHead className="pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vendors.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="pl-4 font-medium">{v.name}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{TRADE_LABELS[v.trade]}</Badge>
                  </TableCell>
                  <TableCell>
                    <div>{v.contactName || "—"}</div>
                    <div className="text-muted-foreground text-xs">{[v.phone, v.email].filter(Boolean).join(" · ")}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatINR(v.contractValue)}</TableCell>
                  <TableCell className="max-w-[240px] truncate">{v.paymentTerms || "—"}</TableCell>
                  {seesMoney ? (
                    <TableCell className="text-right text-xs tabular-nums">
                      {(() => {
                        const b = balanceOf(v.id);
                        if (!b || (!b.invoiced && !b.paid && !b.milestonesApproved)) return <span className="text-muted-foreground">Nothing billed</span>;
                        return (
                          <Link href="/payments#balances" className="block hover:underline">
                            <div>Paid {formatINR(b.paid)}</div>
                            <div className={b.outstanding ? "text-destructive font-medium" : "text-muted-foreground"}>
                              {b.outstanding ? `${formatINR(b.outstanding)} outstanding` : "Fully paid"}
                            </div>
                            {b.pending ? <div className="text-amber-700 dark:text-amber-400">{formatINR(b.pending)} to approve</div> : null}
                          </Link>
                        );
                      })()}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right tabular-nums">{activityCount(v.id)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {can("vendors", "edit") ? (
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`Options for ${v.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(v)}>
                            <Pencil /> Edit
                          </DropdownMenuItem>
                          {can("vendors", "delete") ? (
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(v)}>
                              <Trash2 /> Deactivate
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="hover:bg-transparent">
                <TableCell className="pl-4 font-medium" colSpan={3}>
                  Total
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatINR(total)}</TableCell>
                <TableCell colSpan={3} />
              </TableRow>
            </TableBody>
          </Table>
        )}
      </Card>

      {can("vendors", "edit") ? <InactiveVendors refreshKey={vendors.length} /> : null}

      <VendorDialog vendor={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Deactivate vendor?"
        confirmLabel="Deactivate"
        description={
          deleting
            ? `"${deleting.name}" will be hidden from this project's lists (other projects aren't affected). Its history, activities and invoices are kept, and you can reactivate it later.`
            : ""
        }
        onConfirm={() => (deleting ? deactivateVendor(deleting.id) : { ok: true as const })}
      />
    </>
  );
}

/** Deactivated vendors of this project, with Reactivate. */
function InactiveVendors({ refreshKey }: { refreshKey: number }) {
  const [open, setOpen] = React.useState(false);
  const [list, setList] = React.useState<{ id: string; name: string; trade: Trade }[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) void loadInactiveVendors().then(setList);
  }, [open, refreshKey]);

  return (
    <div className="mt-4 space-y-2">
      <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
        {open ? "Hide deactivated vendors" : "Show deactivated vendors"}
      </Button>
      {open ? (
        <Card className="gap-0 py-0">
          {list === null ? (
            <p className="text-muted-foreground p-4 text-sm">Loading…</p>
          ) : list.length === 0 ? (
            <p className="text-muted-foreground p-4 text-sm">No deactivated vendors on this project.</p>
          ) : (
            <ul className="divide-y">
              {list.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span>
                    <span className="font-medium">{v.name}</span>{" "}
                    <span className="text-muted-foreground">· {TRADE_LABELS[v.trade]}</span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === v.id}
                    onClick={async () => {
                      setBusy(v.id);
                      setError(null);
                      const r = await reactivateVendor(v.id);
                      setBusy(null);
                      if (r.ok) setList((l) => (l ?? []).filter((x) => x.id !== v.id));
                      else setError(r.error);
                    }}
                  >
                    {busy === v.id ? "Reactivating…" : "Reactivate"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {error ? <p className="text-destructive px-4 pb-3 text-sm">{error}</p> : null}
        </Card>
      ) : null}
    </div>
  );
}

const EMPTY: VendorDraft = {
  name: "",
  trade: "rcc",
  contactName: "",
  phone: "",
  email: "",
  contractValue: 0,
  paymentTerms: "",
};

function VendorDialog({ vendor, onClose }: { vendor: Vendor | null | "new"; onClose: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState<VendorDraft>(EMPTY);
  const [rupees, setRupees] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const open = vendor !== null;

  React.useEffect(() => {
    if (vendor === null) return;
    const base: VendorDraft =
      vendor === "new"
        ? EMPTY
        : {
            name: vendor.name,
            trade: vendor.trade,
            contactName: vendor.contactName,
            phone: vendor.phone,
            email: vendor.email,
            paymentTerms: vendor.paymentTerms,
            contractValue: vendor.contractValue,
          };
    setForm(base);
    setRupees(base.contractValue ? String(paiseToRupees(base.contractValue)) : "");
    setErrors({});
    setError(null);
  }, [vendor]);

  const set = <K extends keyof VendorDraft>(k: K, v: VendorDraft[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const amount = rupees.trim() === "" ? 0 : Number(rupees.replace(/,/g, ""));
    const input = { ...form, contractValue: Number.isFinite(amount) ? rupeesToPaise(amount) : -1 };
    setBusy(true);
    const result = vendor === null ? { ok: true as const } : await saveVendor(vendor === "new" ? null : vendor.id, input);
    setBusy(false);
    if (result.ok) onClose();
    else {
      setErrors(result.fieldErrors);
      setError(result.error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{vendor === "new" ? "Add vendor" : "Edit vendor"}</DialogTitle>
            <DialogDescription>Vendors are assigned to activities so delay ownership is visible.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vendor name" htmlFor="v-name" error={errors.name} className="sm:col-span-2">
              <Input id="v-name" value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} autoFocus />
            </Field>
            <Field label="Trade" htmlFor="v-trade">
              <NativeSelect id="v-trade" value={form.trade} onChange={(e) => set("trade", e.target.value as Trade)}>
                {TRADES.map((t) => (
                  <option key={t} value={t}>
                    {TRADE_LABELS[t]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Contract value on this project (₹)" htmlFor="v-value" error={errors.contractValue}>
              <Input id="v-value" inputMode="decimal" value={rupees} onChange={(e) => setRupees(e.target.value)} placeholder="e.g. 2500000" aria-invalid={!!errors.contractValue} />
            </Field>
            <Field label="Contact person" htmlFor="v-contact">
              <Input id="v-contact" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
            </Field>
            <Field label="Phone" htmlFor="v-phone">
              <Input id="v-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="v-email" error={errors.email} className="sm:col-span-2">
              <Input id="v-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email} />
            </Field>
            <Field label="Payment terms" htmlFor="v-terms" className="sm:col-span-2">
              <Input id="v-terms" value={form.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} placeholder="e.g. Monthly running bills; 5% retention" />
            </Field>
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : vendor === "new" ? "Add vendor" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

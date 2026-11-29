"use client";

import * as React from "react";
import { AlertTriangle, Banknote, CheckCircle2, Download, MoreHorizontal, Pencil, Plus, Receipt, Ruler, Search, Trash2, Upload, XCircle } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { Field, FormError } from "@/components/common/field";
import { TabBar, useHashTab } from "@/components/common/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { decideInvoice, deleteBoqItem, deleteInvoice, setExecutedQty, useMoney } from "@/data/money";
import { useData } from "@/data/store";
import {
  actualByItem,
  budgetLine,
  inRange,
  INVOICE_STATUS_LABELS,
  invoiceOutstanding,
  invoiceTotal,
  paidOn,
  projectTotal,
  rollupBy,
  SPENT,
  unallocatedSpend,
  type BoqItem,
  type BudgetLine,
  type Invoice,
  type InvoiceStatus,
  type Rollup,
} from "@/domain/budget";
import { toCsv } from "@/domain/schedule-csv";
import { TRADE_LABELS, TRADES, type Trade } from "@/domain/types";
import { usePermissions } from "@/hooks/use-permissions";
import { useMoneyData } from "@/hooks/use-module-data";
import { formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";

import { BoqImportDialog, BoqItemDialog } from "./boq-dialogs";
import { InvoiceDialog } from "./invoice-dialog";
import { compactINR, DecisionDialog, downloadCsv, InvoiceStatusBadge, PaymentDialog, pct, Tile, UtilBar } from "./money-common";

const TABS = ["overview", "boq", "invoices"] as const;
type Tab = (typeof TABS)[number];

export function BudgetView() {
  return (
    <DataReady>
      <BudgetInner />
    </DataReady>
  );
}

function BudgetInner() {
  const status = useMoneyData();
  const error = useMoney((s) => s.error);
  const boq = useMoney((s) => s.boq);
  const invoices = useMoney((s) => s.invoices);
  const project = useData((s) => s.projects[0]);
  const { can } = usePermissions();
  const [tab, setTab] = useHashTab(TABS, "overview");
  const threshold = project?.settings.budgetAlertPct ?? 90;

  const [boqDialog, setBoqDialog] = React.useState<{ item: BoqItem | null } | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [invoiceDialog, setInvoiceDialog] = React.useState<{ invoice: Invoice | null; boqItemId?: string | null } | null>(null);

  const actual = React.useMemo(() => actualByItem(invoices), [invoices]);
  const lines = React.useMemo(() => boq.map((b) => budgetLine(b, actual.get(b.id) ?? 0, threshold)), [boq, actual, threshold]);
  const pending = invoices.filter((i) => i.status === "submitted");

  const canEditBoq = can("budget", "create");
  const canBill = canEditBoq || can("budget", "request");

  return (
    <>
      <PageHeader
        title="Budget & BOQ"
        description="Bill of quantities, invoices and budget vs actual by project, phase and trade."
        actions={
          <>
            {canBill ? (
              <Button variant={canEditBoq ? "outline" : "default"} onClick={() => setInvoiceDialog({ invoice: null })}>
                <Receipt aria-hidden /> Submit invoice
              </Button>
            ) : null}
            {canEditBoq ? (
              <Button onClick={() => setBoqDialog({ item: null })}>
                <Plus aria-hidden /> BOQ line
              </Button>
            ) : null}
          </>
        }
      />
      {status === "error" ? <p className="text-destructive mb-4 text-sm">{error}</p> : null}

      <TabBar
        tabs={[
          { id: "overview", label: "Budget vs actual" },
          { id: "boq", label: "BOQ", count: boq.length },
          { id: "invoices", label: "Invoices", count: pending.length, alert: pending.length > 0 && can("budget", "approve") },
        ]}
        value={tab}
        onChange={setTab}
      />

      {status === "loading" && boq.length === 0 && invoices.length === 0 ? (
        <div className="bg-muted h-64 animate-pulse rounded-xl" />
      ) : tab === "overview" ? (
        <Overview lines={lines} threshold={threshold} onImport={canEditBoq ? () => setImportOpen(true) : undefined} onAdd={canEditBoq ? () => setBoqDialog({ item: null }) : undefined} />
      ) : tab === "boq" ? (
        <BoqTab
          lines={lines}
          threshold={threshold}
          canEdit={canEditBoq}
          canBill={canBill}
          onEdit={(item) => setBoqDialog({ item })}
          onBill={(item) => setInvoiceDialog({ invoice: null, boqItemId: item.id })}
          onImport={() => setImportOpen(true)}
        />
      ) : (
        <InvoicesTab onEdit={(invoice) => setInvoiceDialog({ invoice })} />
      )}

      <BoqItemDialog open={!!boqDialog} onOpenChange={(o) => !o && setBoqDialog(null)} item={boqDialog?.item ?? null} />
      <BoqImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <InvoiceDialog
        open={!!invoiceDialog}
        onOpenChange={(o) => !o && setInvoiceDialog(null)}
        invoice={invoiceDialog?.invoice ?? null}
        presetBoqItemId={invoiceDialog?.boqItemId}
      />
    </>
  );
}

/* ───────────────────────────── overview (FR-2.4, 2.5, 2.7) ───────────────────────────── */

function Overview({ lines: allLines, threshold, onImport, onAdd }: { lines: BudgetLine[]; threshold: number; onImport?: () => void; onAdd?: () => void }) {
  const invoices = useMoney((s) => s.invoices);
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const project = useData((s) => s.projects[0]);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [phaseFilter, setPhaseFilter] = React.useState("");
  const range = { from: from || undefined, to: to || undefined };
  const dated = Boolean(from || to);

  // Date range re-computes spend from invoices in the range (FR-2.7).
  const lines = React.useMemo(() => {
    if (!dated) return allLines;
    const act = actualByItem(invoices.filter((i) => inRange(i.date, range)));
    return allLines.map((l) => budgetLine(l.item, act.get(l.item.id) ?? 0, threshold));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allLines, invoices, from, to, threshold]);
  const scoped = phaseFilter ? lines.filter((l) => (l.item.phaseId ?? "none") === phaseFilter) : lines;
  const unallocated = phaseFilter ? [] : unallocatedSpend(invoices, vendors, range);
  const total = projectTotal(scoped, unallocated.reduce((s, u) => s + u.amount, 0));
  const byPhase = rollupBy(lines, "phase", { phases, unallocated: unallocatedSpend(invoices, vendors, range) });
  const byTrade = rollupBy(scoped, "trade", { phases, unallocated });
  const alerts = scoped.filter((l) => l.alert).sort((a, b) => (b.utilisedPct ?? 999) - (a.utilisedPct ?? 999));
  const coDelta = total.budget - total.baseline;
  const pendingAmt = invoices.filter((i) => i.status === "submitted").reduce((s, i) => s + i.amount, 0);

  function exportSummary() {
    const rows: unknown[][] = [
      [`Budget summary — ${project?.name ?? ""}`],
      [`Phase: ${phases.find((p) => p.id === phaseFilter)?.name ?? "All"}`, `Invoices: ${from ? formatDate(from) : "start"} to ${to ? formatDate(to) : formatDate(todayISO())}`],
      [],
      ["Level", "Name", "Baseline (₹)", "Budget (₹)", "Spent (₹)", "Utilised %", "Variance vs budget %", "Work done (₹)"],
      ["Project", project?.name ?? "", total.baseline / 100, total.budget / 100, total.actual / 100, total.utilisedPct ?? "", total.variancePct ?? "", total.executed / 100],
      ...(phaseFilter ? [] : byPhase).map((r) => ["Phase", r.label, r.baseline / 100, r.budget / 100, r.actual / 100, r.utilisedPct ?? "", r.variancePct ?? "", r.executed / 100]),
      ...byTrade.map((r) => ["Trade", r.label, r.baseline / 100, r.budget / 100, r.actual / 100, r.utilisedPct ?? "", r.variancePct ?? "", r.executed / 100]),
      [],
      ["Code", "Description", "Trade", "Phase", "Unit", "Baseline qty", "Current qty", "Rate (₹)", "Baseline (₹)", "Budget (₹)", "Executed qty", "Work done (₹)", "Spent (₹)", "Utilised %", "Cost variance (₹)"],
      ...scoped.map((l) => [
        l.item.code,
        l.item.description,
        TRADE_LABELS[l.item.trade],
        phases.find((p) => p.id === l.item.phaseId)?.name ?? "",
        l.item.unit,
        l.item.baselineQty,
        l.item.currentQty,
        l.item.currentRate / 100,
        l.baseline / 100,
        l.budget / 100,
        l.item.actualQty,
        l.executed / 100,
        l.actual / 100,
        l.utilisedPct ?? "",
        l.costVariance / 100,
      ]),
    ];
    downloadCsv(`budget-summary-${todayISO()}.csv`, toCsv(rows));
  }

  if (allLines.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="text-muted-foreground flex flex-col items-center gap-3 py-10 text-center text-sm">
          No BOQ yet. Load your bill of quantities to start tracking budget vs actual.
          {onImport && onAdd ? (
            <div className="flex gap-2">
              <Button onClick={onImport}>
                <Upload aria-hidden /> Import BOQ (CSV)
              </Button>
              <Button variant="outline" onClick={onAdd}>
                <Plus aria-hidden /> Add a line
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs">
          Phase
          <NativeSelect value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)} className="w-48">
            <option value="">All phases</option>
            {phases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-xs">
          Invoices from
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </label>
        <label className="grid gap-1 text-xs">
          to
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </label>
        {phaseFilter || dated ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFrom("");
              setTo("");
              setPhaseFilter("");
            }}
          >
            Clear
          </Button>
        ) : null}
        <Button variant="outline" className="ml-auto" onClick={exportSummary}>
          <Download aria-hidden /> Export summary
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile
          label="Budget (current)"
          value={compactINR(total.budget)}
          hint={coDelta ? `Baseline ${compactINR(total.baseline)} · change orders ${coDelta > 0 ? "+" : ""}${compactINR(coDelta)}` : `Baseline ${compactINR(total.baseline)}`}
        />
        <Tile label={dated ? "Spent in range" : "Spent (approved)"} value={compactINR(total.actual)} hint={`Work done ${compactINR(total.executed)}`} />
        <Tile label="Budget utilised" value={pct(total.utilisedPct)} tone={(total.utilisedPct ?? 0) >= threshold ? "bad" : undefined} hint={`Remaining ${compactINR(total.budget - total.actual)}`} />
        <Tile label={`Lines ≥ ${threshold}%`} value={total.alerts} tone={total.alerts ? "bad" : "good"} hint="Alert threshold (project setting)" />
        <Tile label="Awaiting approval" value={compactINR(pendingAmt)} tone={pendingAmt ? "warn" : undefined} hint={`${invoices.filter((i) => i.status === "submitted").length} invoice(s)`} />
      </div>

      {alerts.length > 0 ? (
        <Card className="border-destructive/40 gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-destructive flex items-center gap-2 text-sm">
              <AlertTriangle className="size-4" aria-hidden /> Budget alerts
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <ul className="divide-y text-sm">
              {alerts.slice(0, 8).map((l) => (
                <li key={l.item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>
                    <span className="text-muted-foreground tabular-nums">{l.item.code}</span> {l.item.description}
                  </span>
                  <span className="flex items-center gap-3 tabular-nums">
                    {formatINR(l.actual)} of {formatINR(l.budget)}
                    <UtilBar value={l.utilisedPct} threshold={threshold} />
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {!phaseFilter ? <RollupCard title="By phase" rows={byPhase} threshold={threshold} /> : null}
        <RollupCard title="By trade" rows={byTrade} threshold={threshold} />
      </div>
    </div>
  );
}

function RollupCard({ title, rows, threshold }: { title: string; rows: Rollup[]; threshold: number }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="text-sm">{title}</CardTitle>
        <CardDescription>Spent = approved invoices, excl. tax. Variance = spent vs budget.</CardDescription>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Name</TableHead>
            <TableHead className="text-right">Budget</TableHead>
            <TableHead className="text-right">Spent</TableHead>
            <TableHead>Utilised</TableHead>
            <TableHead className="pr-4 text-right">Variance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="pl-4">
                {r.label}
                {r.alerts ? (
                  <Badge variant="destructive" className="ml-2">
                    {r.alerts}
                  </Badge>
                ) : null}
              </TableCell>
              <TableCell className="text-right tabular-nums">{compactINR(r.budget)}</TableCell>
              <TableCell className="text-right tabular-nums">{compactINR(r.actual)}</TableCell>
              <TableCell>
                <UtilBar value={r.utilisedPct} threshold={threshold} />
              </TableCell>
              <TableCell className={`pr-4 text-right text-xs tabular-nums ${(r.variancePct ?? -1) > 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                {r.variancePct === null ? "—" : `${r.variancePct > 0 ? "+" : ""}${r.variancePct.toFixed(1)}%`}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

/* ───────────────────────────── BOQ (FR-2.1, 2.2) ───────────────────────────── */

function BoqTab({
  lines,
  threshold,
  canEdit,
  canBill,
  onEdit,
  onBill,
  onImport,
}: {
  lines: BudgetLine[];
  threshold: number;
  canEdit: boolean;
  canBill: boolean;
  onEdit: (b: BoqItem) => void;
  onBill: (b: BoqItem) => void;
  onImport: () => void;
}) {
  const phases = useData((s) => s.phases);
  const activities = useData((s) => s.activities);
  const [q, setQ] = React.useState("");
  const [phase, setPhase] = React.useState("");
  const [trade, setTrade] = React.useState<Trade | "">("");
  const [onlyAlerts, setOnlyAlerts] = React.useState(false);
  const [measuring, setMeasuring] = React.useState<BoqItem | null>(null);
  const [deleting, setDeleting] = React.useState<BoqItem | null>(null);

  const phaseOrder = new Map(phases.map((p) => [p.id, p.order]));
  const shown = lines
    .filter(
      (l) =>
        (!phase || (l.item.phaseId ?? "none") === phase) &&
        (!trade || l.item.trade === trade) &&
        (!onlyAlerts || l.alert) &&
        (!q || `${l.item.code} ${l.item.description}`.toLowerCase().includes(q.toLowerCase())),
    )
    .sort((a, b) => (phaseOrder.get(a.item.phaseId ?? "") ?? 999) - (phaseOrder.get(b.item.phaseId ?? "") ?? 999) || a.item.order - b.item.order);
  const total = projectTotal(shown);
  const phaseName = (id: string | null) => phases.find((p) => p.id === id)?.name ?? "—";

  function exportBoq() {
    const rows: unknown[][] = [
      ["Code", "Description", "Trade", "Phase", "Activity", "Unit", "Baseline qty", "Baseline rate (₹)", "Baseline (₹)", "Current qty", "Current rate (₹)", "Budget (₹)", "Executed qty", "Spent (₹)", "Utilised %"],
      ...shown.map((l) => [
        l.item.code,
        l.item.description,
        TRADE_LABELS[l.item.trade],
        phaseName(l.item.phaseId),
        activities.find((a) => a.id === l.item.activityId)?.name ?? "",
        l.item.unit,
        l.item.baselineQty,
        l.item.baselineRate / 100,
        l.baseline / 100,
        l.item.currentQty,
        l.item.currentRate / 100,
        l.budget / 100,
        l.item.actualQty,
        l.actual / 100,
        l.utilisedPct ?? "",
      ]),
    ];
    downloadCsv(`boq-${todayISO()}.csv`, toCsv(rows));
  }

  const menu = (l: BudgetLine) =>
    canEdit || canBill ? (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" aria-label={`Options for ${l.item.code}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canBill ? (
            <DropdownMenuItem onSelect={() => onBill(l.item)}>
              <Receipt /> Bill against this line
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <>
              <DropdownMenuItem onSelect={() => setMeasuring(l.item)}>
                <Ruler /> Update executed qty
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onEdit(l.item)}>
                <Pencil /> Edit line
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(l.item)}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or item" className="pl-8" aria-label="Search BOQ" />
        </div>
        <NativeSelect value={phase} onChange={(e) => setPhase(e.target.value)} className="w-44" aria-label="Phase">
          <option value="">All phases</option>
          {phases.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="none">Not phase-specific</option>
        </NativeSelect>
        <NativeSelect value={trade} onChange={(e) => setTrade(e.target.value as Trade | "")} className="w-44" aria-label="Trade">
          <option value="">All trades</option>
          {TRADES.map((t) => (
            <option key={t} value={t}>
              {TRADE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-primary size-4" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} />
          Over {threshold}% only
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={exportBoq} disabled={!shown.length}>
            <Download aria-hidden /> Export
          </Button>
          {canEdit ? (
            <Button variant="outline" onClick={onImport}>
              <Upload aria-hidden /> Import
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        {shown.length} line(s) · Budget {formatINR(total.budget)} · Spent {formatINR(total.actual)} · Work done {formatINR(total.executed)}
      </p>

      {shown.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">{lines.length ? "No lines match these filters." : "No BOQ lines yet."}</Card>
      ) : (
        <Card className="gap-0 py-0">
          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Budget</TableHead>
                  <TableHead className="text-right" title="Executed quantity × rate">
                    Work done
                  </TableHead>
                  <TableHead className="text-right">Spent</TableHead>
                  <TableHead>Utilised</TableHead>
                  <TableHead className="text-right" title="Spent − work done: positive means billed ahead of work">
                    Cost var.
                  </TableHead>
                  <TableHead className="pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((l) => {
                  const coQty = l.item.currentQty !== l.item.baselineQty;
                  const execPct = l.item.currentQty > 0 ? Math.round((100 * l.item.actualQty) / l.item.currentQty) : 0;
                  return (
                    <TableRow key={l.item.id}>
                      <TableCell className="max-w-[340px] pl-4 whitespace-normal">
                        <div className="font-medium">
                          <span className="text-muted-foreground tabular-nums">{l.item.code}</span> {l.item.description}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {TRADE_LABELS[l.item.trade]} · {phaseName(l.item.phaseId)}
                          {l.baseline !== l.budget ? (
                            <Badge variant="outline" className="ml-2 font-normal">
                              CO adj.
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-sm whitespace-nowrap tabular-nums">
                        {coQty ? <span className="text-muted-foreground mr-1 text-xs line-through">{l.item.baselineQty}</span> : null}
                        {l.item.currentQty} {l.item.unit}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(l.item.currentRate)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(l.budget)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(l.executed)}
                        <div className="text-muted-foreground text-xs">
                          {l.item.actualQty} {l.item.unit} · {execPct}%
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(l.actual)}</TableCell>
                      <TableCell>
                        <UtilBar value={l.utilisedPct} threshold={threshold} />
                      </TableCell>
                      <TableCell className={`text-right text-xs tabular-nums ${l.costVariance > 0 ? "text-destructive" : "text-muted-foreground"}`}>
                        {l.costVariance === 0 ? "0" : `${l.costVariance > 0 ? "+" : "−"}${formatINR(Math.abs(l.costVariance))}`}
                      </TableCell>
                      <TableCell className="pr-4 text-right">{menu(l)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-y lg:hidden">
            {shown.map((l) => (
              <li key={l.item.id} className="flex gap-2 px-4 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-medium">
                    <span className="text-muted-foreground tabular-nums">{l.item.code}</span> {l.item.description}
                  </div>
                  <div className="text-muted-foreground text-xs tabular-nums">
                    {l.item.currentQty} {l.item.unit} × {formatINR(l.item.currentRate)} = {formatINR(l.budget)}
                  </div>
                  <div className="flex items-center gap-2 text-xs tabular-nums">
                    Spent {formatINR(l.actual)} <UtilBar value={l.utilisedPct} threshold={threshold} />
                  </div>
                </div>
                {menu(l)}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <MeasureDialog item={measuring} onClose={() => setMeasuring(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete BOQ line ${deleting?.code ?? ""}?`}
        description="Lines with invoices against them can't be deleted. This is recorded in the change log."
        onConfirm={() => (deleting ? deleteBoqItem(deleting.id) : { ok: true as const })}
      />
    </div>
  );
}

function MeasureDialog({ item, onClose }: { item: BoqItem | null; onClose: () => void }) {
  const [qty, setQty] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (item) {
      setQty(String(item.actualQty));
      setError(null);
    }
  }, [item]);
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Executed quantity</DialogTitle>
          <DialogDescription>
            {item?.code} · {item?.description}. Budgeted {item?.currentQty} {item?.unit}.
          </DialogDescription>
        </DialogHeader>
        <Field label={`Executed to date (${item?.unit ?? ""})`} htmlFor="m-qty">
          <Input id="m-qty" type="number" inputMode="decimal" min={0} value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        {item && Number(qty) > item.currentQty ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">More than the budgeted quantity — consider a change order.</p>
        ) : null}
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await setExecutedQty(item!.id, Number(qty));
              setBusy(false);
              if (r.ok) onClose();
              else setError(r.error);
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────────────────────── invoices (FR-2.3) ───────────────────────────── */

function InvoicesTab({ onEdit }: { onEdit: (i: Invoice) => void }) {
  const invoices = useMoney((s) => s.invoices);
  const payments = useMoney((s) => s.payments);
  const boq = useMoney((s) => s.boq);
  const workOrders = useMoney((s) => s.workOrders);
  const vendors = useData((s) => s.vendors);
  const { can } = usePermissions();
  const [statusFilter, setStatusFilter] = React.useState<InvoiceStatus | "" | "open">("");
  const [vendorFilter, setVendorFilter] = React.useState("");
  const [decision, setDecision] = React.useState<{ invoice: Invoice; decision: "approved" | "rejected" } | null>(null);
  const [paying, setPaying] = React.useState<Invoice | null>(null);
  const [deleting, setDeleting] = React.useState<Invoice | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);

  const canApprove = can("budget", "approve");
  const canManage = can("budget", "edit");
  const canPay = can("payments", "create");
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? "—";
  const against = (i: Invoice) =>
    i.boqItemId
      ? `BOQ ${boq.find((b) => b.id === i.boqItemId)?.code ?? ""}`
      : `${workOrders.find((w) => w.id === i.workOrderId)?.number ?? "Work order"}`;

  const shown = invoices
    .filter(
      (i) =>
        (!vendorFilter || i.vendorId === vendorFilter) &&
        (!statusFilter || (statusFilter === "open" ? i.status === "approved" || i.status === "partially_paid" : i.status === statusFilter)),
    )
    .sort((a, b) => Number(b.status === "submitted") - Number(a.status === "submitted") || b.date.localeCompare(a.date));
  const totals = {
    submitted: invoices.filter((i) => i.status === "submitted").reduce((s, i) => s + invoiceTotal(i), 0),
    approved: invoices.filter((i) => SPENT.includes(i.status)).reduce((s, i) => s + invoiceTotal(i), 0),
    outstanding: invoices.reduce((s, i) => s + invoiceOutstanding(i, payments), 0),
  };

  function exportInvoices() {
    const rows: unknown[][] = [
      ["Invoice no.", "Vendor", "Against", "Date", "Amount (₹)", "Tax (₹)", "Total (₹)", "Status", "Paid (₹)", "Outstanding (₹)", "Submitted by", "Decided by", "Note"],
      ...shown.map((i) => [
        i.number,
        vendorName(i.vendorId),
        against(i),
        formatDate(i.date),
        i.amount / 100,
        i.tax / 100,
        invoiceTotal(i) / 100,
        INVOICE_STATUS_LABELS[i.status],
        paidOn(payments, { invoiceId: i.id }) / 100,
        invoiceOutstanding(i, payments) / 100,
        i.submittedByName,
        i.decidedByName ?? "",
        i.decisionNote,
      ]),
    ];
    downloadCsv(`invoices-${todayISO()}.csv`, toCsv(rows));
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <Tile label="Awaiting approval" value={compactINR(totals.submitted)} tone={totals.submitted ? "warn" : undefined} />
        <Tile label="Approved (incl. tax)" value={compactINR(totals.approved)} />
        <Tile label="Approved, not yet paid" value={compactINR(totals.outstanding)} tone={totals.outstanding ? "bad" : undefined} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as InvoiceStatus | "" | "open")} className="w-52" aria-label="Status">
          <option value="">All statuses</option>
          <option value="open">Approved, not fully paid</option>
          {(Object.keys(INVOICE_STATUS_LABELS) as InvoiceStatus[]).map((s) => (
            <option key={s} value={s}>
              {INVOICE_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} className="w-56" aria-label="Vendor">
          <option value="">All vendors</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </NativeSelect>
        <Button variant="outline" className="ml-auto" onClick={exportInvoices} disabled={!shown.length}>
          <Download aria-hidden /> Export
        </Button>
      </div>

      {shown.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">{invoices.length ? "No invoices match these filters." : "No invoices yet."}</Card>
      ) : (
        <Card className="gap-0 py-0">
          <ul className="divide-y">
            {shown.map((i) => {
              const paid = paidOn(payments, { invoiceId: i.id });
              const due = invoiceOutstanding(i, payments);
              const expanded = open === i.id;
              return (
                <li key={i.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(expanded ? null : i.id)} aria-expanded={expanded}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{i.number}</span>
                        <InvoiceStatusBadge status={i.status} />
                        <span className="text-muted-foreground text-xs">{against(i)}</span>
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {vendorName(i.vendorId)} · {formatDate(i.date)}
                        {i.description ? ` · ${i.description}` : ""}
                      </div>
                    </button>
                    <div className="text-right tabular-nums">
                      <div className="font-medium">{formatINR(invoiceTotal(i))}</div>
                      <div className="text-muted-foreground text-xs">
                        {paid > 0 ? `Paid ${formatINR(paid)}` : `${formatINR(i.amount)} + tax ${formatINR(i.tax)}`}
                        {due > 0 && paid > 0 ? ` · due ${formatINR(due)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {canApprove && i.status === "submitted" ? (
                        <>
                          <Button size="sm" onClick={() => setDecision({ invoice: i, decision: "approved" })}>
                            <CheckCircle2 aria-hidden /> Approve
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setDecision({ invoice: i, decision: "rejected" })}>
                            <XCircle aria-hidden /> Reject
                          </Button>
                        </>
                      ) : null}
                      {canPay && due > 0 ? (
                        <Button size="sm" variant="outline" onClick={() => setPaying(i)}>
                          <Banknote aria-hidden /> Pay
                        </Button>
                      ) : null}
                      {canManage && i.status === "submitted" ? (
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label={`Options for ${i.number}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => onEdit(i)}>
                              <Pencil /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(i)}>
                              <Trash2 /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </div>
                  {expanded ? (
                    <div className="text-muted-foreground mt-2 space-y-1 border-l-2 pl-3 text-xs">
                      <p>
                        Submitted {formatDateTime(i.submittedAt)} by {i.submittedByName}
                      </p>
                      {i.decidedAt ? (
                        <p>
                          {i.status === "rejected" ? "Rejected" : "Approved"} {formatDateTime(i.decidedAt)} by {i.decidedByName}
                          {i.decisionNote ? ` — “${i.decisionNote}”` : ""}
                        </p>
                      ) : null}
                      {payments
                        .filter((p) => p.invoiceId === i.id)
                        .map((p) => (
                          <p key={p.id}>
                            Paid {formatINR(p.amount)} on {formatDate(p.paidOn)} {p.mode ? `by ${p.mode}` : ""} {p.reference ? `(${p.reference})` : ""} — {p.recordedByName}
                          </p>
                        ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <DecisionDialog
        open={!!decision}
        decision={decision?.decision ?? "approved"}
        title={`${decision?.decision === "rejected" ? "Reject" : "Approve"} invoice ${decision?.invoice.number ?? ""}?`}
        summary={
          decision
            ? decision.decision === "approved"
              ? `${vendorName(decision.invoice.vendorId)} · ${formatINR(invoiceTotal(decision.invoice))}. Approved spend counts against ${against(decision.invoice)}.`
              : "The submitter sees your reason. A rejected invoice is final; they can submit a corrected one."
            : ""
        }
        onClose={() => setDecision(null)}
        onDecide={(note) => decideInvoice(decision!.invoice.id, decision!.decision, note)}
      />
      <PaymentDialog
        target={
          paying
            ? {
                title: `Invoice ${paying.number}`,
                vendorName: vendorName(paying.vendorId),
                outstanding: invoiceOutstanding(paying, payments),
                draft: { vendorId: paying.vendorId, invoiceId: paying.id, milestoneId: null },
              }
            : null
        }
        onClose={() => setPaying(null)}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete invoice ${deleting?.number ?? ""}?`}
        description="Only undecided invoices can be deleted. This is recorded in the change log."
        onConfirm={async () => (deleting ? deleteInvoice(deleting.id) : { ok: true as const })}
      />
    </div>
  );
}

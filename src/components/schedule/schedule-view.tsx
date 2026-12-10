"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Copy,
  Download,
  MessageSquare,
  IndianRupee,
  MoreHorizontal,
  PanelRightOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Upload,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ActivityMilestoneDialog } from "@/components/money/payment-dialogs";
import { ExplainTip } from "@/components/common/explain-tip";
import { DataReady } from "@/components/common/data-ready";
import { ProgressBar, StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import * as ops from "@/data/ops";
import { deleteActivity, deletePhase, moveActivity, useData } from "@/data/store";
import {
  baselineSlipDays,
  DISPLAY_STATUS_LABELS,
  displayStatus,
  projectedEnd,
  projectedFinish,
  explainSlip,
  slipDays,
  weightedProgress,
  type DisplayStatus,
} from "@/domain/schedule";
import { TRADE_LABELS, TRADES, type Activity, type Phase, type Trade } from "@/domain/types";
import { usePermissions } from "@/hooks/use-permissions";
import { durationDays, formatDate, todayISO } from "@/lib/dates";
import { useCurrentUser, useSession } from "@/stores/session";

import { ActivityDialog } from "./activity-dialog";
import { useActivityPanels } from "./activity-panels";
import { CloneFloorDialog, PhaseDialog } from "./phase-dialogs";
import { downloadScheduleCsv, ImportScheduleDialog } from "./schedule-csv";

export function ScheduleView() {
  return (
    <DataReady>
      <ScheduleInner />
    </DataReady>
  );
}

type Dialog =
  | { kind: "activity"; activity: Activity | null; phaseId: string }
  | { kind: "delete-activity"; activity: Activity }
  | { kind: "phase"; phase: Phase | null }
  | { kind: "delete-phase"; phase: Phase }
  | { kind: "clone" }
  | { kind: "import" }
  | null;

type SortKey = "order" | "start" | "finish" | "slip" | "progress" | "name";

const SORT_LABELS: Record<SortKey, string> = {
  order: "Programme order",
  start: "Planned start",
  finish: "Finish (actual / projected)",
  slip: "Most delayed first",
  progress: "Least progress first",
  name: "Name A–Z",
};

function ScheduleInner() {
  const projectId = useSession((s) => s.currentProjectId) ?? "";
  const actor = useCurrentUser();
  const { can, canOnRecord, scope } = usePermissions();
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const members = useData((s) => s.members);
  const remarks = useData((s) => s.remarks);
  const attachments = useData((s) => s.attachments);
  const allActivities = useData((s) => s.activities);
  const panels = useActivityPanels();
  const today = todayISO();

  const [dialog, setDialog] = React.useState<Dialog>(null);
  const [payFor, setPayFor] = React.useState<string | null>(null);
  const [phaseFilter, setPhaseFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<DisplayStatus | "">("");
  const [vendorFilter, setVendorFilter] = React.useState("");
  const [tradeFilter, setTradeFilter] = React.useState<Trade | "">("");
  const [engineerFilter, setEngineerFilter] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("order");
  const [query, setQuery] = React.useState("");
  const [moveError, setMoveError] = React.useState<string | null>(null);

  const visible = React.useMemo(
    () =>
      allActivities.filter(
        (a) => a.projectId === projectId && canOnRecord("schedule", "view", ops.isOwnActivity(actor, a)),
      ),
    [allActivities, projectId, actor, canOnRecord],
  );

  const q = query.trim().toLowerCase();
  const filtered = visible.filter((a) => {
    if (phaseFilter && a.phaseId !== phaseFilter) return false;
    if (vendorFilter && (vendorFilter === "none" ? a.vendorId : a.vendorId !== vendorFilter)) return false;
    if (tradeFilter && a.trade !== tradeFilter) return false;
    if (engineerFilter && (engineerFilter === "none" ? a.engineerId : a.engineerId !== engineerFilter)) return false;
    if (statusFilter && displayStatus(a, today) !== statusFilter) return false;
    if (q && !a.name.toLowerCase().includes(q)) return false;
    return true;
  });

  const sorter = (x: Activity, y: Activity) => {
    switch (sort) {
      case "start":
        return x.plannedStart.localeCompare(y.plannedStart) || x.order - y.order;
      case "finish":
        return (x.actualEnd ?? projectedEnd(x, today)).localeCompare(y.actualEnd ?? projectedEnd(y, today));
      case "slip":
        return slipDays(y, today) - slipDays(x, today);
      case "progress":
        return x.progress - y.progress || x.plannedStart.localeCompare(y.plannedStart);
      case "name":
        return x.name.localeCompare(y.name);
      default:
        return x.order - y.order || x.plannedStart.localeCompare(y.plannedStart);
    }
  };

  const projectPhases = phases.filter((p) => p.projectId === projectId).sort((a, b) => a.order - b.order);
  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "—";
  const engineers = members.filter((m) => m.role === "site_engineer" || m.role === "pm");
  const remarkCount = (id: string) => remarks.filter((r) => r.activityId === id).length;
  const photoCount = (id: string) => attachments.filter((p) => p.activityId === id).length;
  const delayedCount = visible.filter((a) => displayStatus(a, today) === "delayed").length;
  const completedCount = visible.filter((a) => a.status === "completed").length;
  const finish = projectedFinish(visible, today);

  const canCreate = can("schedule", "create");
  const canEditAll = can("schedule", "edit") && canCreate;
  const canDelete = can("schedule", "delete");
  const ownOnly = scope("schedule", "view") === "own";
  const defaultPhaseId = phaseFilter || projectPhases[0]?.id || "";
  const anyFilter = !!(q || statusFilter || vendorFilter || tradeFilter || engineerFilter);
  const canReorder = canEditAll && sort === "order" && !anyFilter;

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("");
    setVendorFilter("");
    setTradeFilter("");
    setEngineerFilter("");
    setPhaseFilter("");
  };

  async function move(a: Activity, dir: -1 | 1) {
    const r = await moveActivity(a.id, dir);
    setMoveError(r.ok ? null : r.error);
  }

  const rowActions = (a: Activity, index: number, count: number) => {
    const own = ops.isOwnActivity(actor, a);
    const editable = canOnRecord("schedule", "edit", own);
    const notes = remarkCount(a.id);
    return (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="ghost" onClick={() => panels.remarks(a)} aria-label={`Remarks for ${a.name}`}>
          <MessageSquare aria-hidden />
          {notes > 0 ? <span className="tabular-nums">{notes}</span> : null}
        </Button>
        {editable && !canCreate ? (
          <Button size="sm" variant="outline" onClick={() => panels.edit(a)}>
            <TrendingUp aria-hidden /> Update
          </Button>
        ) : null}
        {canCreate ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={`Options for ${a.name}`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => panels.open(a.id)}>
                <PanelRightOpen /> Details
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog({ kind: "activity", activity: a, phaseId: a.phaseId })}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => panels.remarks(a)}>
                <MessageSquare /> Remarks
              </DropdownMenuItem>
              {can("payments", "create") ? (
                <DropdownMenuItem onSelect={() => setPayFor(a.id)}>
                  <IndianRupee /> Link to payment schedule
                </DropdownMenuItem>
              ) : null}
              {canReorder ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={index === 0} onSelect={() => void move(a, -1)}>
                    <ArrowUp /> Move up
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={index === count - 1} onSelect={() => void move(a, 1)}>
                    <ArrowDown /> Move down
                  </DropdownMenuItem>
                </>
              ) : null}
              {canDelete ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ kind: "delete-activity", activity: a })}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Activities"
        description={
          ownOnly
            ? "Activities assigned to you. Tap one to update progress, add photos or log a remark."
            : "Phases, activities, progress and remarks for the approved programme."
        }
        actions={
          <>
            <Button variant="outline" onClick={() => downloadScheduleCsv(filtered)} disabled={filtered.length === 0}>
              <Download aria-hidden /> Export
            </Button>
            {canCreate ? (
              <>
                <Button variant="outline" onClick={() => setDialog({ kind: "import" })}>
                  <Upload aria-hidden /> Import
                </Button>
                <Button variant="outline" onClick={() => setDialog({ kind: "clone" })} disabled={projectPhases.length < 2}>
                  <Copy aria-hidden /> Copy floor
                </Button>
                <Button variant="outline" onClick={() => setDialog({ kind: "phase", phase: null })}>
                  <Plus aria-hidden /> Phase
                </Button>
                <Button
                  onClick={() => setDialog({ kind: "activity", activity: null, phaseId: defaultPhaseId })}
                  disabled={projectPhases.length === 0}
                >
                  <Plus aria-hidden /> Activity
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Activities" value={visible.length} />
        <Stat label="Overall complete" value={`${weightedProgress(visible)}%`} />
        <Stat label="Completed" value={completedCount} />
        <Stat label="Delayed" value={delayedCount} tone={delayedCount > 0 ? "bad" : undefined} />
        <Stat label="Projected finish" value={finish ? formatDate(finish) : "—"} className="col-span-2 lg:col-span-1" />
      </div>

      <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <div className="relative sm:col-span-2 lg:col-span-1 xl:col-span-1">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
          <Input placeholder="Search activities" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" aria-label="Search activities" />
        </div>
        <NativeSelect value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)} aria-label="Filter by phase">
          <option value="">All phases</option>
          {projectPhases.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as DisplayStatus | "")} aria-label="Filter by status">
          <option value="">All statuses</option>
          {(Object.keys(DISPLAY_STATUS_LABELS) as DisplayStatus[]).map((s) => (
            <option key={s} value={s}>
              {DISPLAY_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={tradeFilter} onChange={(e) => setTradeFilter(e.target.value as Trade | "")} aria-label="Filter by trade">
          <option value="">All trades</option>
          {TRADES.map((t) => (
            <option key={t} value={t}>
              {TRADE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} aria-label="Filter by vendor">
          <option value="">All vendors</option>
          <option value="none">No vendor</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </NativeSelect>
        {!ownOnly ? (
          <NativeSelect value={engineerFilter} onChange={(e) => setEngineerFilter(e.target.value)} aria-label="Filter by site engineer">
            <option value="">All engineers</option>
            <option value="none">Unassigned</option>
            {engineers.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <NativeSelect value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort by">
          {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
            <option key={k} value={k}>
              Sort: {SORT_LABELS[k]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="text-muted-foreground mb-4 flex min-h-6 flex-wrap items-center gap-2 text-xs">
        <span>
          Showing {filtered.length} of {visible.length}
        </span>
        {anyFilter || phaseFilter ? (
          <button className="text-primary underline-offset-2 hover:underline" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
        {moveError ? <span className="text-destructive">{moveError}</span> : null}
      </div>

      {projectPhases.length === 0 ? (
        <EmptyState
          text={canCreate ? "No programme yet. Add phases and activities, or import your schedule from a CSV." : "No phases yet."}
          action={canCreate ? () => setDialog({ kind: "phase", phase: null }) : undefined}
          actionLabel="Add the first phase"
          secondary={canCreate ? { label: "Import CSV", onClick: () => setDialog({ kind: "import" }) } : undefined}
        />
      ) : (
        <div className="space-y-4">
          {projectPhases
            .filter((p) => !phaseFilter || p.id === phaseFilter)
            .map((phase) => {
              const rows = filtered.filter((a) => a.phaseId === phase.id).sort(sorter);
              const phaseAll = visible.filter((a) => a.phaseId === phase.id);
              if (rows.length === 0 && (ownOnly || anyFilter)) return null;
              const phaseDelayed = phaseAll.filter((a) => displayStatus(a, today) === "delayed").length;
              return (
                <Card key={phase.id} className="gap-0 py-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3">
                    <h2 className="font-semibold">{phase.name}</h2>
                    <Badge variant="outline">{phaseAll.length} activities</Badge>
                    {phaseDelayed > 0 ? <Badge variant="destructive">{phaseDelayed} delayed</Badge> : null}
                    <ProgressBar value={weightedProgress(phaseAll)} />
                    <div className="ml-auto flex items-center gap-1">
                      {canCreate ? (
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "activity", activity: null, phaseId: phase.id })}>
                          <Plus aria-hidden /> Add
                        </Button>
                      ) : null}
                      {canEditAll ? (
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label={`${phase.name} options`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setDialog({ kind: "phase", phase })}>
                              <Pencil /> Rename phase
                            </DropdownMenuItem>
                            {canDelete ? (
                              <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ kind: "delete-phase", phase })}>
                                <Trash2 /> Delete phase
                              </DropdownMenuItem>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </div>
                  {rows.length === 0 ? (
                    <p className="text-muted-foreground px-4 py-6 text-sm">No activities in this phase.</p>
                  ) : (
                    <>
                      {/* Desktop table */}
                      <div className="hidden md:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="pl-4">Activity</TableHead>
                              <TableHead>Vendor</TableHead>
                              <TableHead>Planned</TableHead>
                              <TableHead>Actual / projected</TableHead>
                              <TableHead>Progress</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right" title="Finish vs current plan">
                                Slip
                              </TableHead>
                              <TableHead className="text-right" title="Finish vs original baseline">
                                vs base
                              </TableHead>
                              <TableHead className="pr-4 text-right">
                                <span className="sr-only">Actions</span>
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {rows.map((a, i) => {
                              const status = displayStatus(a, today);
                              const photos = photoCount(a.id);
                              return (
                                <TableRow key={a.id} className="cursor-pointer" onClick={() => panels.open(a.id)}>
                                  <TableCell className="max-w-[320px] pl-4 whitespace-normal">
                                    <button className="text-left font-medium underline-offset-2 hover:underline" onClick={() => panels.open(a.id)}>
                                      {a.name}
                                    </button>
                                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                                      <span>{TRADE_LABELS[a.trade]}</span>
                                      <span>· {durationDays(a.plannedStart, a.plannedEnd)}d</span>
                                      {photos > 0 ? (
                                        <span className="flex items-center gap-0.5">
                                          · <Camera className="size-3" aria-label="Photos" /> {photos}
                                        </span>
                                      ) : null}
                                    </div>
                                  </TableCell>
                                  <TableCell className="max-w-[180px] truncate">{vendorName(a.vendorId)}</TableCell>
                                  <TableCell className="tabular-nums">
                                    {formatDate(a.plannedStart)} → {formatDate(a.plannedEnd)}
                                  </TableCell>
                                  <TableCell className="tabular-nums">
                                    {a.actualStart ? (
                                      <>
                                        {formatDate(a.actualStart)} →{" "}
                                        {a.actualEnd ? formatDate(a.actualEnd) : <span className="text-muted-foreground italic">{formatDate(projectedEnd(a, today))}</span>}
                                      </>
                                    ) : (
                                      "—"
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <ProgressBar value={a.progress} />
                                  </TableCell>
                                  <TableCell>
                                    <StatusBadge status={status} />
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Days value={slipDays(a, today)} why={explainSlip(a, today, "plan")} />
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Days value={baselineSlipDays(a, today)} why={explainSlip(a, today, "baseline")} />
                                  </TableCell>
                                  <TableCell className="pr-4">{rowActions(a, i, rows.length)}</TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                      {/* Mobile cards */}
                      <ul className="divide-y md:hidden">
                        {rows.map((a, i) => {
                          const slip = slipDays(a, today);
                          return (
                            <li key={a.id} className="flex gap-2 px-4 py-3">
                              <button className="min-w-0 flex-1 space-y-1.5 text-left" onClick={() => panels.open(a.id)}>
                                <div className="font-medium">{a.name}</div>
                                <div className="text-muted-foreground text-xs">
                                  {vendorName(a.vendorId)} · {formatDate(a.plannedStart)} → {formatDate(a.plannedEnd)}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <StatusBadge status={displayStatus(a, today)} />
                                  <ProgressBar value={a.progress} />
                                  {slip > 0 ? (
                                    <span className="text-destructive text-xs font-medium" title={explainSlip(a, today, "plan").join("\n")}>
                                      +{slip}d
                                    </span>
                                  ) : null}
                                </div>
                              </button>
                              {rowActions(a, i, rows.length)}
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </Card>
              );
            })}
          {filtered.length === 0 && visible.length > 0 ? (
            <p className="text-muted-foreground text-center text-sm">No activities match these filters.</p>
          ) : null}
          {visible.length === 0 && ownOnly ? <EmptyState text="No activities are assigned to you yet." /> : null}
        </div>
      )}

      {panels.element}
      {payFor ? <ActivityMilestoneDialog activityId={payFor} onClose={() => setPayFor(null)} /> : null}
      <ActivityDialog
        open={dialog?.kind === "activity"}
        onOpenChange={(o) => !o && setDialog(null)}
        activity={dialog?.kind === "activity" ? dialog.activity : null}
        projectId={projectId}
        defaultPhaseId={dialog?.kind === "activity" ? dialog.phaseId : defaultPhaseId}
      />
      <PhaseDialog
        open={dialog?.kind === "phase"}
        onOpenChange={(o) => !o && setDialog(null)}
        phase={dialog?.kind === "phase" ? dialog.phase : null}
        projectId={projectId}
      />
      <CloneFloorDialog open={dialog?.kind === "clone"} onOpenChange={(o) => !o && setDialog(null)} projectId={projectId} />
      <ImportScheduleDialog open={dialog?.kind === "import"} onOpenChange={(o) => !o && setDialog(null)} />
      <ConfirmDialog
        open={dialog?.kind === "delete-activity"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Delete activity?"
        description={
          dialog?.kind === "delete-activity"
            ? `"${dialog.activity.name}" and its remarks will be removed. Activities that depend on it lose that link. This is recorded in the change log.`
            : ""
        }
        onConfirm={() => (dialog?.kind === "delete-activity" ? deleteActivity(dialog.activity.id) : { ok: true as const })}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete-phase"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Delete phase?"
        description={dialog?.kind === "delete-phase" ? `Delete "${dialog.phase.name}"? It must have no activities.` : ""}
        onConfirm={() => (dialog?.kind === "delete-phase" ? deletePhase(dialog.phase.id) : { ok: true as const })}
      />
    </>
  );
}

function Days({ value, why }: { value: number; why?: string[] }) {
  const text = value > 0 ? `+${value}d` : value < 0 ? `${value}d` : "0";
  return (
    <span
      className={`tabular-nums ${value > 0 ? "text-destructive font-medium" : value < 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}
      onClick={why && value !== 0 ? (e) => e.stopPropagation() : undefined}
    >
      {why && value !== 0 ? (
        <ExplainTip lines={why} label={value > 0 ? "Why late" : "Why early"}>
          {text}
        </ExplainTip>
      ) : (
        text
      )}
    </span>
  );
}

function Stat({ label, value, tone, className }: { label: string; value: React.ReactNode; tone?: "bad"; className?: string }) {
  return (
    <Card className={`gap-1 py-4 ${className ?? ""}`}>
      <CardContent>
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className={`text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>{value}</p>
      </CardContent>
    </Card>
  );
}

function EmptyState({
  text,
  action,
  actionLabel,
  secondary,
}: {
  text: string;
  action?: () => void;
  actionLabel?: string;
  secondary?: { label: string; onClick: () => void };
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-muted-foreground text-sm">{text}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {action && actionLabel ? (
            <Button onClick={action}>
              <Plus aria-hidden /> {actionLabel}
            </Button>
          ) : null}
          {secondary ? (
            <Button variant="outline" onClick={secondary.onClick}>
              <Upload aria-hidden /> {secondary.label}
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

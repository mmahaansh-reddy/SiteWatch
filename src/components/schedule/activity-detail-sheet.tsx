"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Clock, History, ImageOff, Link2, MessageSquare, Pencil, Trash2, TrendingUp } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ExplainTip } from "@/components/common/explain-tip";
import { ProgressBar, StatusBadge } from "@/components/common/status-badge";
import { PhotoSourceButtons } from "@/components/common/photo-source";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CoStatusBadge, signedDays, signedINR } from "@/components/change-orders/change-orders-view";
import { MilestoneStatusBadge, UtilBar } from "@/components/money/money-common";
import { useChangeOrders } from "@/data/change-orders";
import { useMoney } from "@/data/money";
import { actualByItem, budgetLine } from "@/domain/budget";
import { formatINR } from "@/lib/money";
import * as ops from "@/data/ops";
import {
  deleteActivityPhoto,
  loadActivityHistory,
  addRemark,
  signedPhotoUrls,
  updateActivity,
  uploadActivityPhoto,
  useData,
  type Attachment,
} from "@/data/store";
import { baselineSlipDays, displayStatus, explainSlip, projectedEnd, slipDays } from "@/domain/schedule";
import { REMARK_KIND_LABELS, STATUS_LABELS, TRADE_LABELS, type Activity, type ActivityStatus, type AuditEntry, type Remark } from "@/domain/types";
import { useChangeOrderData, useMoneyData } from "@/hooks/use-module-data";
import { usePermissions } from "@/hooks/use-permissions";
import { durationDays, formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { useCurrentUser } from "@/stores/session";

type Tab = "overview" | "photos" | "remarks";

/** Everything about one activity in one place (FR-1.10): dates & variance, links, photos, remarks, history. */
export function ActivityDetailSheet({
  activityId,
  onOpenChange,
  onSelect,
  onEdit,
}: {
  activityId: string | null;
  onOpenChange: (open: boolean) => void;
  onSelect: (id: string) => void;
  onEdit: (a: Activity) => void;
  onRemarks: (a: Activity) => void;
}) {
  const activity = useData((s) => s.activities.find((a) => a.id === activityId) ?? null);
  const [tab, setTab] = React.useState<Tab>("overview");
  React.useEffect(() => setTab("overview"), [activityId]);

  return (
    <Sheet open={!!activity} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        {activity ? (
          <Detail activity={activity} tab={tab} setTab={setTab} onSelect={onSelect} onEdit={onEdit} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Detail({
  activity: a,
  tab,
  setTab,
  onSelect,
  onEdit,
}: {
  activity: Activity;
  tab: Tab;
  setTab: (t: Tab) => void;
  onSelect: (id: string) => void;
  onEdit: (a: Activity) => void;
}) {
  const today = todayISO();
  const actor = useCurrentUser();
  const { can, canOnRecord, scope } = usePermissions();
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const members = useData((s) => s.members);
  const activities = useData((s) => s.activities);
  const remarks = useData((s) => s.remarks);
  const attachments = useData((s) => s.attachments);
  useChangeOrderData();
  const allOrders = useChangeOrders((s) => s.orders);
  const orders = allOrders.filter((o) => o.activityId === a.id || o.scheduleLines.some((l) => l.activityId === a.id));
  useMoneyData();
  const money = useMoney((s) => s);
  const threshold = useData((s) => s.projects[0]?.settings.budgetAlertPct ?? 90);
  const spend = actualByItem(money.invoices);
  const boqLines = money.boq.filter((b) => b.activityId === a.id).map((b) => budgetLine(b, spend.get(b.id) ?? 0, threshold));
  const triggered = money.milestones.filter((m) => m.triggerActivityId === a.id || (!!m.triggerPhaseId && m.triggerPhaseId === a.phaseId));
  const woVendor = (woId: string) => vendors.find((v) => v.id === money.workOrders.find((w) => w.id === woId)?.vendorId)?.name ?? "";

  const own = ops.isOwnActivity(actor, a);
  const editable = canOnRecord("schedule", "edit", own);
  const canManage = can("schedule", "create");
  const seesHistory = scope("schedule", "edit") === "all";

  const myRemarks = remarks.filter((r) => r.activityId === a.id).sort((x, y) => y.at.localeCompare(x.at));
  const myPhotos = attachments.filter((p) => p.activityId === a.id);
  const predecessor = activities.find((x) => x.id === a.predecessorId) ?? null;
  const successors = activities.filter((x) => x.predecessorId === a.id);

  const status = displayStatus(a, today);
  const slip = slipDays(a, today);
  const baseSlip = baselineSlipDays(a, today);
  const finish = a.actualEnd ?? projectedEnd(a, today);

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "photos", label: "Photos", count: myPhotos.length },
    { id: "remarks", label: "Remarks", count: myRemarks.length },
  ];

  return (
    <>
      <SheetHeader className="border-b pr-10">
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
          <span>{phases.find((p) => p.id === a.phaseId)?.name}</span>
          <span>·</span>
          <span>{TRADE_LABELS[a.trade]}</span>
        </div>
        <SheetTitle className="text-lg leading-snug">{a.name}</SheetTitle>
        <SheetDescription asChild>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={status} />
            <ProgressBar value={a.progress} />
          </div>
        </SheetDescription>
        {editable ? <QuickStatus activity={a} /> : null}
        <div className="flex flex-wrap gap-2 pt-2">
          {editable ? (
            <Button size="sm" onClick={() => onEdit(a)}>
              {canManage ? <Pencil aria-hidden /> : <TrendingUp aria-hidden />} {canManage ? "Edit" : "Update progress"}
            </Button>
          ) : null}
        </div>
      </SheetHeader>

      <div role="tablist" className="flex gap-1 border-b px-4">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium ${
              tab === t.id ? "border-primary text-foreground" : "text-muted-foreground hover:text-foreground border-transparent"
            }`}
          >
            {t.label}
            {t.count ? <span className="text-muted-foreground ml-1 tabular-nums">{t.count}</span> : null}
          </button>
        ))}
      </div>

      <div className="p-4">
        {tab === "overview" ? (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Fact label="Vendor" value={vendors.find((v) => v.id === a.vendorId)?.name ?? "—"} />
              <Fact label="Site engineer" value={members.find((m) => m.userId === a.engineerId)?.name ?? "—"} />
              <Fact label="Status (recorded)" value={STATUS_LABELS[a.status]} />
              <Fact label="Planned duration" value={`${durationDays(a.plannedStart, a.plannedEnd)} days`} />
            </dl>

            <div className="overflow-hidden rounded-md border text-sm">
              <table className="w-full">
                <thead className="bg-muted/50 text-muted-foreground text-xs">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium"></th>
                    <th className="px-3 py-2 text-left font-medium">Start</th>
                    <th className="px-3 py-2 text-left font-medium">Finish</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  <DateRow label="Baseline" start={a.baselineStart} end={a.baselineEnd} />
                  <DateRow label="Planned" start={a.plannedStart} end={a.plannedEnd} />
                  <DateRow
                    label={a.actualEnd ? "Actual" : a.actualStart ? "Actual / projected" : "Projected"}
                    start={a.actualStart}
                    end={finish}
                    endHint={a.actualEnd ? undefined : "projected"}
                  />
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Variance label="vs current plan" days={slip} why={explainSlip(a, today, "plan")} />
              <Variance label="vs baseline" days={baseSlip} why={explainSlip(a, today, "baseline")} />
            </div>

            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-medium">
                <Link2 className="size-4" aria-hidden /> Dependencies
              </h3>
              <LinkRow label="Starts after" items={predecessor ? [predecessor] : []} onSelect={onSelect} today={today} />
              <LinkRow label="Followed by" items={successors} onSelect={onSelect} today={today} />
            </div>

            <UpdateComposer activity={a} canPhoto={editable || canManage} />

            {boqLines.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Budget (BOQ lines)</h3>
                <ul className="divide-y rounded-md border text-sm">
                  {boqLines.map((l) => (
                    <li key={l.item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0 truncate">
                        <span className="text-muted-foreground tabular-nums">{l.item.code}</span> {l.item.description}
                      </span>
                      <span className="flex items-center gap-2 text-xs tabular-nums">
                        {formatINR(l.actual)} / {formatINR(l.budget)} <UtilBar value={l.utilisedPct} threshold={threshold} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {triggered.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Payments that fall due on completion</h3>
                <ul className="divide-y rounded-md border text-sm">
                  {triggered.map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <Link href="/payments" className="min-w-0 truncate underline-offset-2 hover:underline">
                        {m.label}
                        <span className="text-muted-foreground"> · {woVendor(m.workOrderId)}{m.triggerPhaseId ? " (whole phase)" : ""}</span>
                      </Link>
                      <span className="flex items-center gap-2 tabular-nums">
                        {formatINR(m.amount)} <MilestoneStatusBadge status={m.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {orders.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Change orders</h3>
                <ul className="divide-y rounded-md border text-sm">
                  {orders.map((o) => {
                    const line = o.scheduleLines.find((l) => l.activityId === a.id);
                    return (
                      <li key={o.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <Link href="/change-orders" className="min-w-0 truncate underline-offset-2 hover:underline">
                          <span className="text-muted-foreground tabular-nums">{o.number}</span> {o.title}
                        </Link>
                        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                          {line ? `finish ${signedDays(line.endShiftDays)}` : signedINR(o.costImpact)}
                        </span>
                        <CoStatusBadge status={o.status} />
                      </li>
                    );
                  })}
                </ul>
                {a.baselineEnd !== a.plannedEnd ? (
                  <p className="text-muted-foreground text-xs">
                    The plan differs from the baseline; the baseline is kept so variance isn&apos;t muddied by scope changes.
                  </p>
                ) : null}
              </div>
            ) : null}
            {seesHistory ? (
              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-medium">
                  <History className="size-4" aria-hidden /> History
                </h3>
                <HistoryList activityId={a.id} />
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === "photos" ? <Photos photos={myPhotos} canDelete={can("schedule", "delete")} /> : null}

        {tab === "remarks" ? (
          myRemarks.length === 0 ? (
            <p className="text-muted-foreground text-sm">No remarks yet.</p>
          ) : (
            <ul className="space-y-4">
              {myRemarks.map((r) => (
                <li key={r.id} className="space-y-1 border-b pb-3 last:border-0">
                  <p className="text-sm whitespace-pre-wrap">{r.text}</p>
                  <p className="text-muted-foreground text-xs tabular-nums">{formatDateTime(r.at)}</p>
                </li>
              ))}
            </ul>
          )
        ) : null}

      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function DateRow({ label, start, end, endHint }: { label: string; start: string | null; end: string | null; endHint?: string }) {
  return (
    <tr className="border-t">
      <td className="text-muted-foreground px-3 py-2 text-xs">{label}</td>
      <td className="px-3 py-2">{formatDate(start)}</td>
      <td className="px-3 py-2">
        {formatDate(end)}
        {endHint && end ? <span className="text-muted-foreground ml-1 text-xs">({endHint})</span> : null}
      </td>
    </tr>
  );
}

function Variance({ label, days, why }: { label: string; days: number; why: string[] }) {
  const tone = days > 0 ? "text-destructive" : days < 0 ? "text-emerald-600 dark:text-emerald-400" : "";
  const text = days > 0 ? `${days} days late` : days < 0 ? `${-days} days early` : "On time";
  return (
    <div className="rounded-md border px-3 py-2">
      <p className="text-muted-foreground text-xs">Finish {label}</p>
      <p className={`text-lg font-semibold tabular-nums ${tone}`}>
        <ExplainTip lines={why} label={`Finish ${label}`}>
          {text}
        </ExplainTip>
      </p>
    </div>
  );
}

function LinkRow({
  label,
  items,
  onSelect,
  today,
}: {
  label: string;
  items: Activity[];
  onSelect: (id: string) => void;
  today: string;
}) {
  return (
    <div className="flex flex-wrap items-start gap-2 text-sm">
      <span className="text-muted-foreground w-24 shrink-0 pt-0.5 text-xs">{label}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {items.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          items.map((x) => (
            <button
              key={x.id}
              onClick={() => onSelect(x.id)}
              className="hover:bg-muted flex items-center gap-2 rounded px-1 py-0.5 text-left"
            >
              <ArrowRight className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
              <span className="truncate underline-offset-2 hover:underline">{x.name}</span>
              <StatusBadge status={displayStatus(x, today)} />
            </button>
          ))
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── photos ───────────────────────────── */

function Photos({ photos, canDelete }: { photos: Attachment[]; canDelete: boolean }) {
  const [urls, setUrls] = React.useState<Record<string, string>>({});
  const [viewing, setViewing] = React.useState<Attachment | null>(null);
  const [deleting, setDeleting] = React.useState<Attachment | null>(null);

  const paths = photos.filter((p) => !p.pending && !urls[p.storagePath]).map((p) => p.storagePath);
  const key = paths.join("|");
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    void signedPhotoUrls(key.split("|")).then((u) => live && setUrls((prev) => ({ ...prev, ...u })));
    return () => {
      live = false;
    };
  }, [key]);

  const src = (p: Attachment) => p.localUrl ?? urls[p.storagePath];

  return (
    <div className="space-y-3">

      {photos.length === 0 ? (
        <div className="text-muted-foreground flex flex-col items-center gap-2 rounded-md border border-dashed py-10 text-sm">
          <ImageOff className="size-6" aria-hidden />
          No photos yet — add them with an update on the Overview tab.
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.map((p) => (
            <li key={p.id} className="group bg-muted relative aspect-square overflow-hidden rounded-md">
              {src(p) ? (
                <button className="size-full" onClick={() => setViewing(p)} aria-label={`Open photo ${p.fileName ?? ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed private URLs */}
                  <img src={src(p)} alt={p.caption ?? p.fileName ?? "Progress photo"} className="size-full object-cover" loading="lazy" />
                </button>
              ) : (
                <div className="text-muted-foreground flex size-full items-center justify-center text-xs">Loading…</div>
              )}
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-1.5 py-1 text-[11px] text-white">
                <span className="flex items-center gap-1">
                  {p.pending ? <Clock className="size-3" aria-hidden /> : null}
                  {p.pending ? "Waiting to upload" : formatDateTime(p.createdAt)}
                </span>
                {canDelete && !p.pending ? (
                  <button onClick={() => setDeleting(p)} aria-label="Delete photo" className="opacity-80 hover:opacity-100">
                    <Trash2 className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent side="bottom" className="h-[90dvh] bg-black p-2">
          <SheetHeader className="sr-only">
            <SheetTitle>Photo</SheetTitle>
            <SheetDescription>{viewing?.fileName}</SheetDescription>
          </SheetHeader>
          {viewing && src(viewing) ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed private URLs
            <img src={src(viewing)} alt={viewing.caption ?? "Progress photo"} className="mx-auto h-full max-w-full object-contain" />
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete photo?"
        description="The photo is removed for everyone. This is recorded in the change log."
        onConfirm={() => (deleting ? deleteActivityPhoto(deleting.id) : { ok: true as const })}
      />
    </div>
  );
}

/* ───────────────────────────── post an update ───────────────────────────── */

/** Write a remark and/or add photos right in the panel — one Post for both. */
function UpdateComposer({ activity, canPhoto }: { activity: Activity; canPhoto: boolean }) {
  const [text, setText] = React.useState("");
  const [kind, setKind] = React.useState<Remark["kind"]>("note");
  const [files, setFiles] = React.useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  React.useEffect(() => {
    setText("");
    setKind("note");
    setFiles((f) => {
      f.forEach((x) => URL.revokeObjectURL(x.url));
      return [];
    });
    setMsg(null);
  }, [activity.id]);

  function addFiles(list: File[]) {
    setMsg(null);
    setFiles((f) => [...f, ...list.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  }
  function removeFile(i: number) {
    setFiles((f) => {
      URL.revokeObjectURL(f[i]!.url);
      return f.filter((_, k) => k !== i);
    });
  }

  async function post() {
    if (!text.trim() && files.length === 0) {
      setMsg({ tone: "err", text: "Write something or add a photo." });
      return;
    }
    setBusy(true);
    setMsg(null);
    let queued = 0;
    let uploaded = 0;
    for (const f of files) {
      const r = await uploadActivityPhoto(activity.id, f.file);
      if (!r.ok) {
        setBusy(false);
        setFiles((all) => all.slice(uploaded));
        setMsg({ tone: "err", text: r.error });
        return;
      }
      uploaded++;
      if (r.queued) queued++;
    }
    if (text.trim()) {
      const r = await addRemark({ activityId: activity.id, text, kind });
      if (!r.ok) {
        setBusy(false);
        setFiles([]);
        setMsg({ tone: "err", text: r.error });
        return;
      }
    }
    files.forEach((f) => URL.revokeObjectURL(f.url));
    setFiles([]);
    setText("");
    setKind("note");
    setBusy(false);
    setMsg({
      tone: "ok",
      text: queued ? `Posted. ${queued} photo(s) will upload when you're back online.` : "Posted.",
    });
  }

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        <MessageSquare className="size-4" aria-hidden /> Post an update
      </h3>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setMsg(null);
        }}
        rows={3}
        placeholder="What happened on site? e.g. Shuttering done for 6 columns; concrete tomorrow."
        className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
        aria-label="Update text"
      />
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={f.url} className="relative size-16">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
              <img src={f.url} alt="" className="size-full rounded-md object-cover" />
              <button
                type="button"
                onClick={() => removeFile(i)}
                className="bg-background absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border text-xs shadow-sm"
                aria-label="Remove photo"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {canPhoto ? <PhotoSourceButtons onFiles={addFiles} busy={busy} /> : null}
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as Remark["kind"])}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          aria-label="Type of remark"
        >
          {(Object.keys(REMARK_KIND_LABELS) as Remark["kind"][]).map((k) => (
            <option key={k} value={k}>
              {REMARK_KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <Button className="ml-auto" disabled={busy || (!text.trim() && files.length === 0)} onClick={post}>
          {busy ? "Posting…" : "Post"}
        </Button>
      </div>
      {msg ? <p className={`text-xs ${msg.tone === "ok" ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p> : null}
    </div>
  );
}

/* ───────────────────────────── history ───────────────────────────── */

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  trade: "Trade",
  phase_id: "Phase",
  planned_start: "Planned start",
  planned_end: "Planned finish",
  baseline_start: "Baseline start",
  baseline_end: "Baseline finish",
  actual_start: "Actual start",
  actual_end: "Actual finish",
  progress: "Progress",
  status: "Status",
  predecessor_id: "Predecessor",
  vendor_id: "Vendor",
  engineer_id: "Site engineer",
  sort_order: "Order",
};

function HistoryList({ activityId }: { activityId: string }) {
  const [state, setState] = React.useState<{ loading: boolean; error: string | null; entries: AuditEntry[] }>({
    loading: true,
    error: null,
    entries: [],
  });
  const activities = useData((s) => s.activities);
  const vendors = useData((s) => s.vendors);
  const members = useData((s) => s.members);
  const phases = useData((s) => s.phases);
  const stamp = useData((s) => s.activities.find((a) => a.id === activityId));

  React.useEffect(() => {
    let live = true;
    void loadActivityHistory(activityId).then((r) => live && setState({ loading: false, error: r.ok ? null : r.error, entries: r.entries }));
    return () => {
      live = false;
    };
  }, [activityId, stamp]);

  const show = (field: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—";
    const s = String(v);
    if (field === "vendor_id") return vendors.find((x) => x.id === s)?.name ?? "—";
    if (field === "engineer_id") return members.find((x) => x.userId === s)?.name ?? "—";
    if (field === "predecessor_id") return activities.find((x) => x.id === s)?.name ?? "—";
    if (field === "phase_id") return phases.find((x) => x.id === s)?.name ?? "—";
    if (field === "progress") return `${s}%`;
    if (field === "status") return STATUS_LABELS[s as Activity["status"]] ?? s;
    if (field === "trade") return TRADE_LABELS[s as Activity["trade"]] ?? s;
    if (/_(start|end)$/.test(field)) return formatDate(s);
    return s;
  };

  if (state.loading) return <p className="text-muted-foreground text-sm">Loading history…</p>;
  if (state.error) return <p className="text-destructive text-sm">{state.error}</p>;
  if (state.entries.length === 0) return <p className="text-muted-foreground text-sm">No changes recorded yet.</p>;

  return (
    <ol className="relative space-y-4 border-l pl-4">
      {state.entries.map((e) => {
        const changes = e.changes.filter((c) => FIELD_LABELS[c.field]);
        return (
          <li key={e.id} className="relative">
            <span className="bg-primary absolute top-1.5 -left-[21px] size-2.5 rounded-full" aria-hidden />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <History className="text-muted-foreground size-3.5" aria-hidden />
              <span className="font-medium">{e.userName}</span>
              <span className="text-muted-foreground">
                {e.action === "create" ? "created this activity" : e.action === "delete" ? "deleted" : "changed"}
              </span>
              <span className="text-muted-foreground">· {formatDateTime(e.at)}</span>
            </div>
            {e.action === "update" && changes.length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-sm">
                {changes.map((c) => (
                  <li key={c.field}>
                    <span className="text-muted-foreground">{FIELD_LABELS[c.field]}:</span>{" "}
                    <span className="line-through opacity-60">{show(c.field, c.from)}</span> → <span className="font-medium">{show(c.field, c.to)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Update status, % complete and the actual start / finish dates right in the activity panel.
 * Completed = 100 % with a finish date; Not started = 0 % with no dates; In progress / On hold keep
 * the % entered and a start date (no finish).
 */
function QuickStatus({ activity: a }: { activity: Activity }) {
  const today = todayISO();
  const [status, setStatus] = React.useState<ActivityStatus>(a.status);
  const [pct, setPct] = React.useState(String(a.progress));
  const [start, setStart] = React.useState(a.actualStart ?? "");
  const [end, setEnd] = React.useState(a.actualEnd ?? "");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Follow the activity when it changes elsewhere (or another activity is opened).
  React.useEffect(() => {
    setStatus(a.status);
    setPct(String(a.progress));
    setStart(a.actualStart ?? "");
    setEnd(a.actualEnd ?? "");
    setMsg(null);
  }, [a.id, a.status, a.progress, a.actualStart, a.actualEnd]);

  function applyStatus(next: ActivityStatus) {
    setStatus(next);
    if (next === "completed") {
      setPct("100");
      setStart((v) => v || a.actualStart || (a.plannedStart <= today ? a.plannedStart : today));
      setEnd((v) => v || (a.plannedEnd <= today ? a.plannedEnd : today));
    } else if (next === "not_started") {
      setPct("0");
      setStart("");
      setEnd("");
    } else {
      setEnd("");
      setStart((v) => v || a.actualStart || today);
      if (Number(pct) >= 100) setPct("90");
    }
  }

  function chooseStatus(next: ActivityStatus) {
    setMsg(null);
    applyStatus(next);
  }

  function choosePct(v: string) {
    setPct(v);
    setMsg(null);
    const n = Number(v);
    if (v === "" || !Number.isFinite(n)) return;
    if (n >= 100) applyStatus("completed");
    else if (status === "completed" || (status === "not_started" && n > 0)) {
      setStatus("in_progress");
      setEnd("");
      setStart((s0) => s0 || a.actualStart || today);
    }
  }

  const n = Number(pct);
  const changed =
    status !== a.status || n !== a.progress || (start || null) !== a.actualStart || (end || null) !== a.actualEnd;

  async function save() {
    if (pct === "" || !Number.isFinite(n) || n < 0 || n > 100) {
      setMsg({ tone: "err", text: "Enter a % between 0 and 100." });
      return;
    }
    if (status === "in_progress" && n >= 100) {
      setMsg({ tone: "err", text: "100% is Completed — choose Completed, or a lower %." });
      return;
    }
    if (status !== "not_started" && !start) {
      setMsg({ tone: "err", text: "Enter the actual start date." });
      return;
    }
    if (status === "completed" && !end) {
      setMsg({ tone: "err", text: "Enter the actual finish date." });
      return;
    }
    if (start > today || end > today) {
      setMsg({ tone: "err", text: "Actual dates can't be in the future." });
      return;
    }
    if (start && end && end < start) {
      setMsg({ tone: "err", text: "The finish can't be before the start." });
      return;
    }
    const patch =
      status === "completed"
        ? { progress: 100, status, actualStart: start, actualEnd: end }
        : status === "not_started"
          ? { progress: 0, status, actualStart: null, actualEnd: null }
          : { progress: Math.round(n), status, actualStart: start, actualEnd: null };
    setBusy(true);
    const r = await updateActivity(a.id, patch);
    setBusy(false);
    setMsg(r.ok ? { tone: "ok", text: "Saved." } : { tone: "err", text: r.error });
  }

  const field = "border-input bg-background h-9 rounded-md border px-2 text-sm";
  return (
    <div className="bg-muted/40 mt-2 space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-medium">
          Status
          <select value={status} onChange={(e) => chooseStatus(e.target.value as ActivityStatus)} className={field} aria-label="Status">
            {(["not_started", "in_progress", "on_hold", "completed"] as ActivityStatus[]).map((s0) => (
              <option key={s0} value={s0}>
                {STATUS_LABELS[s0]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium">
          % complete
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={5}
            value={pct}
            onChange={(e) => choosePct(e.target.value)}
            className={`${field} w-20 tabular-nums`}
            aria-label="Percent complete"
          />
        </label>
        <div className="flex gap-1">
          {[25, 50, 75, 100].map((v) => (
            <Button key={v} type="button" size="sm" variant="outline" className="h-9 px-2 tabular-nums" onClick={() => choosePct(String(v))}>
              {v}%
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {status !== "not_started" ? (
          <label className="grid gap-1 text-xs font-medium">
            Actual start
            <input
              type="date"
              max={end || today}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setMsg(null);
              }}
              className={field}
              aria-label="Actual start"
            />
          </label>
        ) : null}
        {status === "completed" ? (
          <label className="grid gap-1 text-xs font-medium">
            Actual finish
            <input
              type="date"
              min={start || undefined}
              max={today}
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setMsg(null);
              }}
              className={field}
              aria-label="Actual finish"
            />
          </label>
        ) : null}
        <Button size="sm" className="ml-auto h-9" disabled={!changed || busy} onClick={save}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
      {msg ? <p className={`text-xs ${msg.tone === "ok" ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p> : null}
    </div>
  );
}

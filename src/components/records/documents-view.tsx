"use client";

import * as React from "react";
import { BellRing, Download, ExternalLink, FileText, History, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { Field, FormError } from "@/components/common/field";
import { TabBar, useHashTab } from "@/components/common/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { Tile } from "@/components/money/money-common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  addDocumentVersion,
  createDocument,
  deleteDocument,
  deletePermit,
  documentUrl,
  savePermit,
  setPermitReminderDays,
  updateDocument,
  useRecords,
} from "@/data/documents";
import { useData } from "@/data/store";
import {
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  effectiveStatus,
  formatBytes,
  PERMIT_STATUSES,
  PERMIT_STATUS_LABELS,
  PERMIT_SUGGESTIONS,
  permitExpiry,
  searchDocuments,
  type DocCategory,
  type DocumentInput,
  type Permit,
  type PermitInput,
  type PermitStatus,
  type ProjectDocument,
} from "@/domain/records";
import { usePermissions } from "@/hooks/use-permissions";
import { useRecordsData } from "@/hooks/use-module-data";
import { formatDate, formatDateTime, todayISO } from "@/lib/dates";

const TABS = ["permits", "documents"] as const;

export function DocumentsView() {
  return (
    <DataReady>
      <DocumentsInner />
    </DataReady>
  );
}

function DocumentsInner() {
  const status = useRecordsData();
  const error = useRecords((s) => s.error);
  const permits = useRecords((s) => s.permits);
  const documents = useRecords((s) => s.documents);
  const lead = useRecords((s) => s.permitReminderDays);
  const { can, scope } = usePermissions();
  const seesPermits = scope("documents", "view") === "all";
  const canManage = can("documents", "create");
  const [tab, setTab] = useHashTab(TABS, seesPermits ? "permits" : "documents");
  const [permitDialog, setPermitDialog] = React.useState<{ permit: Permit | null } | null>(null);
  const [docDialog, setDocDialog] = React.useState<{ doc: ProjectDocument | null } | null>(null);
  const today = todayISO();

  const states = permits.map((p) => permitExpiry({ ...p, status: effectiveStatus(p, today) }, today, lead));
  const expiring = states.filter((s) => s.kind === "expiring").length;
  const expired = permits.filter((p) => effectiveStatus(p, today) === "expired").length;
  const pending = permits.filter((p) => p.status === "applied").length;
  const shownTab = seesPermits ? tab : "documents";

  return (
    <>
      <PageHeader
        title="Permits & documents"
        description="Permit register with expiry reminders, and the project's document archive — drawings, contracts, certificates and vendor papers, with every version kept."
        actions={
          canManage ? (
            shownTab === "permits" ? (
              <Button onClick={() => setPermitDialog({ permit: null })}>
                <Plus aria-hidden /> Permit
              </Button>
            ) : (
              <Button onClick={() => setDocDialog({ doc: null })}>
                <Upload aria-hidden /> Upload document
              </Button>
            )
          ) : null
        }
      />
      {status === "error" ? <p className="text-destructive mb-4 text-sm">{error}</p> : null}

      {seesPermits ? (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Permits on record" value={permits.length} hint={`${pending} awaiting approval`} />
          <Tile label={`Expiring within lead time`} value={expiring} hint={`Reminders start ${lead} days before`} tone={expiring ? "warn" : undefined} />
          <Tile label="Expired" value={expired} hint="Renew or update the validity" tone={expired ? "bad" : undefined} />
          <Tile label="Documents" value={documents.length} hint={`${documents.reduce((s, d) => s + d.versions.length, 0)} file versions`} />
        </div>
      ) : null}

      {seesPermits ? (
        <TabBar
          tabs={[
            { id: "permits", label: "Permits & approvals", count: expiring + expired, alert: expiring + expired > 0 },
            { id: "documents", label: "Document archive", count: documents.length },
          ]}
          value={shownTab}
          onChange={setTab}
        />
      ) : null}

      {status === "loading" && documents.length === 0 && permits.length === 0 ? (
        <div className="bg-muted h-64 animate-pulse rounded-xl" />
      ) : shownTab === "permits" ? (
        <PermitsTab onEdit={(p) => setPermitDialog({ permit: p })} />
      ) : (
        <DocumentsTab onEdit={(d) => setDocDialog({ doc: d })} />
      )}

      <PermitDialog open={!!permitDialog} permit={permitDialog?.permit ?? null} onOpenChange={(o) => !o && setPermitDialog(null)} />
      <DocumentDialog open={!!docDialog} doc={docDialog?.doc ?? null} onOpenChange={(o) => !o && setDocDialog(null)} />
    </>
  );
}

/* ───────────────────────────── shared bits ───────────────────────────── */

function PermitStatusBadge({ status }: { status: PermitStatus }) {
  const variant = status === "approved" ? "success" : status === "applied" ? "secondary" : status === "expired" ? "destructive" : "outline";
  return <Badge variant={variant}>{PERMIT_STATUS_LABELS[status]}</Badge>;
}

async function openFile(path: string, download?: string) {
  // Open the tab synchronously (pop-up blockers), then point it at the signed URL.
  const w = download ? null : window.open("about:blank", "_blank");
  const url = await documentUrl(path, download);
  if (!url) {
    w?.close();
    return;
  }
  if (w) w.location.href = url;
  else window.location.href = url;
}

/* ───────────────────────────── permits (FR-13.1–13.3) ───────────────────────────── */

function PermitsTab({ onEdit }: { onEdit: (p: Permit) => void }) {
  const permits = useRecords((s) => s.permits);
  const documents = useRecords((s) => s.documents);
  const lead = useRecords((s) => s.permitReminderDays);
  const { can } = usePermissions();
  const canManage = can("documents", "create");
  const [statusFilter, setStatusFilter] = React.useState<PermitStatus | "">("");
  const [deleting, setDeleting] = React.useState<Permit | null>(null);
  const [leadOpen, setLeadOpen] = React.useState(false);
  const today = todayISO();

  const rows = permits
    .map((p) => ({ p, status: effectiveStatus(p, today), expiry: permitExpiry({ ...p, status: effectiveStatus(p, today) }, today, lead) }))
    .filter((r) => !statusFilter || r.status === statusFilter)
    .sort((a, b) => {
      const rank = (r: typeof a) => (r.expiry.kind === "expired" ? 0 : r.expiry.kind === "expiring" ? 1 : r.status === "applied" ? 2 : 3);
      return rank(a) - rank(b) || (a.p.validUntil ?? "9999").localeCompare(b.p.validUntil ?? "9999");
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as PermitStatus | "")} className="w-44">
          <option value="">All statuses</option>
          {PERMIT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PERMIT_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
        <span className="text-muted-foreground ml-auto flex items-center gap-1.5 text-xs">
          <BellRing className="size-3.5" aria-hidden /> PM &amp; Admin are reminded {lead} days before expiry (unless a permit sets its own)
          {canManage ? (
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setLeadOpen(true)}>
              Change
            </Button>
          ) : null}
        </span>
      </div>

      {permits.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">
          No permits yet. {canManage ? "Add building permission, fire NOC, labour licence and other approvals to track their validity." : ""}
        </Card>
      ) : (
        <Card className="gap-0 overflow-x-auto py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Permit</TableHead>
                <TableHead>Authority</TableHead>
                <TableHead>Applied</TableHead>
                <TableHead>Approved</TableHead>
                <TableHead>Valid until</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Certificate</TableHead>
                {canManage ? <TableHead className="w-10" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ p, status, expiry }) => {
                const doc = documents.find((d) => d.id === p.documentId);
                return (
                  <TableRow key={p.id}>
                    <TableCell className="min-w-48">
                      <p className="font-medium">{p.permitType}</p>
                      {p.referenceNumber ? <p className="text-muted-foreground text-xs">Ref {p.referenceNumber}</p> : null}
                    </TableCell>
                    <TableCell>{p.issuingAuthority}</TableCell>
                    <TableCell className="tabular-nums">{formatDate(p.appliedOn)}</TableCell>
                    <TableCell className="tabular-nums">{formatDate(p.approvedOn)}</TableCell>
                    <TableCell className="tabular-nums">
                      {formatDate(p.validUntil)}
                      {expiry.kind === "expiring" ? (
                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          {expiry.daysLeft === 0 ? "Expires today" : `${expiry.daysLeft} day${expiry.daysLeft === 1 ? "" : "s"} left`}
                        </p>
                      ) : expiry.kind === "expired" ? (
                        <p className="text-destructive text-xs font-medium">Expired {expiry.daysAgo} day{expiry.daysAgo === 1 ? "" : "s"} ago</p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <PermitStatusBadge status={status} />
                    </TableCell>
                    <TableCell>
                      {doc && doc.versions[0] ? (
                        <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => void openFile(doc.versions[0]!.storagePath)}>
                          <FileText aria-hidden /> v{doc.currentVersion}
                        </Button>
                      ) : (
                        <span className="text-muted-foreground text-xs">Not uploaded</span>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Actions for ${p.permitType}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => onEdit(p)}>
                              <Pencil /> Edit / upload certificate
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(p)}>
                              <Trash2 /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete permit?"
        description={deleting ? `"${deleting.permitType}" will be removed from the register. Its certificate stays in the document archive.` : ""}
        onConfirm={() => (deleting ? deletePermit(deleting.id) : { ok: true as const })}
      />
      <LeadTimeDialog open={leadOpen} onOpenChange={setLeadOpen} />
    </div>
  );
}

const EMPTY_PERMIT: PermitInput = {
  permitType: "",
  issuingAuthority: "",
  referenceNumber: "",
  appliedOn: "",
  approvedOn: "",
  validUntil: "",
  status: "applied",
  reminderDays: "",
  notes: "",
};

function PermitDialog({ open, permit, onOpenChange }: { open: boolean; permit: Permit | null; onOpenChange: (o: boolean) => void }) {
  const lead = useRecords((s) => s.permitReminderDays);
  const documents = useRecords((s) => s.documents);
  const [f, setF] = React.useState<PermitInput>(EMPTY_PERMIT);
  const [file, setFile] = React.useState<File | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    setError(null);
    setFile(null);
    setF(
      permit
        ? {
            permitType: permit.permitType,
            issuingAuthority: permit.issuingAuthority,
            referenceNumber: permit.referenceNumber,
            appliedOn: permit.appliedOn ?? "",
            approvedOn: permit.approvedOn ?? "",
            validUntil: permit.validUntil ?? "",
            status: permit.status,
            reminderDays: permit.reminderDays === null ? "" : String(permit.reminderDays),
            notes: permit.notes,
          }
        : EMPTY_PERMIT,
    );
  }, [open, permit]);

  const set = <K extends keyof PermitInput>(k: K, v: PermitInput[K]) => setF((s) => ({ ...s, [k]: v }));
  const doc = permit?.documentId ? documents.find((d) => d.id === permit.documentId) : null;

  async function save() {
    setBusy(true);
    const r = await savePermit(permit?.id ?? null, f, file);
    setBusy(false);
    if (r.ok) onOpenChange(false);
    else {
      setErrors(r.fieldErrors ?? {});
      setError(r.error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{permit ? "Edit permit" : "Add permit"}</DialogTitle>
          <DialogDescription>Track the approval and its validity. Upload the scanned certificate so it&apos;s always to hand.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Permit / approval" htmlFor="p-type" error={errors.permitType}>
            <Input id="p-type" list="permit-types" value={f.permitType} onChange={(e) => set("permitType", e.target.value)} placeholder="e.g. Fire NOC" />
            <datalist id="permit-types">
              {PERMIT_SUGGESTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Issuing authority" htmlFor="p-auth" error={errors.issuingAuthority}>
              <Input id="p-auth" value={f.issuingAuthority} onChange={(e) => set("issuingAuthority", e.target.value)} placeholder="e.g. BBMP, Fire Dept." />
            </Field>
            <Field label="Reference no. (optional)" htmlFor="p-ref">
              <Input id="p-ref" value={f.referenceNumber} onChange={(e) => set("referenceNumber", e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Applied on" htmlFor="p-app" error={errors.appliedOn}>
              <Input id="p-app" type="date" value={f.appliedOn} onChange={(e) => set("appliedOn", e.target.value)} />
            </Field>
            <Field label="Approved on" htmlFor="p-apr" error={errors.approvedOn}>
              <Input id="p-apr" type="date" value={f.approvedOn} onChange={(e) => set("approvedOn", e.target.value)} />
            </Field>
            <Field label="Valid until" htmlFor="p-val" error={errors.validUntil}>
              <Input id="p-val" type="date" value={f.validUntil} onChange={(e) => set("validUntil", e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status" htmlFor="p-st">
              <NativeSelect id="p-st" value={f.status} onChange={(e) => set("status", e.target.value as PermitStatus)}>
                {PERMIT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PERMIT_STATUS_LABELS[s]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Remind (days before expiry)" htmlFor="p-rem" error={errors.reminderDays} hint={`Empty = project default (${lead})`}>
              <Input id="p-rem" type="number" min={0} max={365} value={f.reminderDays} onChange={(e) => set("reminderDays", e.target.value)} placeholder={String(lead)} />
            </Field>
          </div>
          <Field
            label={doc ? `Certificate — upload a new version (now v${doc.currentVersion})` : "Certificate / scanned approval (optional)"}
            htmlFor="p-file"
            hint="PDF or photo, up to 50 MB. Earlier versions are kept."
          >
            <Input id="p-file" type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="Notes (optional)" htmlFor="p-notes">
            <Textarea id="p-notes" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? "Saving…" : permit ? "Save" : "Add permit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LeadTimeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const lead = useRecords((s) => s.permitReminderDays);
  const [v, setV] = React.useState(String(lead));
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setV(String(lead));
      setError(null);
    }
  }, [open, lead]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Expiry reminder lead time</DialogTitle>
          <DialogDescription>How many days before a permit expires should the PM and Admin be reminded? A permit can override this.</DialogDescription>
        </DialogHeader>
        <Field label="Days before expiry" htmlFor="lead">
          <Input id="lead" type="number" min={0} max={365} value={v} onChange={(e) => setV(e.target.value)} />
        </Field>
        <FormError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              const r = await setPermitReminderDays(Number(v));
              if (r.ok) onOpenChange(false);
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

/* ───────────────────────────── documents (FR-9.2, FR-13.4, FR-13.5) ───────────────────────────── */

function DocumentsTab({ onEdit }: { onEdit: (d: ProjectDocument) => void }) {
  const documents = useRecords((s) => s.documents);
  const vendors = useData((s) => s.vendors);
  const { can } = usePermissions();
  const canManage = can("documents", "create");
  const [q, setQ] = React.useState("");
  const [category, setCategory] = React.useState<DocCategory | "">("");
  const [vendor, setVendor] = React.useState("");
  const [open, setOpen] = React.useState<ProjectDocument | null>(null);
  const [deleting, setDeleting] = React.useState<ProjectDocument | null>(null);

  const vendorName = React.useCallback((id: string | null) => (id ? (vendors.find((v) => v.id === id)?.name ?? "Vendor") : ""), [vendors]);
  const rows = searchDocuments(documents, q, vendorName)
    .filter((d) => !category || d.category === category)
    .filter((d) => !vendor || (vendor === "project" ? !d.vendorId : d.vendorId === vendor))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const current = open ? (documents.find((d) => d.id === open.id) ?? null) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, tags, vendor, file name…" className="pl-8" aria-label="Search documents" />
        </div>
        <NativeSelect aria-label="Filter by type" value={category} onChange={(e) => setCategory(e.target.value as DocCategory | "")} className="w-48">
          <option value="">All types</option>
          {DOC_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {DOC_CATEGORY_LABELS[c]}
            </option>
          ))}
        </NativeSelect>
        {vendors.length > 0 ? (
          <NativeSelect aria-label="Filter by vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} className="w-48">
            <option value="">Project & vendors</option>
            <option value="project">Project-level only</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
      </div>

      {documents.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-10 text-center text-sm">
          No documents yet. {canManage ? "Upload approved drawings, contracts, compliance certificates and vendor licences / insurance." : ""}
        </Card>
      ) : rows.length === 0 ? (
        <Card className="text-muted-foreground border-dashed py-8 text-center text-sm">Nothing matches your search.</Card>
      ) : (
        <Card className="gap-0 overflow-x-auto py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead className="text-right">Version</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="min-w-56">
                    <button className="text-left font-medium underline-offset-2 hover:underline" onClick={() => setOpen(d)}>
                      {d.title}
                    </button>
                    {d.description ? <p className="text-muted-foreground line-clamp-1 text-xs">{d.description}</p> : null}
                    {d.tags.length ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {d.tags.map((t) => (
                          <Badge key={t} variant="outline" className="px-1.5 py-0 text-[10px]">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>{DOC_CATEGORY_LABELS[d.category]}</TableCell>
                  <TableCell>{d.vendorId ? vendorName(d.vendorId) : <span className="text-muted-foreground">Project</span>}</TableCell>
                  <TableCell className="text-right tabular-nums">v{d.currentVersion}</TableCell>
                  <TableCell className="text-muted-foreground text-xs tabular-nums">{d.versions[0] ? formatDateTime(d.versions[0].uploadedAt) : "—"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {d.versions[0] ? (
                        <Button variant="ghost" size="icon" aria-label={`Open ${d.title}`} title="Open" onClick={() => void openFile(d.versions[0]!.storagePath)}>
                          <ExternalLink />
                        </Button>
                      ) : null}
                      <Button variant="ghost" size="icon" aria-label={`Versions of ${d.title}`} title="Versions & details" onClick={() => setOpen(d)}>
                        <History />
                      </Button>
                      {canManage ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Actions for ${d.title}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => onEdit(d)}>
                              <Pencil /> Edit details
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setOpen(d)}>
                              <Upload /> Upload new version
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(d)}>
                              <Trash2 /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <VersionsSheet doc={current} onOpenChange={(o) => !o && setOpen(null)} vendorName={vendorName} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete document?"
        description={deleting ? `"${deleting.title}" and all ${deleting.versions.length} version(s) will be deleted for everyone. This can't be undone.` : ""}
        confirmLabel="Delete"
        onConfirm={() => (deleting ? deleteDocument(deleting.id) : { ok: true as const })}
      />
    </div>
  );
}

function VersionsSheet({
  doc,
  onOpenChange,
  vendorName,
}: {
  doc: ProjectDocument | null;
  onOpenChange: (o: boolean) => void;
  vendorName: (id: string | null) => string;
}) {
  const { can } = usePermissions();
  const canManage = can("documents", "create");
  const [file, setFile] = React.useState<File | null>(null);
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setFile(null);
    setNotes("");
    setMsg(null);
  }, [doc?.id]);

  async function upload() {
    if (!doc || !file) return;
    setBusy(true);
    const r = await addDocumentVersion(doc.id, file, notes);
    setBusy(false);
    if (r.ok) {
      setFile(null);
      setNotes("");
      if (inputRef.current) inputRef.current.value = "";
      setMsg({ tone: "ok", text: "New version uploaded. Earlier versions are kept below." });
    } else setMsg({ tone: "err", text: r.error });
  }

  return (
    <Sheet open={!!doc} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        {doc ? (
          <>
            <SheetHeader className="border-b">
              <p className="text-muted-foreground text-xs">
                {DOC_CATEGORY_LABELS[doc.category]} · {doc.vendorId ? vendorName(doc.vendorId) : "Project"}
              </p>
              <SheetTitle>{doc.title}</SheetTitle>
              <SheetDescription>{doc.description || "No description."}</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 p-4">
              {canManage ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <p className="text-sm font-medium">Upload a new version</p>
                  <Input ref={inputRef} type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="New version file" />
                  <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What changed? (e.g. Rev C — stair revised)" aria-label="Version notes" />
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={upload} disabled={!file || busy}>
                      <Upload aria-hidden /> {busy ? "Uploading…" : `Upload as v${doc.currentVersion + 1}`}
                    </Button>
                    {msg ? <span className={`text-xs ${msg.tone === "ok" ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</span> : null}
                  </div>
                </div>
              ) : null}
              <div>
                <h3 className="mb-2 text-sm font-medium">Version history</h3>
                <ol className="divide-y rounded-md border">
                  {doc.versions.map((v, i) => (
                    <li key={v.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                      <Badge variant={i === 0 ? "default" : "outline"} className="mt-0.5 tabular-nums">
                        v{v.version}
                      </Badge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{v.fileName}</p>
                        <p className="text-muted-foreground text-xs">
                          {formatDateTime(v.uploadedAt)} · {v.uploadedByName}
                          {v.sizeBytes ? ` · ${formatBytes(v.sizeBytes)}` : ""}
                        </p>
                        {v.notes ? <p className="text-xs">{v.notes}</p> : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" size="icon" title="Open" aria-label={`Open version ${v.version}`} onClick={() => void openFile(v.storagePath)}>
                          <ExternalLink />
                        </Button>
                        <Button variant="ghost" size="icon" title="Download" aria-label={`Download version ${v.version}`} onClick={() => void openFile(v.storagePath, v.fileName)}>
                          <Download />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

const EMPTY_DOC: DocumentInput = { title: "", category: "drawing", vendorId: "", description: "", tags: "" };

function DocumentDialog({ open, doc, onOpenChange }: { open: boolean; doc: ProjectDocument | null; onOpenChange: (o: boolean) => void }) {
  const vendors = useData((s) => s.vendors);
  const [f, setF] = React.useState<DocumentInput>(EMPTY_DOC);
  const [file, setFile] = React.useState<File | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    setError(null);
    setFile(null);
    setF(doc ? { title: doc.title, category: doc.category, vendorId: doc.vendorId ?? "", description: doc.description, tags: doc.tags.join(", ") } : EMPTY_DOC);
  }, [open, doc]);

  const set = <K extends keyof DocumentInput>(k: K, v: DocumentInput[K]) => setF((s) => ({ ...s, [k]: v }));

  async function save() {
    setBusy(true);
    const r = doc ? await updateDocument(doc.id, f) : await createDocument(f, file);
    setBusy(false);
    if (r.ok) onOpenChange(false);
    else {
      setErrors(r.fieldErrors ?? {});
      setError(r.error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{doc ? "Edit document details" : "Upload document"}</DialogTitle>
          <DialogDescription>
            {doc ? "Change how this document is filed. To replace the file, upload a new version — earlier ones are kept." : "Add a drawing, contract, certificate or vendor paper to the archive."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {!doc ? (
            <Field label="File" htmlFor="d-file" error={errors.file} hint="PDF, drawing, image or office file — up to 50 MB">
              <Input
                id="d-file"
                type="file"
                onChange={(e) => {
                  const fl = e.target.files?.[0] ?? null;
                  setFile(fl);
                  if (fl && !f.title.trim()) set("title", fl.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
                }}
              />
            </Field>
          ) : null}
          <Field label="Title" htmlFor="d-title" error={errors.title}>
            <Input id="d-title" value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. GF structural drawing Rev B" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" htmlFor="d-cat">
              <NativeSelect id="d-cat" value={f.category} onChange={(e) => set("category", e.target.value as DocCategory)}>
                {DOC_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {DOC_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Vendor (optional)" htmlFor="d-ven" hint="Tag licences, insurance etc. to a vendor — they can see it">
              <NativeSelect id="d-ven" value={f.vendorId} onChange={(e) => set("vendorId", e.target.value)}>
                <option value="">Project-level</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Description (optional)" htmlFor="d-desc">
            <Textarea id="d-desc" rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Tags (optional)" htmlFor="d-tags" hint="Comma-separated, e.g. structural, ground floor">
            <Input id="d-tags" value={f.tags} onChange={(e) => set("tags", e.target.value)} />
          </Field>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? (doc ? "Saving…" : "Uploading…") : doc ? "Save" : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

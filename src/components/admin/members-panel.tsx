"use client";

import * as React from "react";
import { Check, Copy, Mail, MessageCircle, Pencil, Send, Trash2, UserPlus, X } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { Field, FormError } from "@/components/common/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMember, inviteMember, removeMember, updateMember, useData, type InviteResult, type Member } from "@/data/store";
import { ROLES, ROLE_LABELS, type Role } from "@/domain/permissions";
import { usePermissions } from "@/hooks/use-permissions";
import { formatDateTime } from "@/lib/dates";
import { useCurrentProject, useCurrentUser } from "@/stores/session";

/** FR-8.2: Admin adds people to the project and assigns their role. */
export function MembersPanel() {
  return (
    <DataReady>
      <MembersInner />
    </DataReady>
  );
}

function MembersInner() {
  const me = useCurrentUser();
  const members = useData((s) => s.members);
  const vendors = useData((s) => s.vendors);
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role>("site_engineer");
  const [vendorId, setVendorId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState<Member | null>(null);
  const [invite, setInvite] = React.useState<Extract<InviteResult, { ok: true }> | null>(null);
  const [resending, setResending] = React.useState<string | null>(null);
  const project = useCurrentProject();
  const [editing, setEditing] = React.useState<{ userId: string; role: Role; vendorId: string } | null>(null);
  const [rowError, setRowError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const { can } = usePermissions();
  const canManage = can("users", "edit");

  async function saveRow() {
    if (!editing) return;
    const m = members.find((x) => x.userId === editing.userId);
    setSaving(true);
    setRowError(null);
    const r = await updateMember(editing.userId, editing.role, editing.vendorId || null);
    setSaving(false);
    if (!r.ok) {
      setRowError(r.error);
      return;
    }
    setEditing(null);
    setDone(`${m?.name ?? "Their"} role is now ${ROLE_LABELS[editing.role]}. It applies on their screen straight away.`);
  }

  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "—";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(null);
    setInvite(null);
    const input = { email, role, vendorId: vendorId || null };
    const result = await addMember(input);
    if (result.ok) {
      setBusy(false);
      setDone(`${email.trim()} now has the ${ROLE_LABELS[role]} role.`);
      setEmail("");
      return;
    }
    // Not signed up yet → invite them (account + email with a link that also signs them in).
    if (result.fieldErrors.email === "Not signed up yet.") {
      const inv = await inviteMember(input);
      setBusy(false);
      if (inv.ok) {
        setInvite(inv);
        setEmail("");
      } else setError(inv.error);
      return;
    }
    setBusy(false);
    setError(result.error);
  }

  async function resend(m: Member) {
    if (!m.email) return;
    setResending(m.userId);
    setError(null);
    setDone(null);
    setInvite(null);
    const inv = await inviteMember({ email: m.email, role: m.role, vendorId: m.vendorId });
    setResending(null);
    if (inv.ok) setInvite(inv);
    else setError(inv.error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>People on this project</CardTitle>
        <CardDescription>
          Add anyone by email with their role. If they haven&apos;t used SiteWatch yet, they get an invitation
          email from you with the project name and a link that signs them in. Use the pencil to change a role.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[2fr_1.3fr_1.5fr_auto] sm:items-end" noValidate>
          <Field label="Email" htmlFor="m-email">
            <Input id="m-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="engineer@company.com" />
          </Field>
          <Field label="Role" htmlFor="m-role">
            <NativeSelect id="m-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Vendor (contractors)" htmlFor="m-vendor">
            <NativeSelect id="m-vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)} disabled={role !== "contractor"}>
              <option value="">— None —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button type="submit" disabled={busy || !email.trim()}>
            <UserPlus aria-hidden /> {busy ? "Adding…" : "Add / invite"}
          </Button>
        </form>
        <FormError message={error} />
        {done ? <p className="text-success text-sm">{done}</p> : null}
        {invite ? <InviteOutcome result={invite} projectName={project?.name ?? "the project"} inviter={me.name} onClose={() => setInvite(null)} /> : null}

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => {
              const isMe = m.userId === me.id;
              const isEditing = editing?.userId === m.userId;
              return (
                <TableRow key={m.userId} className={isEditing ? "bg-muted/40" : undefined}>
                  <TableCell className="font-medium">
                    {m.name} {isMe ? <Badge variant="outline">you</Badge> : null}
                    {m.invite ? (
                      <div className="text-muted-foreground mt-0.5 text-xs font-normal">
                        <Badge variant="warning" className="mr-1.5">
                          Invited
                        </Badge>
                        {m.invite.emailStatus === "sent"
                          ? `emailed ${m.invite.sentAt ? formatDateTime(m.invite.sentAt) : ""}`
                          : m.invite.emailStatus?.startsWith("failed")
                            ? "email failed — share the link"
                            : "link shared — email not set up"}{" "}
                        · not signed in yet
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>{m.email ?? "—"}</TableCell>
                  <TableCell>
                    {isEditing ? (
                      <NativeSelect
                        aria-label={`Role for ${m.name}`}
                        value={editing.role}
                        onChange={(e) => setEditing({ ...editing, role: e.target.value as Role })}
                        className="h-8 w-48"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </NativeSelect>
                    ) : (
                      <Badge variant={m.role === "pm" || m.role === "admin" ? "secondary" : "outline"}>{ROLE_LABELS[m.role]}</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {isEditing ? (
                      editing.role === "contractor" ? (
                        <NativeSelect
                          aria-label={`Vendor for ${m.name}`}
                          value={editing.vendorId}
                          onChange={(e) => setEditing({ ...editing, vendorId: e.target.value })}
                          className="h-8 w-52"
                        >
                          <option value="">Choose vendor…</option>
                          {vendors.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </NativeSelect>
                      ) : (
                        "—"
                      )
                    ) : m.role === "contractor" ? (
                      vendorName(m.vendorId)
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {isEditing ? (
                      <>
                        <Button size="sm" onClick={() => void saveRow()} disabled={saving}>
                          <Check aria-hidden /> {saving ? "Saving…" : "Save"}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Cancel"
                          onClick={() => {
                            setEditing(null);
                            setRowError(null);
                          }}
                        >
                          <X />
                        </Button>
                      </>
                    ) : canManage && !isMe ? (
                      <>
                        {m.invite ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Re-send invitation to ${m.name}`}
                            title="Re-send invitation (new link)"
                            disabled={resending === m.userId}
                            onClick={() => void resend(m)}
                          >
                            <Send />
                          </Button>
                        ) : null}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Change role for ${m.name}`}
                          title="Change role"
                          onClick={() => {
                            setEditing({ userId: m.userId, role: m.role, vendorId: m.vendorId ?? "" });
                            setRowError(null);
                            setDone(null);
                          }}
                        >
                          <Pencil />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label={`Remove ${m.name}`} title="Remove from project" onClick={() => setRemoving(m)}>
                          <Trash2 />
                        </Button>
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <FormError message={rowError} />
      </CardContent>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove from project?"
        confirmLabel="Remove"
        description={removing ? `${removing.name} will lose access to this project. Their past entries are kept.` : ""}
        onConfirm={() => (removing ? removeMember(removing.userId) : { ok: true as const })}
      />
    </Card>
  );
}

/** What happened to an invitation: emailed, or the link to share when email isn't set up yet. */
function InviteOutcome({
  result,
  projectName,
  inviter,
  onClose,
}: {
  result: Extract<InviteResult, { ok: true }>;
  projectName: string;
  inviter: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = React.useState(false);
  const message = `${inviter} invited you to "${projectName}" on SiteWatch. Open this link to sign in (no password needed): ${result.link ?? ""}`;
  if (result.status === "sent") {
    return (
      <div role="status" className="flex items-start gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm">
        <Mail className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
        <p className="flex-1">
          Invitation emailed to <b>{result.email}</b>. The button in the email signs them in to {projectName}.
        </p>
        <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={onClose}>
          <X />
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
      <div className="flex items-start gap-3">
        <Mail className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
        <p className="flex-1">
          <b>{result.email}</b> is added to the project.{" "}
          {result.status === "failed"
            ? `The email couldn't be sent (${result.detail ?? "mail server error"}).`
            : "Invitation emails aren't switched on yet."}{" "}
          Send them this link — it signs them in. It works once and expires soon; they can always sign in later with their email.
        </p>
        <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={onClose}>
          <X />
        </Button>
      </div>
      {result.link ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="bg-background max-w-full flex-1 truncate rounded border px-2 py-1.5 text-xs">{result.link}</code>
          <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(message).then(() => setCopied(true))}>
            <Copy aria-hidden /> {copied ? "Copied" : "Copy invite"}
          </Button>
          <Button size="sm" variant="outline" asChild>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden /> WhatsApp
            </a>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <a href={`mailto:${result.email}?subject=${encodeURIComponent(`You're invited to ${projectName} on SiteWatch`)}&body=${encodeURIComponent(message)}`}>
              <Mail aria-hidden /> Email from my app
            </a>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

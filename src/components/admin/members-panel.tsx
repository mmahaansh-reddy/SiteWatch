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
import { inviteMember, removeMember, setMemberPhone, updateMember, useData, type InviteResult, type Member } from "@/data/store";
import { ROLES, ROLE_LABELS, type Role } from "@/domain/permissions";
import { usePermissions } from "@/hooks/use-permissions";
import { formatDateTime } from "@/lib/dates";
import { formatPhone, normalizePhone, whatsappUrl } from "@/lib/phone";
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
  const [phone, setPhone] = React.useState("");
  const [role, setRole] = React.useState<Role>("site_engineer");
  const [vendorId, setVendorId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState<Member | null>(null);
  const [invite, setInvite] = React.useState<Extract<InviteResult, { ok: true }> | null>(null);
  const [resending, setResending] = React.useState<string | null>(null);
  const project = useCurrentProject();
  const [editing, setEditing] = React.useState<{ userId: string; role: Role; vendorId: string; phone: string } | null>(null);
  const [rowError, setRowError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const { can } = usePermissions();
  const canManage = can("users", "edit");

  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "—";

  async function saveRow() {
    if (!editing) return;
    const m = members.find((x) => x.userId === editing.userId);
    if (!m) return;
    const ph = normalizePhone(editing.phone);
    if (!ph.ok) {
      setRowError(ph.error);
      return;
    }
    setSaving(true);
    setRowError(null);
    const roleChanged = m.role !== editing.role || (m.vendorId ?? "") !== editing.vendorId;
    if (roleChanged) {
      const r = await updateMember(editing.userId, editing.role, editing.vendorId || null);
      if (!r.ok) {
        setSaving(false);
        setRowError(r.error);
        return;
      }
    }
    if ((m.phone ?? null) !== ph.value) {
      const r = await setMemberPhone(editing.userId, ph.value);
      if (!r.ok) {
        setSaving(false);
        setRowError(r.error);
        return;
      }
    }
    setSaving(false);
    setEditing(null);
    setDone(
      roleChanged
        ? `${m.name}'s role is now ${ROLE_LABELS[editing.role]}. It applies on their screen straight away.`
        : `Saved ${m.name}'s details.`,
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(null);
    setInvite(null);
    const ph = normalizePhone(phone);
    if (!ph.ok) {
      setBusy(false);
      setError(ph.error);
      return;
    }
    // Always through the server: it adds them, and emails an invitation to anyone who hasn't
    // used SiteWatch yet (including people invited before who never signed in).
    const inv = await inviteMember({ email, role, vendorId: vendorId || null, phone: ph.value });
    setBusy(false);
    if (!inv.ok) {
      setError(inv.error);
      return;
    }
    setEmail("");
    setPhone("");
    if (inv.status === "active" && !inv.phone) setDone(`${inv.email} now has the ${ROLE_LABELS[role]} role.`);
    else setInvite(inv);
  }

  async function resend(m: Member) {
    if (!m.email) return;
    setResending(m.userId);
    setError(null);
    setDone(null);
    setInvite(null);
    const inv = await inviteMember({ email: m.email, role: m.role, vendorId: m.vendorId, phone: m.phone });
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
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.8fr_1.3fr_1.2fr_1.4fr_auto] lg:items-end" noValidate>
          <Field label="Email" htmlFor="m-email">
            <Input id="m-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="engineer@company.com" />
          </Field>
          <Field label="Phone (WhatsApp)" htmlFor="m-phone">
            <Input
              id="m-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98765 43210"
            />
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
              <TableHead>Phone</TableHead>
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
                  <TableCell className="whitespace-nowrap">
                    {isEditing ? (
                      <Input
                        aria-label={`Phone for ${m.name}`}
                        type="tel"
                        inputMode="tel"
                        value={editing.phone}
                        onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                        placeholder="98765 43210"
                        className="h-8 w-40"
                      />
                    ) : m.phone ? (
                      <a
                        href={whatsappUrl(m.phone, `Hi ${m.name.split(" ")[0]},`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
                        title="Open WhatsApp chat"
                      >
                        <MessageCircle className="size-3.5 text-emerald-600" aria-hidden />
                        {formatPhone(m.phone)}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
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
                            title={m.phone ? "Re-send invitation (email + WhatsApp link)" : "Re-send invitation (new link)"}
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
                            setEditing({ userId: m.userId, role: m.role, vendorId: m.vendorId ?? "", phone: m.phone ? formatPhone(m.phone) : "" });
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

/** What happened to an invitation: emailed and/or the link to send on WhatsApp. */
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
  const sent = result.status === "sent" || result.status === "active";
  return (
    <div
      role="status"
      className={`space-y-3 rounded-lg border px-4 py-3 text-sm ${sent ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10"}`}
    >
      <div className="flex items-start gap-3">
        <Mail className={`mt-0.5 size-4 shrink-0 ${sent ? "text-emerald-600" : "text-amber-600"}`} aria-hidden />
        <p className="flex-1">
          <b>{result.email}</b> is added to the project.{" "}
          {result.status === "active"
            ? "They already use SiteWatch, so it's on their screen now."
            : sent
            ? "Invitation emailed."
            : result.status === "failed"
              ? `The email couldn't be sent (${result.detail ?? "mail server error"}).`
              : "Invitation emails aren't switched on yet."}{" "}
          {result.whatsapp === "sent"
            ? `Invitation sent on WhatsApp to ${formatPhone(result.phone)}.`
            : result.whatsapp === "failed"
              ? `WhatsApp couldn't be sent automatically (${result.whatsappDetail ?? "WhatsApp error"}) — use the button below.`
              : result.status === "active"
                ? result.phone
                  ? `You can also let them know on WhatsApp (${formatPhone(result.phone)}).`
                  : ""
                : result.phone
                  ? `Send the invite on WhatsApp to ${formatPhone(result.phone)} — the link signs them in.`
                  : "Send them the link — it signs them in."}{" "}
          {result.status === "active" ? "" : "It works once and expires soon; they can always sign in later with their email."}
        </p>
        <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={onClose}>
          <X />
        </Button>
      </div>
      {result.link ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
            <a href={whatsappUrl(result.phone, message)} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden /> {result.phone ? `WhatsApp ${formatPhone(result.phone)}` : "WhatsApp (choose contact)"}
            </a>
          </Button>
          <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(message).then(() => setCopied(true))}>
            <Copy aria-hidden /> {copied ? "Copied" : "Copy invite"}
          </Button>
          {!sent ? (
            <Button size="sm" variant="outline" asChild>
              <a href={`mailto:${result.email}?subject=${encodeURIComponent(`You're invited to ${projectName} on SiteWatch`)}&body=${encodeURIComponent(message)}`}>
                <Mail aria-hidden /> Email from my app
              </a>
            </Button>
          ) : null}
          <code className="bg-background text-muted-foreground w-full truncate rounded border px-2 py-1.5 text-xs">{result.link}</code>
        </div>
      ) : null}
    </div>
  );
}

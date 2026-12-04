"use client";

import * as React from "react";
import { Check, Pencil, Trash2, UserPlus, X } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { Field, FormError } from "@/components/common/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMember, removeMember, updateMember, useData, type Member } from "@/data/store";
import { ROLES, ROLE_LABELS, type Role } from "@/domain/permissions";
import { usePermissions } from "@/hooks/use-permissions";
import { useCurrentUser } from "@/stores/session";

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
    const result = await addMember({ email, role, vendorId: vendorId || null });
    setBusy(false);
    if (result.ok) {
      setDone(`${email.trim()} now has the ${ROLE_LABELS[role]} role.`);
      setEmail("");
    } else setError(result.error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>People on this project</CardTitle>
        <CardDescription>
          Ask each person to open SiteWatch and sign in once with their email, then add them here with
          their role. Use the pencil to change someone&apos;s role — it updates their access straight away.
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
            <UserPlus aria-hidden /> {busy ? "Adding…" : "Add"}
          </Button>
        </form>
        <FormError message={error} />
        {done ? <p className="text-success text-sm">{done}</p> : null}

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

"use client";

import * as React from "react";
import { Trash2, UserPlus } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataReady } from "@/components/common/data-ready";
import { Field, FormError } from "@/components/common/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMember, removeMember, useData, type Member } from "@/data/store";
import { ROLES, ROLE_LABELS, type Role } from "@/domain/permissions";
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
          their role. Adding someone who&apos;s already listed updates their role.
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
            {members.map((m) => (
              <TableRow key={m.userId}>
                <TableCell className="font-medium">
                  {m.name} {m.userId === me.id ? <Badge variant="outline">you</Badge> : null}
                </TableCell>
                <TableCell>{m.email ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={m.role === "pm" || m.role === "admin" ? "secondary" : "outline"}>{ROLE_LABELS[m.role]}</Badge>
                </TableCell>
                <TableCell>{m.role === "contractor" ? vendorName(m.vendorId) : "—"}</TableCell>
                <TableCell className="text-right">
                  {m.userId !== me.id ? (
                    <Button size="icon" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => setRemoving(m)}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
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

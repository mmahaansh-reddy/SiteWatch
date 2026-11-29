"use client";

import * as React from "react";
import { Building2 } from "lucide-react";

import { Field, FormError } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createProject, updateProject, validateProject, type ProjectDraft } from "@/data/projects";
import { useData } from "@/data/store";
import { usePermissions } from "@/hooks/use-permissions";
import { addDays, todayISO } from "@/lib/dates";

const blank = (): ProjectDraft => ({
  code: "",
  name: "",
  location: "",
  client: "",
  contractor: "",
  baselineStart: todayISO(),
  baselineEnd: addDays(todayISO(), 450),
  budgetAlertPct: 90,
  criticalDelayDays: 3,
});

function ProjectFields({
  value,
  onChange,
  errors,
}: {
  value: ProjectDraft;
  onChange: (v: ProjectDraft) => void;
  errors: Record<string, string>;
}) {
  const set = <K extends keyof ProjectDraft>(k: K, v: ProjectDraft[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <Field label="Project name" htmlFor="p-name" error={errors.name}>
          <Input id="p-name" value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Foxsense Commercial Building" />
        </Field>
        <Field label="Code" htmlFor="p-code" error={errors.code} hint="Short ID, e.g. FX-VNP">
          <Input id="p-code" value={value.code} onChange={(e) => set("code", e.target.value.toUpperCase())} />
        </Field>
      </div>
      <Field label="Location" htmlFor="p-loc">
        <Input id="p-loc" value={value.location} onChange={(e) => set("location", e.target.value)} placeholder="e.g. Vellanaipatti Road, Coimbatore" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client" htmlFor="p-client">
          <Input id="p-client" value={value.client} onChange={(e) => set("client", e.target.value)} />
        </Field>
        <Field label="Main contractor" htmlFor="p-con">
          <Input id="p-con" value={value.contractor} onChange={(e) => set("contractor", e.target.value)} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Baseline start" htmlFor="p-start" error={errors.baselineStart}>
          <Input id="p-start" type="date" value={value.baselineStart} onChange={(e) => set("baselineStart", e.target.value)} />
        </Field>
        <Field label="Baseline handover" htmlFor="p-end" error={errors.baselineEnd}>
          <Input id="p-end" type="date" value={value.baselineEnd} onChange={(e) => set("baselineEnd", e.target.value)} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Budget alert at (% of line budget)" htmlFor="p-alert" error={errors.budgetAlertPct}>
          <Input id="p-alert" type="number" min={1} max={100} value={value.budgetAlertPct} onChange={(e) => set("budgetAlertPct", Number(e.target.value))} />
        </Field>
        <Field label="Critical delay after (days late)" htmlFor="p-delay" error={errors.criticalDelayDays}>
          <Input id="p-delay" type="number" min={0} value={value.criticalDelayDays} onChange={(e) => set("criticalDelayDays", Number(e.target.value))} />
        </Field>
      </div>
    </div>
  );
}

/** First-run screen for a platform admin with no projects (also used for "New project"). */
export function CreateProjectCard({ onDone }: { onDone?: () => void }) {
  const [value, setValue] = React.useState<ProjectDraft>(blank);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateProject(value);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    const r = await createProject(value);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      setErrors(r.fieldErrors);
      return;
    }
    onDone?.();
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="size-5" aria-hidden /> Create a project
        </CardTitle>
        <CardDescription>
          You&apos;ll be its Founder&apos;s Office / PM. Next: import the programme (Activities → Import), load the BOQ (Budget &amp; BOQ →
          Import), add vendors and invite your team (Users &amp; Audit).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          <ProjectFields value={value} onChange={setValue} errors={errors} />
          <FormError message={error} />
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create project"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Admin page: edit the current project's details and thresholds (FR-7.2). */
export function ProjectSettingsCard() {
  const project = useData((s) => s.projects[0]);
  const { can } = usePermissions();
  const [value, setValue] = React.useState<ProjectDraft | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!project) return;
    setValue({
      code: project.code ?? "",
      name: project.name,
      location: project.location,
      client: project.client,
      contractor: project.contractor,
      baselineStart: project.baselineStart,
      baselineEnd: project.baselineEnd,
      budgetAlertPct: project.settings.budgetAlertPct,
      criticalDelayDays: project.settings.criticalDelayDays,
    });
  }, [project]);

  if (!project || !value || !can("users", "edit")) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await updateProject(project!.id, value!);
    setBusy(false);
    setErrors(r.ok ? {} : r.fieldErrors);
    setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Project settings</CardTitle>
        <CardDescription>Name, baseline dates and alert thresholds for this project.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="grid gap-4">
          <ProjectFields value={value} onChange={(v) => (setValue(v), setMsg(null))} errors={errors} />
          {msg ? <p className={`text-sm ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p> : null}
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save settings"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

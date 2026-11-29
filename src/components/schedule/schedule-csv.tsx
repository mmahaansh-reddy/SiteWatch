"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, FileDown, Upload, XCircle } from "lucide-react";

import { FormError } from "@/components/common/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { importActivities, useData } from "@/data/store";
import { exportRows, parseCsv, planImport, templateRows, toCsv, type ImportPlan } from "@/domain/schedule-csv";
import { TRADE_LABELS, type Activity } from "@/domain/types";
import { formatDate, todayISO } from "@/lib/dates";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Excel-compatible programme export (FR-6.5). */
export function downloadScheduleCsv(activities: Activity[]) {
  const s = useData.getState();
  const project = s.projects.find((p) => p.id === s.projectId);
  const rows = exportRows(activities, {
    phases: s.phases,
    vendors: s.vendors,
    engineers: new Map(s.members.map((m) => [m.userId, m.name])),
    today: todayISO(),
  });
  const slug = (project?.name ?? "programme").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  download(`${slug}-programme-${todayISO()}.csv`, toCsv(rows));
}

export function ImportScheduleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const phases = useData((s) => s.phases);
  const vendors = useData((s) => s.vendors);
  const activities = useData((s) => s.activities);
  const [fileName, setFileName] = React.useState("");
  const [plan, setPlan] = React.useState<ImportPlan | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<number | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) {
      setPlan(null);
      setFileName("");
      setError(null);
      setDone(null);
    }
  }, [open]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setDone(null);
    if (/\.xlsx?$/i.test(file.name)) {
      setPlan(null);
      setError("Save the sheet as CSV first (Excel: File → Save As → CSV UTF-8), then choose that file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("That file is too large (max 5 MB).");
      return;
    }
    setFileName(file.name);
    const text = await file.text();
    const table = parseCsv(text);
    if (table.length < 2) {
      setPlan(null);
      setError("The file has no rows under the header.");
      return;
    }
    setPlan(planImport(table, { phases, vendors, existing: activities, today: todayISO() }));
    if (input.current) input.current.value = "";
  }

  async function run() {
    if (!plan) return;
    setBusy(true);
    const r = await importActivities(plan);
    setBusy(false);
    if (r.ok) setDone(r.imported ?? 0);
    else setError(r.error);
  }

  const errors = plan?.rows.filter((r) => r.errors.length > 0).length ?? 0;
  const dupes = plan?.rows.filter((r) => r.duplicate).length ?? 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Import programme from CSV</DialogTitle>
          <DialogDescription>
            One row per activity. Required columns: Phase, Activity, Planned start, Planned finish. Optional: Trade, Actual
            start/finish, Progress %, Vendor, Predecessor. Dates as YYYY-MM-DD or DD-MM-YYYY.
          </DialogDescription>
        </DialogHeader>

        {done !== null ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <CheckCircle2 className="size-10 text-emerald-500" aria-hidden />
            <p className="font-medium">{done} activities imported.</p>
            <p className="text-muted-foreground text-sm">Their planned dates are now the baseline.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={input} type="file" accept=".csv,text/csv,.xlsx,.xls" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
              <Button onClick={() => input.current?.click()}>
                <Upload aria-hidden /> {plan ? "Choose another file" : "Choose CSV file"}
              </Button>
              <Button variant="outline" onClick={() => download("sitewatch-programme-template.csv", toCsv(templateRows()))}>
                <FileDown aria-hidden /> Download template
              </Button>
              {fileName ? <span className="text-muted-foreground truncate text-sm">{fileName}</span> : null}
            </div>

            {plan && plan.missingColumns.length > 0 ? (
              <FormError message={`Missing column(s): ${plan.missingColumns.join(", ")}. Download the template to see the layout.`} />
            ) : null}

            {plan && plan.rows.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-2 text-sm">
                  <Badge variant="success">{plan.valid} ready</Badge>
                  {errors > 0 ? <Badge variant="destructive">{errors} with errors (skipped)</Badge> : null}
                  {dupes > 0 ? <Badge variant="outline">{dupes} already exist (skipped)</Badge> : null}
                  {plan.newPhases.length > 0 ? (
                    <Badge variant="warning">New phases: {plan.newPhases.join(", ")}</Badge>
                  ) : null}
                </div>
                <div className="max-h-[45dvh] overflow-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted sticky top-0">
                      <tr className="text-left">
                        <th className="px-2 py-1.5">Row</th>
                        <th className="px-2 py-1.5">Phase</th>
                        <th className="px-2 py-1.5">Activity</th>
                        <th className="px-2 py-1.5">Trade</th>
                        <th className="px-2 py-1.5">Planned</th>
                        <th className="px-2 py-1.5">Actual</th>
                        <th className="px-2 py-1.5">%</th>
                        <th className="px-2 py-1.5">Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.rows.map((r) => (
                        <tr key={r.line} className={`border-t align-top ${r.errors.length ? "bg-destructive/5" : r.duplicate ? "opacity-60" : ""}`}>
                          <td className="text-muted-foreground px-2 py-1.5 tabular-nums">{r.line}</td>
                          <td className="px-2 py-1.5">{r.phaseName}</td>
                          <td className="px-2 py-1.5 font-medium">{r.name || "—"}</td>
                          <td className="px-2 py-1.5">{TRADE_LABELS[r.trade]}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                            {r.plannedStart ? formatDate(r.plannedStart) : "—"} → {r.plannedEnd ? formatDate(r.plannedEnd) : "—"}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                            {r.actualStart ? `${formatDate(r.actualStart)} → ${formatDate(r.actualEnd)}` : "—"}
                          </td>
                          <td className="px-2 py-1.5 tabular-nums">{r.progress}</td>
                          <td className="px-2 py-1.5">
                            {r.errors.map((e) => (
                              <div key={e} className="text-destructive flex gap-1">
                                <XCircle className="mt-px size-3.5 shrink-0" aria-hidden />
                                {e}
                              </div>
                            ))}
                            {r.warnings.map((w) => (
                              <div key={w} className="flex gap-1 text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                                {w}
                              </div>
                            ))}
                            {r.errors.length === 0 && r.warnings.length === 0 ? (
                              <CheckCircle2 className="size-3.5 text-emerald-500" aria-label="OK" />
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
            <FormError message={error} />
          </>
        )}

        <DialogFooter>
          {done !== null ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => void run()} disabled={!plan || plan.valid === 0 || busy}>
                {busy ? "Importing…" : `Import ${plan?.valid ?? 0} activities`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

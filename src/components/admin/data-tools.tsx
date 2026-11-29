"use client";

import { Database, Download } from "lucide-react";

import { DataReady } from "@/components/common/data-ready";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadBackup, useData } from "@/data/store";
import { usePermissions } from "@/hooks/use-permissions";
import { formatDateTime } from "@/lib/dates";

/** Project data summary, JSON export (NFR-6) and the recent change log (FR-8.3). */
export function DataTools() {
  return (
    <DataReady>
      <DataToolsInner />
    </DataReady>
  );
}

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  return String(v);
}

function DataToolsInner() {
  const { can } = usePermissions();
  const phases = useData((s) => s.phases.length);
  const activities = useData((s) => s.activities.length);
  const vendors = useData((s) => s.vendors.length);
  const remarks = useData((s) => s.remarks.length);
  const audit = useData((s) => s.audit);
  const counts = { phases, activities, vendors, remarks };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-4" aria-hidden /> Project data
          </CardTitle>
          <CardDescription>
            Stored securely in the SiteWatch database (Mumbai) and shared with everyone on the project,
            according to their role. Backed up by Supabase.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-4 gap-2 text-center">
            {Object.entries(counts).map(([k, v]) => (
              <div key={k} className="bg-muted/50 rounded-md py-2">
                <dt className="text-muted-foreground text-xs capitalize">{k}</dt>
                <dd className="text-lg font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <Button variant="outline" onClick={downloadBackup}>
            <Download aria-hidden /> Export what I can see (JSON)
          </Button>
        </CardContent>
      </Card>

      {can("dashboard", "view") ? (
        <Card>
          <CardHeader>
            <CardTitle>Recent changes</CardTitle>
            <CardDescription>Change log: who changed what, and when (latest 25).</CardDescription>
          </CardHeader>
          <CardContent>
            {audit.length === 0 ? (
              <p className="text-muted-foreground text-sm">No changes recorded yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {audit.map((e) => (
                  <li key={e.id} className="py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span>
                        <span className="font-medium">{e.userName}</span>{" "}
                        <span className="text-muted-foreground">
                          {e.action}d {e.entity}
                        </span>{" "}
                        {e.label}
                      </span>
                      <span className="text-muted-foreground text-xs">{formatDateTime(e.at)}</span>
                    </div>
                    {e.changes.length > 0 ? (
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {e.changes.map((c) => `${c.field}: ${fmt(c.from)} → ${fmt(c.to)}`).join(" · ")}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

"use client";

import * as React from "react";

import { useData } from "@/data/store";
import type { Activity } from "@/domain/types";
import { useSession } from "@/stores/session";

import { ActivityDetailSheet } from "./activity-detail-sheet";
import { ActivityDialog } from "./activity-dialog";
import { RemarksDialog } from "./remarks-dialog";

/**
 * Detail sheet + edit + remarks dialogs, shared by Activities, Gantt and the site view.
 * `const panels = useActivityPanels(); panels.open(id); return <>{...}{panels.element}</>`
 */
export function useActivityPanels() {
  const projectId = useSession((s) => s.currentProjectId) ?? "";
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Activity | null>(null);
  const [remarksFor, setRemarksFor] = React.useState<Activity | null>(null);
  const firstPhase = useData((s) => s.phases[0]?.id ?? "");

  const element = (
    <>
      <ActivityDetailSheet
        activityId={detailId}
        onOpenChange={(o) => !o && setDetailId(null)}
        onSelect={setDetailId}
        onEdit={setEditing}
        onRemarks={setRemarksFor}
      />
      <ActivityDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        activity={editing}
        projectId={projectId}
        defaultPhaseId={editing?.phaseId ?? firstPhase}
      />
      <RemarksDialog activity={remarksFor} onOpenChange={(o) => !o && setRemarksFor(null)} />
    </>
  );

  return { open: setDetailId, edit: setEditing, remarks: setRemarksFor, element };
}

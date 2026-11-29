import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { GanttView } from "@/components/schedule/gantt-view";

export const metadata: Metadata = { title: "Gantt chart" };

export default function GanttPage() {
  return (
    <RequireAccess module="schedule">
      <GanttView />
    </RequireAccess>
  );
}

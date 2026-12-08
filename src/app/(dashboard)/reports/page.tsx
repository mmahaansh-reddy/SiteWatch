import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { ReportsView } from "@/components/records/reports-view";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <RequireAccess module="reports">
      <ReportsView />
    </RequireAccess>
  );
}

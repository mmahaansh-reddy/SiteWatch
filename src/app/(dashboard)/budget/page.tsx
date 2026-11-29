import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { BudgetView } from "@/components/money/budget-view";

export const metadata: Metadata = { title: "Budget & BOQ" };

export default function BudgetPage() {
  return (
    <RequireAccess module="budget">
      <BudgetView />
    </RequireAccess>
  );
}

import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { PaymentsView } from "@/components/money/payments-view";

export const metadata: Metadata = { title: "Payment schedule" };

export default function PaymentsPage() {
  return (
    <RequireAccess module="payments">
      <PaymentsView />
    </RequireAccess>
  );
}

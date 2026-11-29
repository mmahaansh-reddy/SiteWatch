import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { ChangeOrdersView } from "@/components/change-orders/change-orders-view";

export const metadata: Metadata = { title: "Change orders" };

export default function ChangeOrdersPage() {
  return (
    <RequireAccess module="change_orders">
      <ChangeOrdersView />
    </RequireAccess>
  );
}

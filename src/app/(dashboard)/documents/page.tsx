import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { DocumentsView } from "@/components/records/documents-view";

export const metadata: Metadata = { title: "Permits & documents" };

export default function DocumentsPage() {
  return (
    <RequireAccess module="documents">
      <DocumentsView />
    </RequireAccess>
  );
}

import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { DiaryView } from "@/components/diary/diary-view";

export const metadata: Metadata = { title: "Site diary" };

export default function DiaryPage() {
  return (
    <RequireAccess module="diary">
      <DiaryView />
    </RequireAccess>
  );
}

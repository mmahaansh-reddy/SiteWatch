import type { Metadata } from "next";

import { RequireAccess } from "@/components/auth/require-access";
import { DataTools } from "@/components/admin/data-tools";
import { MembersPanel } from "@/components/admin/members-panel";
import { ProjectSettingsCard } from "@/components/admin/project-form";
import { PermissionMatrix } from "@/components/auth/permission-matrix";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Users & Audit" };

export default function AdminPage() {
  return (
    <RequireAccess module="users">
      <PageHeader
        title="Users & Audit"
        description="Project settings, people and roles, the change log, and the permissions matrix."
      />
      <div className="space-y-6">
        <ProjectSettingsCard />
        <MembersPanel />
        <DataTools />
        <PermissionMatrix />
      </div>
    </RequireAccess>
  );
}

"use client";

import { useMemo } from "react";

import {
  canAny,
  canOnRecordAny,
  grantFor,
  scopeForAny,
  summaryFor,
  type Action,
  type Grant,
  type PermissionModule,
} from "@/domain/permissions";
import { useCurrentUser } from "@/stores/session";

/** Permission helpers bound to the current user's roles on the current project. */
export function usePermissions() {
  const user = useCurrentUser();

  return useMemo(
    () => ({
      user,
      role: user.role,
      roles: user.roles,
      can: (module: PermissionModule, action: Action) => canAny(user.roles, module, action),
      canOnRecord: (module: PermissionModule, action: Action, isOwn: boolean) =>
        canOnRecordAny(user.roles, module, action, isOwn),
      scope: (module: PermissionModule, action: Action) => scopeForAny(user.roles, module, action),
      grant: (module: PermissionModule): Grant => {
        const merged: Grant = {};
        for (const r of user.roles) {
          for (const [a, s] of Object.entries(grantFor(r, module)) as [Action, "all" | "own" | undefined][]) {
            if (s && merged[a] !== "all") merged[a] = s;
          }
        }
        return merged;
      },
      summary: (module: PermissionModule) => user.roles.map((r) => summaryFor(r, module)).join(" + ") || "No access",
    }),
    [user],
  );
}

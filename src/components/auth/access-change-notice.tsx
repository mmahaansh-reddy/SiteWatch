"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { homeFor, ROLE_LABELS } from "@/domain/permissions";
import { useCurrentUser, useSession } from "@/stores/session";

/**
 * Tells the person when their access on the current project changes while they're using the app
 * (an Admin edited their role), and offers to go to the right home page for the new role.
 */
export function AccessChangeNotice() {
  const user = useCurrentUser();
  const projectId = useSession((s) => s.currentProjectId);
  const status = useSession((s) => s.status);
  const router = useRouter();
  const key = `${projectId}|${user.hasAccess ? user.roles.join(",") : "none"}|${user.vendorId ?? ""}`;
  const prev = React.useRef<{ key: string; projectId: string | null } | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (status !== "ready") return;
    const before = prev.current;
    prev.current = { key, projectId };
    // Only on a change for the same project (switching projects isn't an access change).
    if (!before || before.projectId !== projectId || before.key === key) return;
    setNotice(
      user.hasAccess
        ? `Your access on this project changed: you're now ${user.roles.map((r) => ROLE_LABELS[r]).join(" + ")}.`
        : "You've been removed from this project.",
    );
  }, [key, projectId, status, user.hasAccess, user.roles]);

  if (!notice) return null;
  return (
    <div role="status" className="bg-primary/10 border-primary/30 mb-4 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm">
      <ShieldCheck className="text-primary size-4 shrink-0" aria-hidden />
      <span className="flex-1">{notice}</span>
      {user.hasAccess ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setNotice(null);
            router.push(homeFor(user.role));
          }}
        >
          Go to my home page
        </Button>
      ) : null}
      <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={() => setNotice(null)}>
        <X />
      </Button>
    </div>
  );
}

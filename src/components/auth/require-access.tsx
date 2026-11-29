"use client";

import Link from "next/link";
import { Lock, UserRoundX } from "lucide-react";

import { CreateProjectCard } from "@/components/admin/project-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MODULE_LABELS, ROLE_LABELS, homeFor, type PermissionModule } from "@/domain/permissions";
import { useHydrated } from "@/hooks/use-hydrated";
import { usePermissions } from "@/hooks/use-permissions";
import { useSession } from "@/stores/session";

/** Page guard: renders children only if the signed-in user's role may view the module. */
export function RequireAccess({
  module,
  children,
}: {
  module: PermissionModule;
  children: React.ReactNode;
}) {
  const hydrated = useHydrated();
  const status = useSession((s) => s.status);
  const error = useSession((s) => s.error);
  const { can, user } = usePermissions();
  const projectCount = useSession((s) => s.projects.length);

  if (status === "error") return <Notice title="Couldn't load your account" text={error ?? "Please refresh the page."} />;
  if (!hydrated) return <PageSkeleton />;
  // First run: a platform admin with no projects sets one up before anything else.
  if (user.isPlatformAdmin && projectCount === 0) return <CreateProjectCard />;
  if (!user.hasAccess) return <NoProjectAccess email={user.email} />;
  if (!can(module, "view")) return <NoAccess module={module} roleLabel={ROLE_LABELS[user.role]} home={homeFor(user.role)} />;
  return <>{children}</>;
}

function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="bg-muted h-8 w-48 animate-pulse rounded-md" />
      <div className="bg-muted h-40 animate-pulse rounded-xl" />
    </div>
  );
}

function Notice({ title, text, icon = Lock, children }: { title: string; text: string; icon?: typeof Lock; children?: React.ReactNode }) {
  const Icon = icon;
  return (
    <Card className="mx-auto mt-10 max-w-md border-dashed">
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <span className="bg-muted flex size-12 items-center justify-center rounded-full">
          <Icon className="text-muted-foreground size-5" aria-hidden />
        </span>
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-muted-foreground text-sm">{text}</p>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function NoAccess({ module, roleLabel, home }: { module: PermissionModule; roleLabel: string; home: string }) {
  return (
    <Notice title={`No access to ${MODULE_LABELS[module]}`} text={`The ${roleLabel} role can't open this page.`}>
      <Button asChild>
        <Link href={home}>Go to my home page</Link>
      </Button>
    </Notice>
  );
}

function NoProjectAccess({ email }: { email: string | null }) {
  return (
    <Notice
      icon={UserRoundX}
      title="You're signed in, but not on a project yet"
      text={`Ask your SiteWatch Admin to add ${email ?? "your email"} to the project with the right role. Then refresh this page.`}
    />
  );
}

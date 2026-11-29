"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronsUpDown, LogOut, Plus, ShieldCheck } from "lucide-react";

import { CreateProjectCard } from "@/components/admin/project-form";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABELS, homeFor } from "@/domain/permissions";
import { useHydrated } from "@/hooks/use-hydrated";
import { supabase } from "@/lib/supabase/client";
import { initials } from "@/lib/utils";
import { useCurrentProject, useCurrentUser, useSession } from "@/stores/session";

export function ProjectSwitcher() {
  const hydrated = useHydrated();
  const project = useCurrentProject();
  const projects = useSession((s) => s.projects);
  const setCurrentProject = useSession((s) => s.setCurrentProject);
  const isPlatformAdmin = useSession((s) => s.profile?.isPlatformAdmin ?? false);
  const [creating, setCreating] = React.useState(false);

  if (!hydrated) return <div className="bg-muted h-6 w-48 animate-pulse rounded" aria-hidden />;
  if (!project) return <span className="text-muted-foreground px-2 text-sm">No project</span>;

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="max-w-[60vw] justify-start gap-2 px-2">
            <Building2 className="text-muted-foreground size-4" aria-hidden />
            <span className="truncate">{project.name}</span>
            {projects.length > 1 || isPlatformAdmin ? <ChevronsUpDown className="text-muted-foreground size-3.5" aria-hidden /> : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuLabel>Projects</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={project.id} onValueChange={setCurrentProject}>
            {projects.map((p) => (
              <DropdownMenuRadioItem key={p.id} value={p.id}>
                <div className="flex flex-col">
                  <span>{p.name}</span>
                  {p.location ? <span className="text-muted-foreground text-xs">{p.location}</span> : null}
                </div>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {isPlatformAdmin ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setCreating(true)}>
                <Plus /> New project
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto border-0 bg-transparent p-0 shadow-none sm:max-w-2xl">
          <DialogTitle className="sr-only">New project</DialogTitle>
          <CreateProjectCard onDone={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Signed-in user: name, role(s) on this project, sign out. */
export function UserSwitcher() {
  const hydrated = useHydrated();
  const user = useCurrentUser();
  const router = useRouter();

  if (!hydrated) return <div className="bg-muted size-8 animate-pulse rounded-full" aria-hidden />;

  const roleText = user.hasAccess ? user.roles.map((r) => ROLE_LABELS[r]).join(" · ") : "No project access";

  async function signOut() {
    await supabase().auth.signOut();
    useSession.getState().clear();
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="gap-2 px-1.5" aria-label="Account">
          <span className="bg-primary/15 text-primary flex size-7 items-center justify-center rounded-full text-xs font-semibold">
            {initials(user.name || user.email || "?")}
          </span>
          <span className="hidden flex-col items-start leading-tight md:flex">
            <span className="max-w-40 truncate text-sm">{user.name}</span>
            <span className="text-muted-foreground max-w-40 truncate text-xs">{roleText}</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span>{user.name}</span>
          <span className="text-muted-foreground text-xs font-normal">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-muted-foreground flex items-center gap-2 text-xs font-normal">
          <ShieldCheck className="size-3.5" aria-hidden /> {roleText}
        </DropdownMenuLabel>
        {user.hasAccess ? (
          <DropdownMenuItem onSelect={() => router.push(homeFor(user.role))}>Go to my home page</DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

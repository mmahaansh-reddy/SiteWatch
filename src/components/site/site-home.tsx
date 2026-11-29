"use client";

import Link from "next/link";
import {
  BookOpen,
  Camera,
  FileDiff,
  FileStack,
  ListChecks,
  type LucideIcon,
  PackagePlus,
  Receipt,
  ShieldAlert,
  Wallet,
  Wrench,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  ROLE_LABELS,
  type Action,
  type PermissionModule,
} from "@/domain/permissions";
import { useHydrated } from "@/hooks/use-hydrated";
import { usePermissions } from "@/hooks/use-permissions";
import { firstWebPageFor } from "@/lib/nav";

import { DiaryStatusCard } from "@/components/diary/diary-status-card";

import { MyActivities } from "./my-activities";

interface SiteAction {
  label: string;
  icon: LucideIcon;
  module: PermissionModule;
  action: Action;
  /** Plan task that wires the action up ("live" = available now). */
  task: string;
  /** Where the action goes; omitted = scroll to "My activities". */
  href?: string;
}

/** Quick actions for site staff; each appears only if the role is allowed to do it. */
const SITE_ACTIONS: SiteAction[] = [
  { label: "Update progress", icon: ListChecks, module: "schedule", action: "edit", task: "live" },
  { label: "Take photo", icon: Camera, module: "schedule", action: "edit", task: "live" },
  { label: "Raise indent", icon: PackagePlus, module: "materials", action: "request", task: "T11" },
  { label: "Log receipt", icon: PackagePlus, module: "materials", action: "log", task: "T11" },
  { label: "Daily diary", icon: BookOpen, module: "diary", action: "create", task: "live", href: "/diary" },
  { label: "Equipment usage", icon: Wrench, module: "equipment", action: "log", task: "T12" },
  { label: "Log defect", icon: ShieldAlert, module: "warranty", action: "log", task: "T15" },
  { label: "Respond to defect", icon: ShieldAlert, module: "warranty", action: "respond", task: "T15" },
  { label: "Submit invoice", icon: Receipt, module: "budget", action: "request", task: "live", href: "/budget#invoices" },
  { label: "Request change", icon: FileDiff, module: "change_orders", action: "request", task: "live", href: "/change-orders" },
];

/** Read-only areas a site role can look at. */
const VIEW_LINKS: { label: string; icon: LucideIcon; module: PermissionModule; href: string }[] = [
  { label: "Site diary", icon: BookOpen, module: "diary", href: "/diary" },
  { label: "Change orders", icon: FileDiff, module: "change_orders", href: "/change-orders" },
  { label: "My payments", icon: Wallet, module: "payments", href: "/payments" },
  { label: "Budget & invoices", icon: Wallet, module: "budget", href: "/budget" },
  { label: "Documents", icon: FileStack, module: "documents", href: "/documents" },
];

export function SiteHome() {
  const hydrated = useHydrated();
  const { role, roles, can, scope } = usePermissions();

  if (!hydrated) {
    return <div className="bg-muted h-64 animate-pulse rounded-xl" aria-busy="true" />;
  }

  const actions = SITE_ACTIONS.filter((a) => can(a.module, a.action));
  const actionHrefs = new Set(actions.map((a) => a.href).filter(Boolean));
  const views = VIEW_LINKS.filter((v) => can(v.module, "view") && !actionHrefs.has(v.href));
  const webPage = firstWebPageFor(roles);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Today on site</h1>
        <p className="text-muted-foreground text-sm">
          Signed in as {ROLE_LABELS[role]}. You only see actions your role can take.
        </p>
      </div>

      {actions.length > 0 ? (
        <div className="grid grid-cols-2 gap-3">
          {actions.map(({ label, icon: Icon, task, module, action, href }) => {
            const live = task === "live";
            const cls =
              "bg-card flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border p-4 text-center shadow-sm disabled:opacity-70";
            const body = (
              <>
                <Icon className="text-primary size-7" aria-hidden />
                <span className="font-medium">{label}</span>
                <span className="flex flex-wrap justify-center gap-1">
                  {scope(module, action) === "own" ? <Badge variant="outline">own only</Badge> : null}
                  {live ? null : <Badge variant="secondary">{task}</Badge>}
                </span>
              </>
            );
            return href && live ? (
              <Link key={label} href={href} className={cls}>
                {body}
              </Link>
            ) : (
              <button
                key={label}
                type="button"
                disabled={!live}
                onClick={() => document.getElementById("my-activities")?.scrollIntoView({ behavior: "smooth" })}
                title={live ? label : `Coming in ${task}`}
                className={cls}
              >
                {body}
              </button>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="text-muted-foreground text-sm">
            Your role has no site actions. Use the web dashboard instead.
          </CardContent>
        </Card>
      )}

      {views.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-muted-foreground text-sm font-medium">View</h2>
          <div className="grid gap-2">
            {views.map(({ label, icon: Icon, href, module }) => (
              <Link
                key={href}
                href={href}
                className="bg-card hover:bg-accent flex min-h-12 items-center gap-3 rounded-lg border px-4 text-sm font-medium"
              >
                <Icon className="text-muted-foreground size-4" aria-hidden />
                {label}
                {scope(module, "view") === "own" ? (
                  <Badge variant="outline" className="ml-auto">
                    own only
                  </Badge>
                ) : null}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {can("diary", "create") ? <DiaryStatusCard compact /> : null}

      <MyActivities />

      {webPage ? (
        <p className="text-muted-foreground text-center text-sm">
          <Link href={webPage.href} className="text-primary underline-offset-4 hover:underline">
            Open the full web view
          </Link>
        </p>
      ) : null}
    </div>
  );
}

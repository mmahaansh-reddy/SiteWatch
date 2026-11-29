"use client";

import Link from "next/link";
import { Banknote } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMoney } from "@/data/money";
import { useData } from "@/data/store";
import { actualByItem, budgetLine, cashflow } from "@/domain/budget";
import { useMoneyData } from "@/hooks/use-module-data";
import { todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/money";

import { compactINR, MilestoneStatusBadge } from "./money-common";

/** Dashboard: what needs paying, what's coming (FR-14.4) and lines near budget (FR-2.5). */
export function MoneySummaryCard() {
  const status = useMoneyData();
  const { milestones, workOrders, invoices, payments, boq } = useMoney((s) => s);
  const activities = useData((s) => s.activities);
  const vendors = useData((s) => s.vendors);
  const threshold = useData((s) => s.projects[0]?.settings.budgetAlertPct ?? 90);
  const today = todayISO();
  const action = milestones.filter((m) => m.status === "due" || m.status === "approved");
  const flow = cashflow({ milestones, workOrders, invoices, payments, activities }, today, 2);
  const actual = actualByItem(invoices);
  const alerts = boq.map((b) => budgetLine(b, actual.get(b.id) ?? 0, threshold)).filter((l) => l.alert).length;
  const vendorOf = (woId: string) => vendors.find((v) => v.id === workOrders.find((w) => w.id === woId)?.vendorId)?.name ?? "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Banknote className="size-4" aria-hidden /> Payments
        </CardTitle>
        <CardDescription>Milestones to approve or pay, and cash needed this month and next.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status === "loading" && !milestones.length ? (
          <div className="bg-muted h-16 animate-pulse rounded-md" />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              {flow.map((m) => (
                <div key={m.month}>
                  <p className="text-muted-foreground text-xs">{m.label}</p>
                  <p className="text-lg font-semibold tabular-nums">{compactINR(m.dueNow + m.projected)}</p>
                </div>
              ))}
              <div>
                <p className="text-muted-foreground text-xs">Budget alerts</p>
                <p className={`text-lg font-semibold tabular-nums ${alerts ? "text-destructive" : ""}`}>{alerts}</p>
              </div>
            </div>
            {action.length ? (
              <ul className="divide-y">
                {action.slice(0, 5).map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">
                      {m.label} <span className="text-muted-foreground">· {vendorOf(m.workOrderId)}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 tabular-nums">
                      {formatINR(m.amount)} <MilestoneStatusBadge status={m.status} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-xs">No milestones waiting for approval or payment.</p>
            )}
          </>
        )}
        <div className="flex gap-4">
          <Button asChild variant="link" className="px-0">
            <Link href="/payments">Payment schedule →</Link>
          </Button>
          <Button asChild variant="link" className="px-0">
            <Link href="/budget">Budget & BOQ →</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

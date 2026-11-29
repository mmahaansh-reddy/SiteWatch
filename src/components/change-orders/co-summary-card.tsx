"use client";

import Link from "next/link";
import { FileDiff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useChangeOrders } from "@/data/change-orders";
import { cumulativeImpact } from "@/domain/change-orders";
import { useChangeOrderData } from "@/hooks/use-module-data";

import { CoStatusBadge, signedDays, signedINR } from "./change-orders-view";

/** FR-12.5 on the dashboard: cumulative committed impact + what's waiting for the PM. */
export function ChangeOrderSummaryCard() {
  const status = useChangeOrderData();
  const orders = useChangeOrders((s) => s.orders);
  const t = cumulativeImpact(orders);
  const waiting = orders.filter((o) => o.status === "submitted" || o.status === "approved").slice(0, 4);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileDiff className="size-4" aria-hidden /> Change orders
        </CardTitle>
        <CardDescription>Approved scope changes to date, kept apart from the baseline.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status === "loading" && orders.length === 0 ? (
          <div className="bg-muted h-16 animate-pulse rounded-md" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-muted-foreground text-xs">Cost to date</p>
                <p className={`text-xl font-semibold tabular-nums ${t.committedCost > 0 ? "text-destructive" : ""}`}>{signedINR(t.committedCost)}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Schedule to date</p>
                <p className={`text-xl font-semibold tabular-nums ${t.committedDays > 0 ? "text-destructive" : ""}`}>{signedDays(t.committedDays)}</p>
              </div>
            </div>
            {waiting.length > 0 ? (
              <ul className="divide-y">
                {waiting.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate">
                      <span className="text-muted-foreground tabular-nums">{o.number}</span> {o.title}
                    </span>
                    <CoStatusBadge status={o.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-xs">Nothing waiting for a decision.</p>
            )}
          </>
        )}
        <Button asChild variant="link" className="px-0">
          <Link href="/change-orders">Open change orders →</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

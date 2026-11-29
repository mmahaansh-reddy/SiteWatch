"use client";

import Link from "next/link";
import { AlertTriangle, BookOpen, CheckCircle2, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDiary } from "@/data/diary";
import { useData } from "@/data/store";
import { labourSeries, missingDiaryDays, totalHeadcount } from "@/domain/diary";
import { usePermissions } from "@/hooks/use-permissions";
import { useDiaryData } from "@/hooks/use-module-data";
import { addDays, formatDate, todayISO } from "@/lib/dates";

/** Diary at a glance: today's status, missed days (FR-10.5) and the 14-day workforce trend (FR-5.2). */
export function DiaryStatusCard({ compact }: { compact?: boolean }) {
  useDiaryData();
  const entries = useDiary((s) => s.entries);
  const status = useDiary((s) => s.status);
  const project = useData((s) => s.projects[0]);
  const { can } = usePermissions();
  const today = todayISO();
  const from = addDays(today, -14);
  const start = project && project.baselineStart > from ? project.baselineStart : from;
  const todays = entries.find((e) => e.date === today);
  const missing = missingDiaryDays(entries, start, today, today);
  const series = labourSeries(entries, today, 14);
  const peak = Math.max(1, ...series.map((x) => x.headcount ?? 0));
  const lastSubmitted = entries.find((e) => e.status === "submitted");
  const canWrite = can("diary", "create");

  return (
    <Card className={compact ? "gap-3 py-4" : undefined}>
      <CardHeader className={compact ? "px-4" : undefined}>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="size-4" aria-hidden /> Site diary
        </CardTitle>
        {!compact ? <CardDescription>Today&apos;s entry, missed days and workforce (last 14 days).</CardDescription> : null}
      </CardHeader>
      <CardContent className={`space-y-3 text-sm ${compact ? "px-4" : ""}`}>
        {status === "loading" && entries.length === 0 ? (
          <div className="bg-muted h-16 animate-pulse rounded-md" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {todays?.status === "submitted" ? (
                <Badge variant="success">
                  <CheckCircle2 aria-hidden /> Today submitted
                </Badge>
              ) : todays ? (
                <Badge variant="warning">Today: draft</Badge>
              ) : (
                <Badge variant="outline">Today: not started</Badge>
              )}
              {missing.length > 0 ? (
                <Badge variant="destructive">
                  <AlertTriangle aria-hidden /> {missing.length} day{missing.length === 1 ? "" : "s"} missing
                </Badge>
              ) : (
                <Badge variant="secondary">No missed days</Badge>
              )}
              {todays ? (
                <span className="text-muted-foreground flex items-center gap-1 text-xs">
                  <Users className="size-3.5" aria-hidden /> {totalHeadcount(todays.labour)} on site today
                </span>
              ) : null}
            </div>
            <div className="flex h-12 items-end gap-px" role="img" aria-label="Workforce, last 14 days">
              {series.map((x) => (
                <div
                  key={x.date}
                  title={`${formatDate(x.date)}: ${x.headcount === null ? "no diary" : `${x.headcount} people`}`}
                  className={`flex-1 rounded-t-sm ${x.headcount === null ? "bg-destructive/25 h-1" : "bg-primary/80"}`}
                  style={x.headcount === null ? undefined : { height: `${Math.max(6, (x.headcount / peak) * 100)}%` }}
                />
              ))}
            </div>
            {lastSubmitted ? (
              <p className="text-muted-foreground text-xs">
                Last submitted {formatDate(lastSubmitted.date)} by {lastSubmitted.authorName}.
              </p>
            ) : null}
          </>
        )}
        <Button asChild size={compact ? "touch" : "sm"} variant={canWrite && !todays ? "default" : "outline"} className={compact ? "w-full" : ""}>
          <Link href="/diary">{canWrite && !todays ? "Write today's diary" : "Open diary"}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

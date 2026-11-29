"use client";

import * as React from "react";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { removeFromOutbox, retryFailed, useOutbox } from "@/data/outbox";
import { flushOutbox } from "@/data/store";
import { formatDateTime } from "@/lib/dates";

/** Header pill: offline state and edits waiting to sync (NFR-1). Hidden when all is well. */
export function SyncStatus() {
  const online = useOutbox((s) => s.online);
  const syncing = useOutbox((s) => s.syncing);
  const items = useOutbox((s) => s.items);
  const failed = items.filter((i) => i.failed);
  const pending = items.length - failed.length;

  if (online && items.length === 0) return null;

  const label = !online
    ? pending > 0
      ? `Offline · ${pending} waiting`
      : "Offline"
    : failed.length > 0
      ? `${failed.length} not synced`
      : syncing
        ? "Syncing…"
        : `${pending} waiting`;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className={failed.length > 0 ? "border-destructive text-destructive" : "border-amber-500 text-amber-700 dark:text-amber-400"}
          aria-label={label}
        >
          {failed.length > 0 ? (
            <TriangleAlert aria-hidden />
          ) : !online ? (
            <CloudOff aria-hidden />
          ) : (
            <RefreshCw aria-hidden className={syncing ? "animate-spin" : ""} />
          )}
          <span className="hidden sm:inline">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="text-xs font-normal">
          {online
            ? "Saved on this device and sending now."
            : "You're offline. Updates are saved on this device and sent automatically when signal returns."}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="text-muted-foreground px-2 py-1.5 text-sm">Nothing waiting.</p>
        ) : (
          items.map((i) => (
            <div key={i.id} className="px-2 py-1.5 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="truncate font-medium">{i.label}</span>
                <span className="text-muted-foreground shrink-0 text-xs">{formatDateTime(i.createdAt)}</span>
              </div>
              {i.failed ? (
                <div className="text-destructive flex items-center justify-between gap-2 text-xs">
                  <span>{i.failed}</span>
                  <button className="underline" onClick={() => void removeFromOutbox(i.id)}>
                    Discard
                  </button>
                </div>
              ) : null}
            </div>
          ))
        )}
        {online && items.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                void (failed.length > 0 ? retryFailed() : Promise.resolve()).then(() => flushOutbox());
              }}
            >
              <RefreshCw /> {failed.length > 0 ? "Retry failed items" : "Sync now"}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

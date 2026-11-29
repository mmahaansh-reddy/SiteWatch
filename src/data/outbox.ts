"use client";

import { create } from "zustand";

import { idbAll, idbDelete, idbPut } from "./idb";

/**
 * Offline outbox (NFR-1, FR-9.3). Site edits made without signal are stored on the device
 * and sent in order when the connection returns. Writes are idempotent where possible
 * (client-generated ids), so a retry never creates duplicates.
 */
export type OutboxKind = "activity-update" | "remark" | "photo";

export interface OutboxItem {
  id: string;
  kind: OutboxKind;
  projectId: string;
  /** Human label for the pending list, e.g. "Progress: Lintel & sunshade". */
  label: string;
  payload: Record<string, unknown>;
  /** Photo bytes travel separately from the JSON payload. */
  blob?: Blob;
  createdAt: string;
  attempts: number;
  /** Set when the server rejected the item (won't be retried automatically). */
  failed?: string;
}

interface OutboxState {
  items: OutboxItem[];
  online: boolean;
  syncing: boolean;
}

export const useOutbox = create<OutboxState>()(() => ({
  items: [],
  // Assume online for the first render (server and client must match); the real value is
  // read in the browser after mount. Note: Node ≥21 has a `navigator` without `onLine`.
  online: true,
  syncing: false,
}));

export async function loadOutbox() {
  const items = await idbAll<OutboxItem>();
  items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  useOutbox.setState({ items });
}

export async function enqueue(item: Omit<OutboxItem, "createdAt" | "attempts">) {
  const full: OutboxItem = { ...item, createdAt: new Date().toISOString(), attempts: 0 };
  await idbPut(full);
  useOutbox.setState((s) => ({ items: [...s.items, full] }));
}

export async function removeFromOutbox(id: string) {
  await idbDelete(id);
  useOutbox.setState((s) => ({ items: s.items.filter((i) => i.id !== id) }));
}

export async function markFailed(id: string, error: string) {
  const item = useOutbox.getState().items.find((i) => i.id === id);
  if (!item) return;
  const next = { ...item, attempts: item.attempts + 1, failed: error };
  await idbPut(next);
  useOutbox.setState((s) => ({ items: s.items.map((i) => (i.id === id ? next : i)) }));
}

export async function retryFailed() {
  const items = useOutbox.getState().items.map((i) => (i.failed ? { ...i, failed: undefined } : i));
  for (const i of items) await idbPut(i);
  useOutbox.setState({ items });
}

/** Network-level failure (no signal, DNS, timeout) as opposed to a server "no". */
export function isNetworkError(error: unknown): boolean {
  if (typeof window !== "undefined" && navigator.onLine === false) return true;
  const msg = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : String(error ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout/i.test(msg);
}

"use client";

import { useSyncExternalStore } from "react";

import { useSession } from "@/stores/session";

const subscribe = () => () => {};

/** True only in the browser after the first render (never during SSR). */
export function useMounted(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * True once the page is mounted AND the signed-in user's profile and roles are loaded.
 * Every role-dependent component waits on this, so no one ever sees the wrong menu.
 */
export function useHydrated(): boolean {
  const mounted = useMounted();
  const status = useSession((s) => s.status);
  return mounted && status === "ready";
}

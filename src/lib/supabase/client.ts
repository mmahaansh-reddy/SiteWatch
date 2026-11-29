"use client";

import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "./database.types";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

/** Browser Supabase client (singleton). Every query runs as the signed-in user, under RLS. */
export function supabase() {
  if (!client) client = createBrowserClient<Database>(SUPABASE_URL, SUPABASE_KEY);
  return client;
}

export type SupabaseClient = ReturnType<typeof supabase>;

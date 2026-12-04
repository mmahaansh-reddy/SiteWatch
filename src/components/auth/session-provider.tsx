"use client";

import * as React from "react";

import { loadOutbox, useOutbox } from "@/data/outbox";
import { flushOutbox, loadProject } from "@/data/store";
import { supabase } from "@/lib/supabase/client";
import { useSession, type Membership, type ProjectSummary } from "@/stores/session";

/**
 * Profile, memberships and projects for the signed-in user. Exported so screens that
 * create a project can refresh the session.
 */
export async function loadSession(isCancelled: () => boolean = () => false) {
  const sb = supabase();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (isCancelled()) return;
  if (!user) {
    useSession.getState().clear();
    return;
  }
  const [profile, memberships, projects] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, is_platform_admin").eq("id", user.id).maybeSingle(),
    sb.from("project_members").select("project_id, role, vendor_id").eq("user_id", user.id),
    sb.from("projects").select("id, name, location").eq("is_archived", false).order("created_at"),
  ]);
  if (isCancelled()) return;
  const error = profile.error ?? memberships.error ?? projects.error;
  if (error) {
    useSession.getState().setStatus("error", error.message);
    return;
  }
  useSession.getState().setLoaded({
    profile: {
      id: user.id,
      name: profile.data?.full_name ?? user.email ?? "User",
      email: profile.data?.email ?? user.email ?? null,
      isPlatformAdmin: profile.data?.is_platform_admin ?? false,
    },
    memberships: (memberships.data ?? []).map(
      (m): Membership => ({ projectId: m.project_id, role: m.role, vendorId: m.vendor_id }),
    ),
    projects: (projects.data ?? []).map(
      (p): ProjectSummary => ({ id: p.id, name: p.name, location: p.location }),
    ),
  });
}

/**
 * Loads the signed-in user's profile, project roles and projects from Supabase, keeps them
 * in sync with auth changes, and (re)loads project data when the current project changes.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const projectId = useSession((s) => s.currentProjectId);
  const status = useSession((s) => s.status);

  React.useEffect(() => {
    const sb = supabase();
    let cancelled = false;
    const load = () => loadSession(() => cancelled);

    void load();
    const { data: sub } = sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") useSession.getState().clear();
      else if (event === "SIGNED_IN" || event === "USER_UPDATED") void load();
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Project data follows the selected project.
  React.useEffect(() => {
    if (status === "ready") void loadProject(projectId);
  }, [status, projectId]);

  // Pick up changes made by others when the tab regains focus — including my own role/access.
  React.useEffect(() => {
    const onFocus = () => {
      if (useSession.getState().status !== "ready") return;
      void loadSession();
      const id = useSession.getState().currentProjectId;
      if (id) void loadProject(id, { quiet: true });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // FR-8.2: when an Admin changes my role (or adds/removes me), apply it straight away:
  // live via Supabase Realtime, with a slow poll as a fallback if the socket is blocked.
  const myId = useSession((s) => s.profile?.id ?? null);
  React.useEffect(() => {
    if (!myId) return;
    const sb = supabase();
    const refresh = () => {
      void loadSession().then(() => {
        const id = useSession.getState().currentProjectId;
        if (id) void loadProject(id, { quiet: true });
      });
    };
    const channel = sb
      .channel(`my-membership-${myId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_members", filter: `user_id=eq.${myId}` }, refresh)
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadSession();
    }, 120_000);
    return () => {
      window.clearInterval(poll);
      void sb.removeChannel(channel);
    };
  }, [myId]);

  // Offline outbox: restore queued edits, then send them whenever the connection returns.
  React.useEffect(() => {
    useOutbox.setState({ online: navigator.onLine !== false });
    void loadOutbox().then(() => {
      if (useSession.getState().status === "ready") void flushOutbox();
    });
    const goOnline = () => {
      useOutbox.setState({ online: true });
      void flushOutbox();
    };
    const goOffline = () => useOutbox.setState({ online: false });
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const timer = window.setInterval(() => {
      if (navigator.onLine && useOutbox.getState().items.some((i) => !i.failed)) void flushOutbox();
    }, 30_000);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.clearInterval(timer);
    };
  }, []);

  React.useEffect(() => {
    if (status === "ready") void flushOutbox();
  }, [status]);

  return <>{children}</>;
}

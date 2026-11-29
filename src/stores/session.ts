"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Role } from "@/domain/permissions";

/** The signed-in person, from Supabase Auth + public.profiles. */
export interface SessionProfile {
  id: string;
  name: string;
  email: string | null;
  isPlatformAdmin: boolean;
}

export interface Membership {
  projectId: string;
  role: Role;
  vendorId: string | null;
}

export interface ProjectSummary {
  id: string;
  name: string;
  location: string | null;
}

type Status = "loading" | "ready" | "signed_out" | "error";

interface SessionState {
  status: Status;
  error: string | null;
  profile: SessionProfile | null;
  memberships: Membership[];
  projects: ProjectSummary[];
  /** Persisted so people land back on the project they last opened. */
  currentProjectId: string | null;
  setLoaded: (data: { profile: SessionProfile; memberships: Membership[]; projects: ProjectSummary[] }) => void;
  setStatus: (status: Status, error?: string | null) => void;
  setCurrentProject: (id: string) => void;
  clear: () => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      status: "loading",
      error: null,
      profile: null,
      memberships: [],
      projects: [],
      currentProjectId: null,
      setLoaded: ({ profile, memberships, projects }) => {
        const current = get().currentProjectId;
        const valid = projects.some((p) => p.id === current) ? current : (projects[0]?.id ?? null);
        set({ status: "ready", error: null, profile, memberships, projects, currentProjectId: valid });
      },
      setStatus: (status, error = null) => set({ status, error }),
      setCurrentProject: (id) => set({ currentProjectId: id }),
      clear: () => set({ status: "signed_out", profile: null, memberships: [], projects: [] }),
    }),
    {
      name: "sitewatch.session",
      version: 2,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ currentProjectId: s.currentProjectId }),
      migrate: () => ({ currentProjectId: null }),
    },
  ),
);

/** What the rest of the app needs to know about "me" on the current project. */
export interface CurrentUser {
  id: string;
  name: string;
  email: string | null;
  /** Primary role on the current project (drives home page and labels). */
  role: Role;
  /** All roles that apply (membership role + Admin for platform admins). */
  roles: Role[];
  vendorId: string | null;
  isPlatformAdmin: boolean;
  /** False when the user is signed in but not yet added to this project. */
  hasAccess: boolean;
}

const NO_USER: CurrentUser = {
  id: "",
  name: "",
  email: null,
  role: "site_engineer",
  roles: [],
  vendorId: null,
  isPlatformAdmin: false,
  hasAccess: false,
};

export function deriveCurrentUser(
  profile: SessionProfile | null,
  memberships: Membership[],
  projectId: string | null,
): CurrentUser {
  if (!profile) return NO_USER;
  const m = memberships.find((x) => x.projectId === projectId);
  const roles: Role[] = [];
  if (m) roles.push(m.role);
  if (profile.isPlatformAdmin && !roles.includes("admin")) roles.push("admin");
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    role: roles[0] ?? "site_engineer",
    roles,
    vendorId: m?.vendorId ?? null,
    isPlatformAdmin: profile.isPlatformAdmin,
    hasAccess: roles.length > 0,
  };
}

let cache: { key: string; value: CurrentUser } | null = null;

/** Stable (memoised) current user so hooks depending on it don't re-run needlessly. */
export function useCurrentUser(): CurrentUser {
  const profile = useSession((s) => s.profile);
  const memberships = useSession((s) => s.memberships);
  const projectId = useSession((s) => s.currentProjectId);
  const key = `${profile?.id}|${profile?.name}|${profile?.isPlatformAdmin}|${projectId}|${memberships
    .map((m) => `${m.projectId}:${m.role}:${m.vendorId}`)
    .join(",")}`;
  if (!cache || cache.key !== key) cache = { key, value: deriveCurrentUser(profile, memberships, projectId) };
  return cache.value;
}

export function useCurrentProject(): ProjectSummary | null {
  const projects = useSession((s) => s.projects);
  const id = useSession((s) => s.currentProjectId);
  return projects.find((p) => p.id === id) ?? null;
}

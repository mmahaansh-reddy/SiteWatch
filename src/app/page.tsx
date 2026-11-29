"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { homeFor } from "@/domain/permissions";
import { useHydrated } from "@/hooks/use-hydrated";
import { useCurrentUser } from "@/stores/session";

/** Send each role to its home: PM/Admin → dashboard, site roles → mobile site view. */
export default function Home() {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useCurrentUser();

  useEffect(() => {
    if (hydrated) router.replace(user.hasAccess ? homeFor(user.role) : "/dashboard");
  }, [hydrated, router, user.hasAccess, user.role]);

  return null;
}

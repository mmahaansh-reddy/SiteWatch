import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "@/components/auth/login-form";
import { Brand } from "@/components/layout/brand";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="bg-muted/40 flex min-h-dvh flex-col items-center justify-center gap-6 p-4">
      <Brand href="/login" />
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="text-muted-foreground max-w-sm text-center text-xs">
        Site & construction management for Foxsense projects. Access is given by your project Admin.
      </p>
    </div>
  );
}

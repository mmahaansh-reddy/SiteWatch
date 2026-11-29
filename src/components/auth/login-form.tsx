"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";

import { Field, FormError } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase/client";

/**
 * Passwordless sign-in: we email a magic link (and a 6-digit code where the email template
 * includes it). The code path helps on phones where the link opens in a different browser.
 */
export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [step, setStep] = React.useState<"email" | "sent">("email");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    params.get("error") === "link" ? "That sign-in link has expired or was opened in another browser. Request a new one." : null,
  );

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: value,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        shouldCreateUser: true,
      },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setStep("sent");
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError("That code didn't work. Check it, or request a new email.");
    else router.replace(next);
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">{step === "email" ? "Sign in" : "Check your email"}</CardTitle>
        <CardDescription>
          {step === "email"
            ? "We'll email you a sign-in link. No password needed."
            : `We sent a sign-in link to ${email.trim()}. Open it on this device.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {step === "email" ? (
          <form onSubmit={sendLink} className="grid gap-4" noValidate>
            <Field label="Work email" htmlFor="login-email">
              <Input
                id="login-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </Field>
            <FormError message={error} />
            <Button type="submit" size="touch" disabled={busy}>
              <Mail aria-hidden /> {busy ? "Sending…" : "Email me a sign-in link"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="grid gap-4" noValidate>
            <Field label="Or enter the 6-digit code" htmlFor="login-code" hint="Only if your email shows a code.">
              <Input
                id="login-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="text-center text-lg tracking-[0.4em]"
              />
            </Field>
            <FormError message={error} />
            <Button type="submit" size="touch" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Sign in with code"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setStep("email");
                setCode("");
                setError(null);
              }}
            >
              <ArrowLeft aria-hidden /> Use a different email
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

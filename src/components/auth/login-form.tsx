"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, KeyRound, Mail } from "lucide-react";

import { Field, FormError } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SIGN_IN_METHOD } from "@/lib/auth-config";
import { supabase } from "@/lib/supabase/client";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

/** Passwordless sign-in: a 6-digit emailed code (target) or, temporarily, an emailed link. See auth-config.ts. */
export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [step, setStep] = React.useState<"email" | "code">("email");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    params.get("error") === "link"
      ? "That sign-in link has expired or was opened in a different browser. Request a new one here."
      : params.get("error") === "invite"
        ? "That invitation link has expired or was already used. You're still on the project — enter your email below to get a fresh sign-in link."
        : null,
  );
  const linkMode = SIGN_IN_METHOD === "link";
  const [cooldown, setCooldown] = React.useState(0);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const normalized = email.trim().toLowerCase();

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: normalized,
      options: {
        shouldCreateUser: true,
        ...(linkMode
          ? { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` }
          : {}),
      },
    });
    setBusy(false);
    if (error) {
      setError(sendErrorMessage(error, linkMode));
      // Per-address limit: Supabase says how long to wait — count it down on the button.
      const wait = retryAfterSeconds(error.message);
      if (wait) setCooldown(wait);
      return;
    }
    setStep("code");
    setCode("");
    setCooldown(RESEND_SECONDS);
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)) {
      setError(`Enter the ${CODE_LENGTH}-digit code from the email.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.verifyOtp({ email: normalized, token: code, type: "email" });
    setBusy(false);
    if (error) {
      setError("That code is wrong or has expired. Check the latest email, or send a new code.");
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">
          {step === "email" ? "Sign in" : linkMode ? "Check your email" : "Enter your code"}
        </CardTitle>
        <CardDescription>
          {step === "email"
            ? linkMode
              ? "We'll email you a sign-in link. No password needed."
              : "We'll email you a 6-digit sign-in code. No password needed."
            : linkMode
              ? `We emailed a sign-in link to ${normalized}. Open it in this same browser.`
              : `We emailed a 6-digit code to ${normalized}. It expires in a few minutes.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {step === "email" ? (
          <form onSubmit={sendCode} className="grid gap-4" noValidate>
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
              <Mail aria-hidden /> {busy ? "Sending…" : linkMode ? "Email me a sign-in link" : "Email me a code"}
            </Button>
          </form>
        ) : linkMode ? (
          <div className="grid gap-4">
            <p className="text-muted-foreground text-sm">
              Tap <strong>Log In</strong> in the email. If it opens in a different app or browser, request a new
              link from that browser instead.
            </p>
            <FormError message={error} />
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => { setStep("email"); setError(null); }}>
                <ArrowLeft aria-hidden /> Change email
              </Button>
              <Button type="button" variant="link" size="sm" disabled={busy || cooldown > 0} onClick={() => void sendCode()}>
                {cooldown > 0 ? `Resend link in ${cooldown}s` : "Resend link"}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={verifyCode} className="grid gap-4" noValidate>
            <Field label="6-digit code" htmlFor="login-code">
              <Input
                id="login-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={CODE_LENGTH}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
                placeholder="••••••"
                className="h-12 text-center font-mono text-2xl tracking-[0.5em]"
                aria-invalid={!!error}
              />
            </Field>
            <FormError message={error} />
            <Button type="submit" size="touch" disabled={busy || code.length !== CODE_LENGTH}>
              <KeyRound aria-hidden /> {busy ? "Checking…" : "Sign in"}
            </Button>
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                }}
              >
                <ArrowLeft aria-hidden /> Change email
              </Button>
              <Button type="button" variant="link" size="sm" disabled={busy || cooldown > 0} onClick={() => void sendCode()}>
                {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

/** "For security purposes, you can only request this after 23 seconds." → 23 */
function retryAfterSeconds(message: string): number | null {
  const m = message.match(/after (\d+) seconds?/i);
  return m ? Number(m[1]) : null;
}

function sendErrorMessage(error: { message: string; code?: string; status?: number }, linkMode: boolean): string {
  const what = linkMode ? "link" : "code";
  if (error.code === "email_address_not_authorized") {
    return "SiteWatch can't email this address yet. Ask your Admin to finish the email setup.";
  }
  // 1. Same address asked again too soon (default 60 s, set in Supabase → Auth → Rate Limits).
  const wait = retryAfterSeconds(error.message ?? "");
  if (wait) {
    return `A sign-in ${what} was just sent to this address. Check your inbox, or request a new one in ${wait} second${wait === 1 ? "" : "s"}.`;
  }
  // 2. Project-wide hourly email cap (built-in email sender: ~2 per hour, for everyone combined).
  if (error.code === "over_email_send_rate_limit" || /email rate limit/i.test(error.message ?? "")) {
    return `SiteWatch has reached its hourly limit for sign-in emails. Try again later — if you already received a ${what} in the last hour, it may still work.`;
  }
  // 3. Too many requests from this network.
  if (error.status === 429 || error.code === "over_request_rate_limit") {
    return "Too many sign-in attempts from this network. Wait a few minutes and try again.";
  }
  return error.message || `Couldn't send the ${what}. Try again.`;
}

"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Mail, MailCheck } from "lucide-react";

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
  const [showCode, setShowCode] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    params.get("error") === "link" ? "That sign-in link has expired or was opened in another browser. Request a new one." : null,
  );

  async function sendLink(e: React.FormEvent) {
    e.preventDefault?.();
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
            : `We sent a sign-in link to ${email.trim()}.`}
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
          <div className="grid gap-4">
            <div className="bg-muted/60 flex items-start gap-3 rounded-lg p-3 text-sm">
              <MailCheck className="text-primary mt-0.5 size-5 shrink-0" aria-hidden />
              <p>
                Open the email and tap <span className="font-medium">the sign-in link</span>. Use this same
                device and browser — you&apos;ll be signed in automatically. The link works once.
              </p>
            </div>

            {showCode ? (
              <form onSubmit={verifyCode} className="grid gap-3" noValidate>
                <Field label="6-digit code from the email" htmlFor="login-code">
                  <Input
                    id="login-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="text-center text-lg tracking-[0.4em]"
                  />
                </Field>
                <FormError message={error} />
                <Button type="submit" disabled={busy || code.length !== 6}>
                  {busy ? "Checking…" : "Sign in with code"}
                </Button>
              </form>
            ) : (
              <>
                <FormError message={error} />
                <Button type="button" variant="link" className="h-auto justify-start px-0 text-sm" onClick={() => setShowCode(true)}>
                  My email has a 6-digit code instead
                </Button>
              </>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={(e) => void sendLink(e as unknown as React.FormEvent)}>
                Resend email
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStep("email");
                  setShowCode(false);
                  setCode("");
                  setError(null);
                }}
              >
                <ArrowLeft aria-hidden /> Use a different email
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

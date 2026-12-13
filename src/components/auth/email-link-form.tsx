"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { RATE_LIMIT_MESSAGE, SERVICE_ERROR_MESSAGE } from "@/lib/error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function EmailLinkForm({ signup = false }: { signup?: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = signup
        ? await authClient.$fetch("/request-signup-link", {
            method: "POST",
            body: { email: email.trim() },
          })
        : await authClient.requestPasswordReset({
            email: email.trim(),
            redirectTo: "/reset-password",
          });

      if (result.error) {
        const code = "code" in result.error ? result.error.code : undefined;
        if (result.error.status === 429) {
          setError(RATE_LIMIT_MESSAGE);
        } else if (signup && result.error.status === 404) {
          setError("Signup by email is unavailable right now. Contact Feedback Hub support for help.");
        } else if (code === "RESET_PASSWORD_DISABLED") {
          setError("Password reset by email is unavailable right now. Contact Feedback Hub support for help.");
        } else {
          setError(SERVICE_ERROR_MESSAGE);
        }
        return;
      }

      setSent(true);
    } catch {
      setError(SERVICE_ERROR_MESSAGE);
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
        <h1 className="text-xl font-semibold text-gray-900">Check your email</h1>
        <p className="mt-2 text-sm text-gray-500">
          {signup
            ? "If this email can be used to sign up, you’ll receive a signup link from "
            : "If this email matches an active account, you’ll receive a reset link from "}
          <strong>contact@shahkings.com</strong>. Open the link to choose your password.
        </p>
        <Link href="/login" className="mt-4 inline-block text-sm text-blue-600 hover:text-blue-700">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">{signup ? "Create an account" : "Forgot password"}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {signup ? "Enter your email to get a signup link." : "Enter the email address on your Feedback Hub account."}
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Sending…" : signup ? "Send signup link" : "Send reset link"}
        </Button>
      </form>

      <Link href="/login" className="mt-4 block text-center text-sm text-blue-600 hover:text-blue-700">
        Back to sign in
      </Link>
    </div>
  );
}

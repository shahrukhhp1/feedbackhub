"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { ADMIN_PASSWORD_MIN_LENGTH, ADMIN_PASSWORD_MAX_LENGTH } from "@/shared/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function PasswordLinkForm({ signup }: { signup: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("This link is missing or invalid.");
      return;
    }

    if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
      setError(`Password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters`);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);

    try {
      const result = signup
        ? await authClient.$fetch("/sign-up/email", {
            method: "POST",
            body: { email: email.trim(), name: email.trim(), password, signupToken: token },
          })
        : await authClient.resetPassword({ newPassword: password, token });

      if (result.error) {
        setError(result.error.message ?? (signup ? "Failed to create your account." : "Failed to reset password."));
        return;
      }

      if (signup) {
        window.location.replace("/dashboard");
      } else {
        router.push("/login");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">{signup ? "Choose a password" : "Reset password"}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {token ? "Choose a new password for your Feedback Hub account." : "This link is missing, invalid, or expired."}
        </p>
        {!token && (
          <Link href={signup ? "/signup" : "/forgot-password"} className="mt-2 inline-block text-sm text-blue-600 hover:text-blue-700">
            {signup ? "Request a new signup link" : "Request a new reset link"}
          </Link>
        )}
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {signup && (
          <div className="space-y-2">
            <Label htmlFor="email">Email you signed up with</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={ADMIN_PASSWORD_MIN_LENGTH}
            maxLength={ADMIN_PASSWORD_MAX_LENGTH}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={ADMIN_PASSWORD_MIN_LENGTH}
            maxLength={ADMIN_PASSWORD_MAX_LENGTH}
          />
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading || !token}>
          {loading ? "Saving…" : signup ? "Create account" : "Reset password"}
        </Button>
      </form>

      <Link href="/login" className="mt-4 block text-center text-sm text-blue-600 hover:text-blue-700">
        Back to sign in
      </Link>
    </div>
  );
}

export function PasswordLinkPage({ signup = false }: { signup?: boolean }) {
  return (
    <Suspense fallback={<div className="text-center text-sm text-gray-500">Loading…</div>}>
      <PasswordLinkForm signup={signup} />
    </Suspense>
  );
}

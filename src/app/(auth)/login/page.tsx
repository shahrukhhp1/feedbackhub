"use client";

import Link from "next/link";
import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { RATE_LIMIT_MESSAGE, SERVICE_ERROR_MESSAGE } from "@/lib/error-messages";
import { adminApi } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await authClient.signIn.email({ email, password });

      if (result.error) {
        const { code, status } = result.error;
        if (status === 429) {
          setError(RATE_LIMIT_MESSAGE);
        } else if (code === "ACCOUNT_DISABLED") {
          setError("This account is disabled. Contact Feedback Hub support for help.");
        } else if (status === 401) {
          setError("The email or password is incorrect. Please try again.");
        } else {
          setError(SERVICE_ERROR_MESSAGE);
        }
        return;
      }

      const me = await adminApi.getMe();
      const invitation = new URLSearchParams(window.location.hash.slice(1)).get("invite");
      let destination = "/dashboard";
      if (me.user.mustChangePassword) {
        destination = "/change-password";
      } else if (invitation && /^[A-Za-z0-9_-]{43}$/.test(invitation)) {
        destination = `/signup/complete?invite=${encodeURIComponent(invitation)}`;
      }
      window.location.assign(new URL(destination, window.location.origin));
    } catch {
      setError(SERVICE_ERROR_MESSAGE);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Sign in</h1>
        <p className="mt-1 text-sm text-gray-500">Sign in with the email address on your Feedback Hub account.</p>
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
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-xs text-blue-600 hover:text-blue-700">
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading} aria-busy={loading}>
          {loading ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm">
        <Link href="/signup" className="text-blue-600 hover:text-blue-700">
          Create an account
        </Link>
      </p>
    </div>
  );
}

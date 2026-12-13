"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { adminApi } from "@/lib/admin-api";
import { authClient } from "@/lib/auth-client";
import { RATE_LIMIT_MESSAGE, SERVICE_ERROR_MESSAGE } from "@/lib/error-messages";
import { ADMIN_PASSWORD_MIN_LENGTH, ADMIN_PASSWORD_MAX_LENGTH } from "@/shared/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function PasswordLinkForm({ signup, invitation }: { signup: boolean; invitation?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = invitation ?? searchParams.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showNewLink, setShowNewLink] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setShowNewLink(false);

    if (!token) {
      setError("This link is missing or invalid.");
      return;
    }

    if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
      setError(`Use at least ${ADMIN_PASSWORD_MIN_LENGTH} characters for your password.`);
      return;
    }

    if (password !== confirmPassword) {
      setError("The passwords don’t match. Enter the same password in both fields.");
      return;
    }

    setLoading(true);

    try {
      const result = signup
        ? await authClient.$fetch("/sign-up/email", {
            method: "POST",
            body: {
              email: email.trim(), name: email.trim(), password, signupToken: token,
              ...(invitation ? { organizationInvite: true } : {}),
            },
          })
        : await authClient.resetPassword({ newPassword: password, token });

      if (result.error) {
        const code = "code" in result.error ? result.error.code : undefined;
        if (code === "INVALID_SIGNUP_LINK" || code === "INVALID_TOKEN") {
          setError(invitation
            ? "Enter the email address that received the invitation. If the link has expired, ask for a new one."
            : signup
              ? "Enter the email address you signed up with. If the link expired or was already used, request a new one."
              : "This reset link has expired or was already used. Request a new one.");
          setShowNewLink(!invitation);
        } else if (code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
          setError("You already have an account with this email. Go back to sign in.");
        } else if (result.error.status === 429) {
          setError(RATE_LIMIT_MESSAGE);
        } else {
          setError(SERVICE_ERROR_MESSAGE);
        }
        return;
      }

      if (invitation) {
        window.location.reload();
      } else if (signup) {
        window.location.replace("/dashboard");
      } else {
        router.push("/login");
      }
    } catch {
      setError(SERVICE_ERROR_MESSAGE);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">{signup ? "Choose a password" : "Reset password"}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {invitation
            ? "Use the email address that received the invitation to create your account."
            : token ? "Choose a new password for your Feedback Hub account." : "This link is missing, invalid, or expired."}
        </p>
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

        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        {(!token || showNewLink) && (
          <Link href={signup ? "/signup" : "/forgot-password"} className="inline-block text-sm text-blue-600 hover:text-blue-700">
            {signup ? "Request a new signup link" : "Request a new reset link"}
          </Link>
        )}

        <Button type="submit" className="w-full" disabled={loading || !token}>
          {loading ? "Saving…" : signup ? "Create account" : "Reset password"}
        </Button>
      </form>

      <Link href={invitation ? `/login#invite=${encodeURIComponent(invitation)}` : "/login"}
        className="mt-4 block text-center text-sm text-blue-600 hover:text-blue-700">
        {invitation ? "Already have an account? Sign in" : "Back to sign in"}
      </Link>
    </div>
  );
}

function OrganizationInvitationForm({ token }: { token: string }) {
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function acceptInvitation() {
    setError(null);
    setBusy(true);
    try {
      await adminApi.acceptOrganizationInvitation(token);
      router.replace("/team");
    } catch (err) {
      setError(err instanceof Error ? err.message : SERVICE_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  if (isPending) return <p className="text-center text-sm text-gray-500">Loading…</p>;
  if (!session?.user) return <PasswordLinkForm signup invitation={token} />;

  return (
    <div className="space-y-4 rounded-lg border border-gray-200 bg-white p-6">
      <h1 className="text-xl font-semibold text-gray-900">Join your organization</h1>
      <p className="text-sm text-gray-600">You’re signed in as {session.user.email}.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button className="w-full" disabled={busy} onClick={() => void acceptInvitation()}>
        {busy ? "Accepting…" : "Accept invitation"}
      </Button>
      <Link href={`/login#invite=${encodeURIComponent(token)}`}
        className="block text-center text-sm text-blue-600 hover:text-blue-700">
        Sign in with a different email
      </Link>
    </div>
  );
}

function PasswordLinkEntry({ signup }: { signup: boolean }) {
  const invite = useSearchParams().get("invite");
  if (signup && invite) return <OrganizationInvitationForm token={invite} />;
  return <PasswordLinkForm signup={signup} />;
}

export function PasswordLinkPage({ signup = false }: { signup?: boolean }) {
  return (
    <Suspense fallback={<div className="text-center text-sm text-gray-500">Loading…</div>}>
      <PasswordLinkEntry signup={signup} />
    </Suspense>
  );
}

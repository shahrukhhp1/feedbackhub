import { afterEach, expect, it, vi } from "vitest";
import { memoryAdapter } from "better-auth/adapters/memory";
import { getSchema } from "better-auth/db";
import { getTableColumns } from "drizzle-orm";
import { account, session, user, verification } from "@/server/db/schema";

const { pendingEmails, sendMail, storage } = vi.hoisted(() => ({
  pendingEmails: [] as Array<() => Promise<void>>,
  sendMail: vi.fn<(message: { to: string; text: string }) => Promise<void>>(),
  storage: { user: [], account: [], session: [], verification: [] as Array<{ expiresAt: Date }> },
}));

vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => pendingEmails.push(callback),
}));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail }) }));
vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: () => memoryAdapter(storage),
}));
vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
vi.mock("@/server/repositories/users", () => ({ getUserByEmail: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

it("creates a verified, scoped account only after redeeming the signup link", async () => {
  vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_SECRET", "synthetic-signup-test-secret-for-feedback-hub");
  vi.stubEnv("DATABASE_URL", "synthetic-unused");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  vi.stubEnv("SMTP_USER", "feedback@example.com");
  vi.stubEnv("SMTP_PASSWORD", "synthetic-smtp-password");
  vi.stubEnv("SMTP_FROM", "feedback@example.com");
  const { auth } = await import("@/server/auth");
  const authSchema = getSchema(auth.options);
  for (const [table, definition] of Object.entries({ user, account, session, verification })) {
    expect(Object.keys(getTableColumns(definition))).toEqual(
      expect.arrayContaining(Object.keys(authSchema[table]!.fields)),
    );
  }
  const post = (path: string, body: object) =>
    auth.handler(new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify(body),
    }));
  const credentials = {
    email: "owner@example.com",
    name: "App owner",
    password: "synthetic-account-password",
  };

  expect((await post("/sign-up/email", credentials)).ok).toBe(false);
  expect((await post("/request-signup-link", { email: "Owner@Example.com" })).ok).toBe(true);
  await pendingEmails.shift()?.();
  expect(storage.user).toHaveLength(0);
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: credentials.email }));
  const emailBody = sendMail.mock.calls[0]![0].text;
  const signupUrl = new URL(emailBody.split("\n\n")[1]!);
  expect(signupUrl.pathname).toBe("/signup/complete");
  expect([...signupUrl.searchParams.keys()]).toEqual(["token"]);
  const signupToken = signupUrl.searchParams.get("token");
  expect(signupToken).toBeTruthy();
  expect(JSON.stringify(storage.verification)).not.toContain(signupToken!);

  expect((await post("/sign-up/email", {
    ...credentials,
    email: "different@example.com",
    signupToken,
  })).ok).toBe(false);
  const result = await post("/sign-up/email", { ...credentials, signupToken });
  expect(result.ok, await result.clone().text()).toBe(true);
  expect(await result.json()).toMatchObject({
    user: { email: credentials.email, emailVerified: true, role: "admin" },
  });
  expect(storage.user).toHaveLength(1);

  const cookie = result.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  expect(cookie).toBeTruthy();
  const teamResult = await auth.handler(new Request("http://localhost:3000/api/auth/admin/list-users", {
    headers: { Cookie: cookie },
  }));
  expect(teamResult.status).toBe(403);
  expect((await post("/sign-up/email", { ...credentials, signupToken })).ok).toBe(false);

  const secondEmail = "another-owner@example.com";
  expect((await post("/request-signup-link", { email: secondEmail })).ok).toBe(true);
  await pendingEmails.shift()?.();
  const expiredUrl = new URL(sendMail.mock.calls[1]![0].text.split("\n\n")[1]!);
  storage.verification[0]!.expiresAt = new Date(Date.now() - 1000);
  expect((await post("/sign-up/email", {
    ...credentials,
    email: secondEmail,
    signupToken: expiredUrl.searchParams.get("token"),
  })).ok).toBe(false);
  expect(storage.user).toHaveLength(1);
});

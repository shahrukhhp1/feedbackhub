import "server-only";

import { after } from "next/server";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { logger } from "@/server/logging/logger";
import { getUserByEmail } from "@/server/repositories/users";
import { normalizeEmail } from "@/server/security/crypto";
import { ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_MIN_LENGTH } from "@/shared/constants";
import { sendEmail as smtpSendEmail } from "./email";
import { emailSignup } from "./signup";
import { buildAuthTrustedOrigins } from "./trusted-origins";

const env = getEnv();
const sendEmail = smtpSendEmail;
const trustedOrigins = buildAuthTrustedOrigins(env.APP_BASE_URL, env.AUTH_TRUSTED_ORIGINS);

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema,
  }),
  secret: env.AUTH_SECRET,
  baseURL: env.APP_BASE_URL,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    disableSignUp: !sendEmail,
    minPasswordLength: ADMIN_PASSWORD_MIN_LENGTH,
    maxPasswordLength: ADMIN_PASSWORD_MAX_LENGTH,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: sendEmail
      ? async ({ user, url }) => {
          if ("disabledAt" in user && user.disabledAt) return;

          after(async () => {
            try {
              await sendEmail(
                user.email,
                "Reset your Feedback Hub password",
                `Open this link to choose a new password for your Feedback Hub account:\n\n${url}\n\nThe link expires in one hour. If you didn't request a reset, you can ignore this email.`,
              );
            } catch {
              logger.error({}, "Password reset email delivery failed");
            }
          });
        }
      : undefined,
  },
  session: {
    cookieCache: {
      enabled: false,
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "admin",
        input: false,
        returned: true,
      },
      mustChangePassword: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
        returned: true,
      },
      disabledAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => ({
          data: {
            ...user,
            email: normalizeEmail(user.email),
            ...(ctx?.path === "/sign-up/email" ? { emailVerified: true } : {}),
          },
        }),
      },
      update: {
        before: async (user) => {
          if (typeof user.email !== "string") return;
          return {
            data: {
              ...user,
              email: normalizeEmail(user.email),
            },
          };
        },
      },
    },
  },
  plugins: [
    ...(sendEmail ? [emailSignup(sendEmail)] : []),
    nextCookies(),
    {
      id: "account-policy",
      async onRequest(request, ctx) {
        const basePath = ctx.options.basePath ?? "/api/auth";
        if (new URL(request.url).pathname.startsWith(`${basePath}/admin/`)) {
          return { response: new Response(null, { status: 403 }) };
        }
      },
      hooks: {
        before: [
          {
            matcher(ctx) {
              return (
                ctx.path === "/sign-in/email" ||
                ctx.path === "/sign-up/email" ||
                ctx.path === "/request-password-reset" ||
                ctx.path === "/reset-password"
              );
            },
            handler: createAuthMiddleware(async (ctx) => {
              if (typeof ctx.body?.email === "string") {
                ctx.body.email = normalizeEmail(ctx.body.email);
              }
              if (ctx.path === "/sign-in/email" && typeof ctx.body?.email === "string") {
                const user = await getUserByEmail(ctx.body.email);
                if (user?.disabledAt) {
                  throw APIError.from("FORBIDDEN", {
                    code: "ACCOUNT_DISABLED",
                    message: "Account is disabled",
                  });
                }
              }
            }),
          },
        ],
      },
    },
  ],
  advanced: {
    useSecureCookies: env.COOKIE_SECURE,
  },
});

export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;

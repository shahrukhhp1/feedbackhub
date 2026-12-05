import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { defaultRoles, adminAc, userAc } from "better-auth/plugins/admin/access";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { getUserByEmail } from "@/server/repositories/users";
import { normalizeEmail } from "@/server/security/crypto";
import { ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_MIN_LENGTH } from "@/shared/constants";
import { buildAuthTrustedOrigins } from "./trusted-origins";

const env = getEnv();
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
    disableSignUp: true,
    minPasswordLength: ADMIN_PASSWORD_MIN_LENGTH,
    maxPasswordLength: ADMIN_PASSWORD_MAX_LENGTH,
    revokeSessionsOnPasswordReset: true,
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
        before: async (user) => ({
          data: {
            ...user,
            email: normalizeEmail(user.email),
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
    admin({
      roles: {
        ...defaultRoles,
        superadmin: adminAc,
        viewer: userAc,
      },
      defaultRole: "admin",
      adminRoles: ["superadmin", "admin"],
    }),
    nextCookies(),
    {
      id: "email-normalization",
      hooks: {
        before: [
          {
            matcher(ctx) {
              return (
                ctx.path === "/sign-in/email" ||
                ctx.path === "/sign-up/email" ||
                ctx.path === "/admin/create-user" ||
                ctx.path === "/forget-password" ||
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
                  throw new APIError("FORBIDDEN", {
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

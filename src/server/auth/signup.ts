import { after } from "next/server";
import { APIError, createAuthEndpoint, createAuthMiddleware, formCsrfMiddleware } from "better-auth/api";
import { z } from "zod";
import { logger } from "@/server/logging/logger";
import { generateToken, hashToken, normalizeEmail } from "@/server/security/crypto";
import { invitationIdentifier, invitationSchema, invitationTokenSchema } from "./organization-invitation";
import { ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_MIN_LENGTH } from "@/shared/constants";

const signupLifetimeMinutes = 30;
const emailSchema = z.string().trim().pipe(z.email());
const signupCredentials = z.object({
  email: emailSchema,
  password: z.string().min(ADMIN_PASSWORD_MIN_LENGTH).max(ADMIN_PASSWORD_MAX_LENGTH),
  signupToken: invitationTokenSchema,
  organizationInvite: z.literal(true).optional(),
});

function signupIdentifier(email: string, token: string) {
  return `signup:${hashToken(`${email}:${token}`)}`;
}

export function emailSignup(sendEmail: (to: string, subject: string, text: string) => Promise<void>) {
  return {
    id: "email-signup",
    endpoints: {
      requestSignupLink: createAuthEndpoint("/request-signup-link", {
        method: "POST",
        body: z.object({ email: emailSchema }),
        use: [formCsrfMiddleware],
      }, async (ctx) => {
        const email = normalizeEmail(ctx.body.email);
        const adapter = ctx.context.internalAdapter;
        const signupUrl = new URL("/signup/complete", ctx.context.baseURL);

        after(async () => {
          try {
            if (await adapter.findUserByEmail(email)) return;

            const token = generateToken();
            await adapter.createVerificationValue({
              identifier: signupIdentifier(email, token),
              value: email,
              expiresAt: new Date(Date.now() + signupLifetimeMinutes * 60_000),
            });
            signupUrl.searchParams.set("token", token);
            await sendEmail(
              email,
              "Finish signing up for Feedback Hub",
              `Open this link to verify your email and choose a password:\n\n${signupUrl}\n\nThe link expires in ${signupLifetimeMinutes} minutes. If you didn't request this, you can ignore this email.`,
            );
          } catch {
            logger.error({}, "Signup link delivery failed");
          }
        });

        return ctx.json({ status: true });
      }),
    },
    hooks: {
      before: [{
        matcher: (ctx: { path?: string }) => ctx.path === "/sign-up/email",
        handler: createAuthMiddleware(async (ctx) => {
          const result = signupCredentials.safeParse(ctx.body);
          if (!result.success) {
            throw new APIError("BAD_REQUEST", { message: "Enter your signup email and a valid password." });
          }

          const email = normalizeEmail(result.data.email);
          const adapter = ctx.context.internalAdapter;
          const verification = result.data.organizationInvite
            ? await adapter.findVerificationValue(invitationIdentifier(result.data.signupToken))
            : await adapter.consumeVerificationValue(signupIdentifier(email, result.data.signupToken));
          const verifiedEmail = result.data.organizationInvite && verification
            ? invitationSchema.parse(JSON.parse(verification.value)).email
            : verification?.value;
          if (!verification || verifiedEmail !== email || verification.expiresAt.getTime() <= Date.now()) {
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_SIGNUP_LINK",
              message: "Check that you entered the same email address. If the link expired or was already used, request a new one.",
            });
          }

          ctx.body.email = email;
        }),
      }],
    },
    rateLimit: [{
      pathMatcher: (path: string) => path === "/request-signup-link" || path === "/sign-up/email",
      window: 60,
      max: 5,
    }],
  };
}

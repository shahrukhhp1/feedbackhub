import "server-only";

import { createTransport } from "nodemailer";
import { getEnv } from "@/server/env";

const env = getEnv();
const smtp = env.SMTP_HOST && env.SMTP_FROM && env.SMTP_USER && env.SMTP_PASSWORD
  ? {
      from: env.SMTP_FROM,
      transport: createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT ?? 587,
        secure: env.SMTP_PORT === 465,
        requireTLS: env.SMTP_PORT !== 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      }),
    }
  : undefined;

export const sendEmail = smtp
  ? async (to: string, subject: string, text: string) => {
      await smtp.transport.sendMail({ from: smtp.from, to, subject, text });
    }
  : undefined;

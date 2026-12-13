import type { Metadata } from "next";
import { PasswordLinkPage } from "@/components/auth/password-link-form";

export const metadata: Metadata = { referrer: "no-referrer" };

export default function CompleteSignupPage() {
  return <PasswordLinkPage signup />;
}

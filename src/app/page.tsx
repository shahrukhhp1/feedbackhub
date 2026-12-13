import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LandingPage } from "@/components/marketing/landing-page";
import { getSession } from "@/server/auth/session";

const siteUrl = process.env.APP_BASE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  title: "In-app feedback & surveys for mobile and web",
  description:
    "Collect feedback from iOS, Android, and web clients. Schedule surveys, export answers, reply from a shared inbox, and publish app promotions.",
  keywords: [
    "in-app feedback",
    "mobile survey API",
    "website feedback form",
    "customer feedback API",
    "in-app surveys",
    "product feedback platform",
  ],
  openGraph: {
    title: "Feedback Hub — In-app feedback for mobile and web",
    description:
      "Connect your apps through the REST API to show surveys, collect feedback, and sync inbox replies.",
    url: siteUrl,
    siteName: "Feedback Hub",
    type: "website",
    images: [{ url: "/landing/hero-platform.svg", width: 800, height: 520, alt: "Feedback Hub platform overview" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Feedback Hub — In-app feedback for mobile and web",
    description: "Ship feedback and surveys in your app or website with a developer-friendly API.",
  },
  alternates: { canonical: siteUrl },
};

function jsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Feedback Hub",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description:
      "Platform for in-app feedback, remote surveys, and admin inbox replies for mobile and web applications.",
    url: siteUrl,
  };
}

export default async function HomePage() {
  const session = await getSession();
  if (session?.user && !session.user.mustChangePassword) {
    redirect("/dashboard");
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd()) }}
      />
      <LandingPage />
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { FeatureList } from "@/components/marketing/landing-page";

export const metadata: Metadata = {
  title: "In-app surveys, feedback inbox, and app promotions",
  description:
    "Explore Feedback Hub features for mobile apps and websites, including scheduled surveys, a shared feedback inbox, CSV exports, and app cross-promotion.",
  alternates: { canonical: "/features" },
};

export default function FeaturesPage() {
  return (
    <>
      <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
        Feedback and survey tools for mobile apps and websites
      </h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-gray-600">
        Schedule in-app surveys, review responses across your apps, and reply from a shared inbox.
        Connect iOS, Android, and web clients through the Feedback Hub REST API.
      </p>
      <FeatureList />
      <Link href="/developers" className="mt-10 inline-block rounded-lg bg-blue-700 px-5 py-2.5 font-medium text-white hover:bg-blue-800">
        Read the developer integration guide
      </Link>
    </>
  );
}

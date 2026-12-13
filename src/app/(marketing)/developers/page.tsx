import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Feedback API integration for iOS, Android, and web",
  description:
    "Learn how to register installations, sync survey questions and inbox replies, submit feedback, and retrieve promotions with the Feedback Hub REST API.",
  alternates: { canonical: "/developers" },
};

export default function DevelopersPage() {
  return (
    <>
      <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
        Integrate the Feedback Hub REST API
      </h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-gray-600">
        Add surveys and two-way feedback to your iOS app, Android app, or website.
        Your client renders the interface and uses the API to exchange questions, answers, and replies.
      </p>

      <section className="mt-12 max-w-3xl" aria-labelledby="integration-steps">
        <h2 id="integration-steps" className="text-2xl font-semibold">Connect a client</h2>
        <ol className="mt-5 list-decimal space-y-5 pl-6 leading-relaxed text-gray-600">
          <li>
            Register the installation with your app’s client key using <code>POST /api/v1/installations/register</code>.
            Store the returned installation token and send it as an authorization bearer token on subsequent requests.
          </li>
          <li>
            Call <code>GET /api/v1/sync</code> to retrieve eligible survey questions and inbox replies.
            Use the returned cursor on the next sync to continue retrieving replies.
          </li>
          <li>
            Submit survey responses with <code>POST /api/v1/answers</code> or start a feedback thread with{" "}
            <code>POST /api/v1/conversations</code>. Your team can reply from the dashboard inbox.
          </li>
          <li>
            To show cross-promotions, call <code>GET /api/v1/promotions</code> for published cards
            eligible for the installation’s app and platform.
          </li>
        </ol>
      </section>

      <section className="mt-12 max-w-3xl border-t border-gray-200 pt-8" aria-labelledby="integration-examples">
        <h2 id="integration-examples" className="text-2xl font-semibold">Get your app key and request examples</h2>
        <p className="mt-3 leading-relaxed text-gray-600">
          Open your app in the dashboard to find its client key. The Integration page in the dashboard
          includes curl examples for registration, sync, answers, feedback conversations, and promotions.
        </p>
        <Link href="/login" className="mt-5 inline-block font-medium text-blue-700 hover:underline">Sign in to the dashboard</Link>
      </section>
    </>
  );
}

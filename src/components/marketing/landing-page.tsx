import Link from "next/link";
import {
  AdminInboxIllustration,
  FlowSyncIllustration,
  HeroPlatformIllustration,
} from "@/components/marketing/landing-illustrations";
import {
  BarChart3,
  Inbox,
  MessageSquare,
  Shield,
  Smartphone,
  Megaphone,
} from "lucide-react";

const features = [
  {
    icon: Smartphone,
    title: "REST API for mobile and web",
    description:
      "Connect iOS, Android, and web clients with an app key. Each installation gets its own token to sync questions and replies, submit answers, and send feedback.",
  },
  {
    icon: MessageSquare,
    title: "Remote surveys",
    description:
      "Publish or schedule rating, choice, text, and yes/no questions from the dashboard. Connected clients pick up changes on sync.",
  },
  {
    icon: Inbox,
    title: "Two-way inbox",
    description:
      "Follow up on survey answers and general feedback from the inbox. Replies appear in your app or website the next time the client syncs.",
  },
  {
    icon: Shield,
    title: "Organization and app access",
    description:
      "Organization owners can add admins to help manage promotions. Developers get access to specific apps as app admins or viewers.",
  },
  {
    icon: BarChart3,
    title: "Answer review and CSV export",
    description:
      "Filter answers by app and date, inspect individual responses, and export results to CSV.",
  },
  {
    icon: Megaphone,
    title: "Cross-promotions",
    description:
      "Publish promotions for apps in your organization. Connected clients can show eligible cards with links to the app store or website.",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="sticky top-0 z-50 border-b border-gray-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold text-gray-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm text-white">
              FH
            </span>
            Feedback Hub
          </Link>
          <nav
            className="flex items-center gap-6 text-sm text-gray-600 sm:gap-8"
            aria-label="Primary"
          >
            <a href="#features" className="hidden hover:text-gray-900 sm:inline">
              Features
            </a>
            <a href="#how-it-works" className="hidden hover:text-gray-900 md:inline">
              How it works
            </a>
            <a href="#for-developers" className="hidden hover:text-gray-900 lg:inline">
              Developers
            </a>
            <Link href="/login" className="font-medium text-gray-900 hover:text-blue-700">
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-gray-100 bg-gradient-to-b from-blue-50/80 to-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-24">
            <div>
              <p className="mb-4 text-sm font-medium uppercase tracking-wide text-blue-700">
                In-app feedback &amp; surveys
              </p>
              <h1 className="text-4xl font-bold tracking-tight text-gray-900 sm:text-5xl">
                Collect feedback and reply inside your app
              </h1>
              <p className="mt-6 text-lg leading-relaxed text-gray-600">
                Publish surveys, review responses, and follow up in a shared inbox. Connect your
                iOS app, Android app, or website through the Feedback Hub REST API.
              </p>
              <p className="mt-6 text-sm text-gray-500">
                <a href="#how-it-works" className="font-medium text-blue-600 hover:text-blue-700">
                  See how it works
                </a>
              </p>
            </div>
            <div className="relative">
              <HeroPlatformIllustration className="h-auto w-full rounded-2xl border border-gray-200 shadow-lg" />
            </div>
          </div>
        </section>

        <section id="features" className="py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-gray-900">
                Feedback Hub features
              </h2>
            </div>
            <ul className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <li key={feature.title} className="rounded-xl border border-gray-200 p-6">
                    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <Icon className="h-5 w-5" aria-hidden />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-gray-600">
                      {feature.description}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="how-it-works" className="border-y border-gray-100 bg-gray-50 py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
              <div>
                <h2 className="text-3xl font-bold tracking-tight text-gray-900">
                  How to connect an app
                </h2>
                <ol className="mt-8 space-y-4 text-sm text-gray-700">
                  <li className="flex gap-3">
                    <span className="font-semibold text-blue-600">1.</span>
                    Create an app under an organization you own, or get app admin access to an existing app. Copy its client key from the dashboard.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-semibold text-blue-600">2.</span>
                    Register the client installation with the app key and store the returned token.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-semibold text-blue-600">3.</span>
                    Sync active questions and render them in your app or website. Send survey answers or open a conversation for general feedback.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-semibold text-blue-600">4.</span>
                    Reply from the app’s inbox. The client retrieves replies on its next sync.
                  </li>
                </ol>
              </div>
              <FlowSyncIllustration className="h-auto w-full rounded-2xl border border-gray-200 bg-white shadow-md" />
            </div>
          </div>
        </section>

        <section id="for-developers" className="py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
              <AdminInboxIllustration className="order-2 h-auto w-full rounded-2xl border border-gray-200 shadow-md lg:order-1" />
              <div className="order-1 lg:order-2">
                <h2 className="text-3xl font-bold tracking-tight text-gray-900">
                  Integration examples for developers
                </h2>
                <p className="mt-4 text-lg text-gray-600">
                  Sign in and open Integration for curl examples covering registration, sync,
                  survey answers, feedback conversations, and promotions.
                </p>
                <ul className="mt-6 space-y-2 text-sm text-gray-600">
                  <li>• OpenAPI spec and mobile integration guide in the repo</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-gray-100 bg-blue-600 py-16 text-white">
          <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
            <h2 className="text-2xl font-bold sm:text-3xl">
              Open your Feedback Hub dashboard
            </h2>
            <Link href="/login" className="mt-4 inline-block rounded-lg bg-white px-5 py-2 font-medium text-blue-700 hover:bg-blue-50">
              Sign in
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-gray-200 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center px-4 sm:px-6">
          <p>© {new Date().getFullYear()} Feedback Hub. In-app feedback for developers.</p>
        </div>
      </footer>
    </div>
  );
}

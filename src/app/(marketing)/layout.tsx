import Link from "next/link";
import type { ReactNode } from "react";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="border-b border-gray-200">
        <nav aria-label="Primary" className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-5 text-sm sm:px-8">
          <Link href="/" className="mr-auto font-semibold">Feedback Hub</Link>
          <Link href="/features" className="hover:text-blue-700">Features</Link>
          <Link href="/developers" className="hover:text-blue-700">Developers</Link>
          <Link href="/login" className="font-medium text-blue-700 hover:underline">Sign in</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-14 sm:px-8 sm:py-20">
        {children}
      </main>
    </div>
  );
}

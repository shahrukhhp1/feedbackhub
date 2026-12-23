import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { v4 as uuidv4 } from "uuid";
import {
  applyMobileApiCorsHeaders,
  createMobileApiPreflightResponse,
  isMobileApiPath,
} from "@/server/api/cors";
import { isSiteActivityRequest, recordSiteActivity } from "@/server/site-activity";

const VISITOR_COOKIE = "fh_visitor";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const origin = request.headers.get("origin");

  if (isMobileApiPath(pathname) && request.method === "OPTIONS") {
    return createMobileApiPreflightResponse(origin);
  }

  const requestId = request.headers.get("x-request-id") ?? uuidv4();
  const requestHeaders = new Headers(request.headers);
  let visitorId: string | undefined;
  let setVisitorCookie = false;

  if (!isMobileApiPath(pathname)) {
    requestHeaders.delete("x-fh-count-activity");
    if (request.method !== "OPTIONS" && isSiteActivityRequest(pathname, request.headers)) {
      const page = request.method === "GET" && pathname !== "/api" && !pathname.startsWith("/api/")
        ? pathname.slice(0, 160)
        : undefined;
      if (getSessionCookie(request)) {
        requestHeaders.set("x-fh-count-activity", page ?? "1");
      } else if (
        request.cookies.has(VISITOR_COOKIE) ||
        request.headers.has("sec-fetch-mode") ||
        request.headers.get("accept")?.includes("text/html")
      ) {
        visitorId = request.cookies.get(VISITOR_COOKIE)?.value;
        if (!visitorId || !/^[0-9a-f-]{36}$/.test(visitorId)) {
          visitorId = uuidv4();
          setVisitorCookie = true;
        }
        recordSiteActivity("visitors", visitorId, page);
      }
    }
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set("x-request-id", requestId);
  if (setVisitorCookie && visitorId) {
    response.cookies.set(VISITOR_COOKIE, visitorId, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:" || process.env.COOKIE_SECURE === "true",
      path: "/",
    });
  }

  if (!isMobileApiPath(pathname)) {
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    const isPromotionEditor = /^\/promotions\/[^/]+\/[^/]+\/?$/.test(pathname);
    const imageSources = isPromotionEditor ? "'self' data: https:" : "'self' data:";
    response.headers.set(
      "Content-Security-Policy",
      `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src ${imageSources}; font-src 'self'; connect-src 'self'`,
    );
  }

  if (isMobileApiPath(pathname)) {
    applyMobileApiCorsHeaders(response, origin);
  }

  return response;
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|landing/).*)"],
};

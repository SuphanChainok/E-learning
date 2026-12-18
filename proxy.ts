import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "./lib/security.ts";

const ONBOARDING_PATH = "/onboarding/select-company";

const ONBOARDING_EXEMPT_PREFIXES = [
  "/onboarding",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/setup-password",
];

function isOnboardingExemptPath(pathname: string): boolean {
  return ONBOARDING_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function applyNoStoreHeaders(res: NextResponse): NextResponse {
  res.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private, max-age=0",
  );
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Expires", "0");
  return res;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isOnboardingExemptPath(pathname)) {
    return applyNoStoreHeaders(NextResponse.next());
  }

  const sessionToken = request.cookies.get("aag_session")?.value || "";
  if (sessionToken) {
    const payload = readSessionPayload(sessionToken);
    if (payload?.id && payload.hasCompany === false) {
      const redirectUrl = new URL(ONBOARDING_PATH, request.url);
      return applyNoStoreHeaders(NextResponse.redirect(redirectUrl));
    }
  }

  return applyNoStoreHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|images|videos|pdfs|uploads|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|pdf|css|js|map)$).*)",
  ],
};

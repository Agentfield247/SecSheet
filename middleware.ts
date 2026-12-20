import { NextResponse, type NextRequest } from "next/server";
import { shouldBlock } from "./src/core/public-site-guard.ts";

// On the public homepage deployment, the local-only studio and APIs
// return 404 — as if they do not exist. Locally this never triggers.
export function middleware(request: NextRequest) {
  const env = {
    SECSHEET_PUBLIC_SITE: process.env.SECSHEET_PUBLIC_SITE,
    VERCEL: process.env.VERCEL,
  };
  if (shouldBlock(env, request.nextUrl.pathname)) {
    return new NextResponse(null, { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/studio/:path*", "/api/:path*"],
};

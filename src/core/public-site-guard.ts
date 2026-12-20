// Public-site guard.
//
// The homepage is meant to be public (secsheet.ayofe.space); the Local
// Review Studio and its upload/export APIs are meant to run only on the
// user's own machine. When this app is deployed as the public homepage,
// those local-only routes must not be reachable by strangers.
//
// The guard turns on when either:
//   - SECSHEET_PUBLIC_SITE=1 is set (any host), or
//   - the app is running on Vercel (VERCEL=1 is set by Vercel itself),
//     so forgetting the flag cannot accidentally expose the studio.
//
// Locally neither is set, so the studio and APIs work exactly as before.

export interface GuardEnv {
  SECSHEET_PUBLIC_SITE?: string;
  VERCEL?: string;
}

export function isPublicSite(env: GuardEnv): boolean {
  return env.SECSHEET_PUBLIC_SITE === "1" || env.VERCEL === "1";
}

export function isLocalOnlyPath(pathname: string): boolean {
  return (
    pathname === "/studio" ||
    pathname.startsWith("/studio/") ||
    pathname === "/api" ||
    pathname.startsWith("/api/")
  );
}

export function shouldBlock(env: GuardEnv, pathname: string): boolean {
  return isPublicSite(env) && isLocalOnlyPath(pathname);
}

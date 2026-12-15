import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/**
 * Optimistic check only: send visitors without a valid session cookie to /login.
 * Real authorization (roles) happens on the server in every page and action.
 */
export async function proxy(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  let ok = false;
  if (token) {
    try {
      const secret = process.env.SESSION_SECRET ?? "dev-only-secret-change-me-dev-only-secret";
      await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
      ok = true;
    } catch {
      ok = false;
    }
  }
  const { pathname } = request.nextUrl;
  if (!ok && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (ok && (pathname === "/login" || pathname === "/")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico)$).*)"],
};

import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from "next/server";
import authConfig from "@/lib/auth.config";
// Auth.js supports the middleware signature at runtime, but omits it from its overloads.
const auth = NextAuth(authConfig).auth as unknown as NextMiddleware;
export default function middleware(request: NextRequest, event: NextFetchEvent) {
  if (request.method === "POST" && request.nextUrl.pathname === "/api/maintenance/po") return NextResponse.next();
  const local = process.env.LOCAL_APP_URL;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (request.method === "GET" && !request.headers.has("rsc") && local && host?.startsWith("127.0.0.1:")) {
    const origin = new URL(local);
    if (origin.hostname === "localhost" && origin.port === host.split(":")[1]) {
      origin.pathname = request.nextUrl.pathname;
      origin.search = request.nextUrl.search;
      return NextResponse.redirect(origin);
    }
  }
  return auth(request, event);
}
export const config = { matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"] };

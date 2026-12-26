import { NextResponse, type NextRequest } from "next/server";
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const privatePath = /^\/(admin|api|login|player|projector|health)(\/|$)/.test(
    path,
  );
  const headers = new Headers(request.headers);
  headers.delete("x-nonce");
  let csp = "";
  if (
    !/^\/(api|health)(\/|$)/.test(path) &&
    !["/robots.txt", "/sitemap.xml"].includes(path)
  ) {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    const dev = process.env.NODE_ENV !== "production";
    csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; font-src 'self'; connect-src 'self'${dev ? " ws: wss:" : ""}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
  }
  const response = NextResponse.next({ request: { headers } });
  if (csp) response.headers.set("Content-Security-Policy", csp);
  if (process.env.NODE_ENV === "production")
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  if (process.env.SITE_ENV !== "production" || privatePath)
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
export const config = {
  matcher: [
    "/((?!api|health|_next/static|_next/image|brand/|media/|icon.svg|favicon.ico).*)",
  ],
};

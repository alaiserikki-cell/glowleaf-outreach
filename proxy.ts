import { NextRequest, NextResponse } from "next/server";

/** Let an automated tester POST the roster straight to the site root. */
export function proxy(req: NextRequest) {
  if (req.method === "POST" && req.nextUrl.pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/api/campaigns";
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/"] };

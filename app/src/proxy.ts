// A page does not know its own address. It is written here, in a header of the request, and `pageData` takes it to the login.
import { NextResponse, type NextRequest } from "next/server";
import { ASKED } from "./lib/asked.ts";

export function proxy({ headers: sent, nextUrl }: NextRequest) {
  const headers = new Headers(sent);
  headers.set(ASKED, nextUrl.pathname + nextUrl.search); // whatever the browser had written there
  return NextResponse.next({ request: { headers } });
}

/** Never `/api`: with a proxy Next.js cuts a body at 10 MB and gives no error. */
export const config = { matcher: ["/((?!api/|_next/).*)"] };

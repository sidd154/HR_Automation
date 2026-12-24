import { NextResponse } from "next/server";
import {
  isLocalMode,
  LOCAL_DEFAULT_EMAIL,
  LOCAL_DEFAULT_PASSWORD,
  LOCAL_SESSION_COOKIE,
} from "@/lib/mode";

export async function POST(request: Request) {
  if (!isLocalMode()) {
    return NextResponse.json({ error: "Use Supabase Auth in production." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");

  if (
    email !== LOCAL_DEFAULT_EMAIL.toLowerCase() ||
    password !== LOCAL_DEFAULT_PASSWORD
  ) {
    return NextResponse.json(
      { error: `Invalid credentials. Local login is ${LOCAL_DEFAULT_EMAIL} / ${LOCAL_DEFAULT_PASSWORD}` },
      { status: 401 }
    );
  }

  const res = NextResponse.json({ ok: true, email });
  res.cookies.set(LOCAL_SESSION_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

import { NextResponse } from "next/server";
import { isLocalMode, LOCAL_DEFAULT_EMAIL } from "@/lib/mode";

export async function GET() {
  return NextResponse.json({
    local_mode: isLocalMode(),
    default_email: isLocalMode() ? LOCAL_DEFAULT_EMAIL : null,
  });
}

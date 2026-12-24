import { NextResponse } from "next/server";
import { isLocalMode } from "@/lib/mode";

export async function GET() {
  return NextResponse.json({
    local_mode: isLocalMode(),
  });
}

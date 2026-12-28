import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalChats, writeLocalChats } from "@/lib/local-store";
import { isValidUuid } from "@/lib/utils";

export async function GET(
  _req: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const { threadId } = await context.params;
  if (!isValidUuid(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const thread = readLocalChats().find((t) => t.id === threadId);
    if (!thread) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
    return NextResponse.json({ thread });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_threads")
    .select("*")
    .eq("id", threadId)
    .single();
  if (error || !data) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
  return NextResponse.json({ thread: data });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const { threadId } = await context.params;
  if (!isValidUuid(threadId)) {
    return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const threads = readLocalChats().filter((t) => t.id !== threadId);
    writeLocalChats(threads);
    return NextResponse.json({ ok: true });
  }

  const supabase = await createClient();
  const { error } = await supabase.from("chat_threads").delete().eq("id", threadId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

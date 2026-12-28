import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalChats } from "@/lib/local-store";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const threads = readLocalChats()
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .map((t) => ({
        id: t.id,
        title: t.title,
        job_id: t.job_id,
        message_count: (t.messages || []).length,
        created_at: t.created_at,
        updated_at: t.updated_at,
      }));
    return NextResponse.json({ threads });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_threads")
    .select("id, title, job_id, messages, created_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    threads: (data || []).map((t) => ({
      id: t.id,
      title: t.title,
      job_id: t.job_id,
      message_count: Array.isArray(t.messages) ? t.messages.length : 0,
      created_at: t.created_at,
      updated_at: t.updated_at,
    })),
  });
}

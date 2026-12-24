import { createClient } from "@/lib/supabase/server";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb } from "@/lib/local-store";
import type { Job } from "@/lib/types";
import { ChatWidget } from "@/components/ChatWidget";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  let jobs: Job[] = [];
  if (isLocalMode()) {
    jobs = readLocalDb().jobs.filter((j) => j.status !== "archived");
  } else {
    const supabase = await createClient();
    const { data } = await supabase
      .from("jobs")
      .select("*")
      .neq("status", "archived")
      .order("created_at", { ascending: false });
    jobs = (data || []) as Job[];
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">HR AI Chatbot</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Ask why a candidate was rejected or shortlisted, compare applicants, or say &ldquo;pull up [name]&apos;s resume&rdquo;.
        </p>
      </div>

      <ChatWidget jobs={jobs} />
    </div>
  );
}

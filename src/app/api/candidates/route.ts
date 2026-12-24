import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb } from "@/lib/local-store";
import { isValidUuid } from "@/lib/utils";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("job_id");
  const status = searchParams.get("status");
  const q = searchParams.get("q")?.trim().toLowerCase();

  if (isLocalMode()) {
    const db = readLocalDb();
    // Hide candidates belonging to archived or deleted job postings
    const activeJobMap = new Map(
      db.jobs.filter((j) => j.status !== "archived").map((j) => [j.id, j])
    );

    let list = db.candidates
      .filter((c) => activeJobMap.has(c.job_id))
      .map((c) => {
        const job = activeJobMap.get(c.job_id)!;
        return {
          ...c,
          jobs: { id: job.id, title: job.title, status: job.status },
        };
      });

    if (jobId && isValidUuid(jobId)) list = list.filter((c) => c.job_id === jobId);
    if (status && ["shortlisted", "not_selected", "pending", "error"].includes(status)) {
      list = list.filter((c) => c.status === status);
    }
    if (q) {
      list = list.filter(
        (c) =>
          c.full_name.toLowerCase().includes(q) ||
          (c.email || "").toLowerCase().includes(q) ||
          (c.summary || "").toLowerCase().includes(q)
      );
    }
    return NextResponse.json({ candidates: list });
  }

  const supabase = await createClient();
  let query = supabase
    .from("candidates")
    .select("*, jobs!inner(id, title, status)")
    .neq("jobs.status", "archived")
    .order("created_at", { ascending: false });

  if (jobId && isValidUuid(jobId)) query = query.eq("job_id", jobId);
  if (status && ["shortlisted", "not_selected", "pending", "error"].includes(status)) {
    query = query.eq("status", status);
  }
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,summary.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ candidates: data || [] });
}

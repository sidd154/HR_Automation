import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { deleteLocalResumeFile, readLocalDb, writeLocalDb } from "@/lib/local-store";
import { isValidUuid } from "@/lib/utils";

const PatchSchema = z.object({
  status: z.enum(["shortlisted", "not_selected", "pending"]).optional(),
  hr_tag: z.enum(["selected", "maybe", "rejected"]).nullable().optional(),
  hr_feedback: z.string().max(4000).nullable().optional(),
  reasoning: z.string().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid candidate ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const db = readLocalDb();
    const candidate = db.candidates.find((c) => c.id === id);
    if (!candidate) return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
    const job = db.jobs.find((j) => j.id === candidate.job_id);
    return NextResponse.json({ candidate: { ...candidate, jobs: job } });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("candidates")
    .select("*, jobs(id, title, status, description)")
    .eq("id", id)
    .single();

  if (error || !data) return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  return NextResponse.json({ candidate: data });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid candidate ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });

  const hasHrUpdate =
    (parsed.data.hr_tag !== undefined && parsed.data.hr_tag !== null) ||
    (parsed.data.hr_feedback !== undefined &&
      parsed.data.hr_feedback !== null &&
      parsed.data.hr_feedback.trim() !== "");

  if (isLocalMode()) {
    const db = readLocalDb();
    const idx = db.candidates.findIndex((c) => c.id === id);
    if (idx === -1) return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
    const existing = db.candidates[idx];
    db.candidates[idx] = {
      ...existing,
      ...parsed.data,
      // Adding an HR tag or logging feedback automatically marks the candidate as seen
      ...(hasHrUpdate && !existing.resume_viewed_at
        ? { resume_viewed_at: new Date().toISOString() }
        : {}),
    };
    writeLocalDb(db);
    return NextResponse.json({ candidate: db.candidates[idx] });
  }

  const supabase = await createClient();
  const updatePayload: Record<string, unknown> = { ...parsed.data };
  if (hasHrUpdate) {
    const { data: current } = await supabase
      .from("candidates")
      .select("resume_viewed_at")
      .eq("id", id)
      .single();
    if (current && !current.resume_viewed_at) {
      updatePayload.resume_viewed_at = new Date().toISOString();
    }
  }
  const { data, error } = await supabase
    .from("candidates")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ candidate: data });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid candidate ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const db = readLocalDb();
    const target = db.candidates.find((c) => c.id === id);
    if (target?.resume_storage_path) deleteLocalResumeFile(target.resume_storage_path);
    db.candidates = db.candidates.filter((c) => c.id !== id);
    writeLocalDb(db);
    return NextResponse.json({ ok: true });
  }

  const supabase = await createClient();
  const { data: candidate } = await supabase
    .from("candidates")
    .select("resume_storage_path")
    .eq("id", id)
    .single();
  if (candidate?.resume_storage_path) {
    await supabase.storage.from("resumes").remove([candidate.resume_storage_path]);
  }
  const { error } = await supabase.from("candidates").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

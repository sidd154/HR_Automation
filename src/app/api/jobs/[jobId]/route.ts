import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb, writeLocalDb } from "@/lib/local-store";
import { buildCombinedJobDescription } from "@/lib/form-defaults";
import { isValidUuid } from "@/lib/utils";

const FormFieldSchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  label: z.string().min(1).max(120),
  type: z.enum(["text", "email", "tel", "url", "textarea", "select"]),
  required: z.boolean(),
  enabled: z.boolean(),
  options: z.array(z.string()).optional(),
});

const UpdateJobSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  department: z.string().max(120).optional().nullable(),
  location: z.string().max(120).optional().nullable(),
  experience: z.string().max(120).optional().nullable(),
  salary_range: z.string().max(120).optional().nullable(),
  employment_type: z.string().max(80).optional().nullable(),
  description: z.string().min(10).optional(),
  about_role: z.string().optional().nullable(),
  responsibilities: z.string().optional().nullable(),
  qualifications: z.string().optional().nullable(),
  qualification_bullets: z.array(z.string()).optional(),
  form_fields: z.array(FormFieldSchema).optional(),
  linkedin_url: z.string().url().optional().or(z.literal("")).nullable(),
  status: z.enum(["open", "closed", "archived"]).optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const lookupKey = decodeURIComponent(jobId).trim();
  if (!lookupKey) return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const db = readLocalDb();
    const jobIdx = db.jobs.findIndex((j) => j.id === lookupKey || j.slug === lookupKey.toLowerCase());
    if (jobIdx === -1) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const job = db.jobs[jobIdx];
    const candidates = db.candidates
      .filter((c) => c.job_id === job.id)
      .sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1));
    // Mark job as checked when HR opens it so the "new" bubble resets
    db.jobs[jobIdx] = { ...job, last_checked_at: new Date().toISOString() };
    writeLocalDb(db);
    return NextResponse.json({ job: db.jobs[jobIdx], candidates });
  }

  const supabase = await createClient();
  const jobQuery = isValidUuid(lookupKey)
    ? supabase.from("jobs").select("*").eq("id", lookupKey).single()
    : supabase.from("jobs").select("*").eq("slug", lookupKey.toLowerCase()).single();
  const { data: job, error } = await jobQuery;
  if (error || !job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

  const { data: candidates } = await supabase
    .from("candidates")
    .select("*")
    .eq("job_id", job.id)
    .order("match_score", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  await supabase
    .from("jobs")
    .update({ last_checked_at: new Date().toISOString() })
    .eq("id", job.id);

  return NextResponse.json({ job, candidates: candidates || [] });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  if (!isValidUuid(jobId)) return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = UpdateJobSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });

  const patchPayload: Record<string, unknown> = {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };
  // Recompute combined description when editing content fields — NEVER modify `slug` or `id`!
  if (
    parsed.data.about_role !== undefined ||
    parsed.data.responsibilities !== undefined ||
    parsed.data.qualifications !== undefined ||
    parsed.data.qualification_bullets !== undefined
  ) {
    const combined = buildCombinedJobDescription({
      description: parsed.data.description,
      about_role: parsed.data.about_role,
      responsibilities: parsed.data.responsibilities,
      qualifications: parsed.data.qualifications,
      qualification_bullets: parsed.data.qualification_bullets,
    });
    if (combined.length >= 10) {
      patchPayload.description = combined;
    }
  }

  if (isLocalMode()) {
    const db = readLocalDb();
    const idx = db.jobs.findIndex((j) => j.id === jobId);
    if (idx === -1) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    db.jobs[idx] = {
      ...db.jobs[idx],
      ...patchPayload,
      id: db.jobs[idx].id,
      slug: db.jobs[idx].slug,
    };
    if (parsed.data.status === "open") db.settings.no_open_jobs_notified = false;
    writeLocalDb(db);
    return NextResponse.json({ job: db.jobs[idx] });
  }

  const supabase = await createClient();
  delete patchPayload.slug;
  delete patchPayload.id;
  const { data, error } = await supabase
    .from("jobs")
    .update(patchPayload)
    .eq("id", jobId)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (parsed.data.status === "open") {
    await supabase
      .from("app_settings")
      .update({ no_open_jobs_notified: false, updated_at: new Date().toISOString() })
      .eq("id", 1);
  }
  return NextResponse.json({ job: data });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  if (!isValidUuid(jobId)) return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const db = readLocalDb();
    db.jobs = db.jobs.filter((j) => j.id !== jobId);
    db.candidates = db.candidates.filter((c) => c.job_id !== jobId);
    writeLocalDb(db);
    return NextResponse.json({ ok: true });
  }

  const supabase = await createClient();
  const { error } = await supabase.from("jobs").delete().eq("id", jobId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

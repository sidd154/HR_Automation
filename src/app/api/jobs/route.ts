import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { newId, readLocalDb, writeLocalDb } from "@/lib/local-store";
import { buildCombinedJobDescription, DEFAULT_FORM_FIELDS } from "@/lib/form-defaults";
import { generateUniqueSlug } from "@/lib/utils";

const FormFieldSchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  label: z.string().min(1).max(120),
  type: z.enum(["text", "email", "tel", "url", "textarea", "select"]),
  required: z.boolean(),
  enabled: z.boolean(),
  options: z.array(z.string()).optional(),
});

const CreateJobSchema = z.object({
  title: z.string().min(2).max(200),
  department: z.string().max(120).optional().nullable(),
  location: z.string().max(120).optional().nullable(),
  experience: z.string().max(120).optional().nullable(),
  salary_range: z.string().max(120).optional().nullable(),
  employment_type: z.string().max(80).optional().nullable(),
  description: z.string().optional().nullable(),
  about_role: z.string().optional().nullable(),
  responsibilities: z.string().optional().nullable(),
  qualifications: z.string().optional().nullable(),
  qualification_bullets: z.array(z.string()).optional(),
  form_fields: z.array(FormFieldSchema).optional(),
  linkedin_url: z.string().url().optional().or(z.literal("")).nullable(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (isLocalMode()) {
    const db = readLocalDb();
    const enriched = db.jobs.map((job) => {
      const list = db.candidates.filter((c) => c.job_id === job.id);
      const lastCheckedMs = job.last_checked_at ? new Date(job.last_checked_at).getTime() : 0;
      const newCount = list.filter((c) => new Date(c.created_at).getTime() > lastCheckedMs).length;
      return {
        ...job,
        counts: {
          total: list.length,
          shortlisted: list.filter((c) => c.status === "shortlisted").length,
          not_selected: list.filter((c) => c.status === "not_selected").length,
          new_count: newCount,
        },
      };
    });
    // Sort jobs with newly applied candidates since last checked first
    enriched.sort((a, b) => {
      if (b.counts.new_count !== a.counts.new_count) {
        return b.counts.new_count - a.counts.new_count;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    return NextResponse.json({ jobs: enriched });
  }

  const supabase = await createClient();
  const { data: jobs, error } = await supabase
    .from("jobs")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: candidates } = await supabase.from("candidates").select("job_id, status, created_at");
  const stats: Record<string, { total: number; shortlisted: number; not_selected: number; new_count: number }> = {};
  const lastCheckedMap = new Map(
    (jobs || []).map((j) => [j.id, j.last_checked_at ? new Date(j.last_checked_at).getTime() : 0])
  );
  for (const c of candidates || []) {
    if (!stats[c.job_id]) stats[c.job_id] = { total: 0, shortlisted: 0, not_selected: 0, new_count: 0 };
    stats[c.job_id].total += 1;
    if (c.status === "shortlisted") stats[c.job_id].shortlisted += 1;
    if (c.status === "not_selected") stats[c.job_id].not_selected += 1;
    const cutoff = lastCheckedMap.get(c.job_id) ?? 0;
    if (new Date(c.created_at).getTime() > cutoff) stats[c.job_id].new_count += 1;
  }

  const enriched = (jobs || []).map((job) => ({
    ...job,
    counts: stats[job.id] || { total: 0, shortlisted: 0, not_selected: 0, new_count: 0 },
  }));
  enriched.sort((a, b) => {
    if (b.counts.new_count !== a.counts.new_count) {
      return b.counts.new_count - a.counts.new_count;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return NextResponse.json({ jobs: enriched });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = CreateJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid job details", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const bullets = (parsed.data.qualification_bullets || [])
    .map((b) => b.trim())
    .filter(Boolean);

  const combinedDescription = buildCombinedJobDescription({
    description: parsed.data.description,
    about_role: parsed.data.about_role,
    responsibilities: parsed.data.responsibilities,
    qualifications: parsed.data.qualifications,
    qualification_bullets: bullets,
  });

  if (combinedDescription.length < 10) {
    return NextResponse.json(
      { error: "Please provide a job description (at least About the Role)." },
      { status: 400 }
    );
  }

  const formFields =
    parsed.data.form_fields && parsed.data.form_fields.length > 0
      ? parsed.data.form_fields
      : DEFAULT_FORM_FIELDS;

  const jobPayload = {
    title: parsed.data.title.trim(),
    department: parsed.data.department?.trim() || null,
    location: parsed.data.location?.trim() || null,
    experience: parsed.data.experience?.trim() || null,
    salary_range: parsed.data.salary_range?.trim() || null,
    employment_type: parsed.data.employment_type?.trim() || "Full-time",
    description: combinedDescription,
    about_role: parsed.data.about_role?.trim() || combinedDescription,
    responsibilities: parsed.data.responsibilities?.trim() || null,
    qualifications: parsed.data.qualifications?.trim() || null,
    qualification_bullets: bullets,
    form_fields: formFields,
    linkedin_url: parsed.data.linkedin_url?.trim() || null,
    status: "open" as const,
  };

  if (isLocalMode()) {
    const db = readLocalDb();
    const now = new Date().toISOString();
    const slug = generateUniqueSlug(
      jobPayload.title,
      db.jobs.map((j) => j.slug || j.title)
    );
    const job = {
      id: newId(),
      slug,
      ...jobPayload,
      created_at: now,
      updated_at: now,
    };
    db.jobs.unshift(job);
    db.settings.no_open_jobs_notified = false;
    db.settings.updated_at = now;
    writeLocalDb(db);
    return NextResponse.json({ job }, { status: 201 });
  }

  const supabase = await createClient();
  const { data: existingJobs } = await supabase.from("jobs").select("slug");
  const slug = generateUniqueSlug(
    jobPayload.title,
    (existingJobs || []).map((j) => j.slug).filter(Boolean)
  );
  const { data, error } = await supabase
    .from("jobs")
    .insert({ ...jobPayload, slug })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await supabase
    .from("app_settings")
    .update({ no_open_jobs_notified: false, updated_at: new Date().toISOString() })
    .eq("id", 1);

  return NextResponse.json({ job: data }, { status: 201 });
}

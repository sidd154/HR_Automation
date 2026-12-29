import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb } from "@/lib/local-store";
import {
  extractLinkedInJobId,
  normalizeLinkedInProfileUrl,
  normalizeNameFileKey,
  SYNC_CORS_HEADERS,
  verifySyncKey,
} from "@/lib/sync-auth";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: SYNC_CORS_HEADERS });
}

export async function GET(request: Request) {
  if (!verifySyncKey(request)) {
    return NextResponse.json(
      { error: "Unauthorized — invalid or missing x-sync-key header." },
      { status: 401, headers: SYNC_CORS_HEADERS }
    );
  }

  if (isLocalMode()) {
    const db = readLocalDb();
    const openJobs = db.jobs.filter((j) => j.status === "open");
    return NextResponse.json(
      {
        jobs: openJobs.map((job) => {
          const existing = db.candidates.filter((c) => c.job_id === job.id);
          return {
            id: job.id,
            slug: job.slug,
            title: job.title,
            linkedin_url: job.linkedin_url,
            linkedin_job_id: extractLinkedInJobId(job.linkedin_url),
            total_applicants: existing.length,
            dedupe: {
              linkedin_urls: existing
                .map((c) => normalizeLinkedInProfileUrl(c.linkedin_url))
                .filter(Boolean),
              emails: existing
                .map((c) => (c.email || "").toLowerCase().trim())
                .filter(Boolean),
              name_files: existing
                .map((c) => normalizeNameFileKey(c.full_name, c.resume_filename))
                .filter(Boolean),
            },
          };
        }),
      },
      { headers: SYNC_CORS_HEADERS }
    );
  }

  const admin = createAdminClient();
  const { data: openJobs, error } = await admin
    .from("jobs")
    .select("id, slug, title, linkedin_url")
    .eq("status", "open")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500, headers: SYNC_CORS_HEADERS });
  }

  const jobIds = (openJobs || []).map((j) => j.id);
  const { data: candidates } = jobIds.length
    ? await admin
        .from("candidates")
        .select("job_id, full_name, email, linkedin_url, resume_filename")
        .in("job_id", jobIds)
    : { data: [] };

  return NextResponse.json(
    {
      jobs: (openJobs || []).map((job) => {
        const existing = (candidates || []).filter((c) => c.job_id === job.id);
        return {
          id: job.id,
          slug: job.slug,
          title: job.title,
          linkedin_url: job.linkedin_url,
          linkedin_job_id: extractLinkedInJobId(job.linkedin_url),
          total_applicants: existing.length,
          dedupe: {
            linkedin_urls: existing
              .map((c) => normalizeLinkedInProfileUrl(c.linkedin_url))
              .filter(Boolean),
            emails: existing
              .map((c) => (c.email || "").toLowerCase().trim())
              .filter(Boolean),
            name_files: existing
              .map((c) => normalizeNameFileKey(c.full_name, c.resume_filename))
              .filter(Boolean),
          },
        };
      }),
    },
    { headers: SYNC_CORS_HEADERS }
  );
}

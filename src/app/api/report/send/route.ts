import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb, writeLocalDb } from "@/lib/local-store";
import { sendDailyHrReport } from "@/lib/email";
import type { Candidate, Job } from "@/lib/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const onlyUnemailed = body?.only_unemailed !== false;
  const jobId: string | undefined = body?.job_id;

  if (isLocalMode()) {
    const db = readLocalDb();
    const recipient = db.settings.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com";
    const jobs = jobId ? db.jobs.filter((j) => j.id === jobId) : db.jobs.filter((j) => j.status === "open");
    if (jobs.length === 0) return NextResponse.json({ error: "No open job postings to report." }, { status: 400 });

    const jobIds = jobs.map((j) => j.id);
    const candidates = db.candidates.filter(
      (c) =>
        jobIds.includes(c.job_id) &&
        ["shortlisted", "not_selected"].includes(c.status) &&
        (!onlyUnemailed || !c.emailed_at)
    );
    if (candidates.length === 0) {
      return NextResponse.json({
        error: "No analyzed candidates ready to email yet. Upload a PDF resume first!",
      }, { status: 400 });
    }

    if (!process.env.RESEND_API_KEY) {
      const now = new Date().toISOString();
      for (const c of candidates) c.emailed_at = now;
      db.settings.last_report_sent_at = now;
      writeLocalDb(db);
      return NextResponse.json({
        ok: true,
        sent_to: `${recipient} (local dry-run — add RESEND_API_KEY for real email delivery)`,
        count: candidates.length,
      });
    }

    await sendDailyHrReport({ to: recipient, jobs, candidates });
    const now = new Date().toISOString();
    for (const c of candidates) c.emailed_at = now;
    db.settings.last_report_sent_at = now;
    writeLocalDb(db);
    return NextResponse.json({ ok: true, sent_to: recipient, count: candidates.length });
  }

  const supabase = await createClient();
  const { data: settings } = await supabase.from("app_settings").select("*").eq("id", 1).single();
  const recipient = settings?.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com";

  let jobsQuery = supabase.from("jobs").select("*").eq("status", "open");
  if (jobId) jobsQuery = supabase.from("jobs").select("*").eq("id", jobId);
  const { data: jobs } = await jobsQuery;
  if (!jobs || jobs.length === 0) {
    return NextResponse.json({ error: "No open job postings to report." }, { status: 400 });
  }

  const jobIds = jobs.map((j) => j.id);
  let candQuery = supabase
    .from("candidates")
    .select("*")
    .in("job_id", jobIds)
    .in("status", ["shortlisted", "not_selected"]);
  if (onlyUnemailed) candQuery = candQuery.is("emailed_at", null);

  const { data: candidates } = await candQuery;
  if (!candidates || candidates.length === 0) {
    return NextResponse.json({
      error: onlyUnemailed
        ? "No new unemailed analyzed candidates found. Uncheck 'new only' to re-send."
        : "No analyzed candidates found for the selected job(s).",
    }, { status: 400 });
  }

  try {
    await sendDailyHrReport({
      to: recipient,
      jobs: jobs as Job[],
      candidates: candidates as Candidate[],
    });
    const now = new Date().toISOString();
    await supabase.from("candidates").update({ emailed_at: now }).in("id", candidates.map((c) => c.id));
    await supabase.from("app_settings").update({ last_report_sent_at: now, updated_at: now }).eq("id", 1);
    return NextResponse.json({ ok: true, sent_to: recipient, count: candidates.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send email report." },
      { status: 500 }
    );
  }
}

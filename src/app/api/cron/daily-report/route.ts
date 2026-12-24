import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb, writeLocalDb } from "@/lib/local-store";
import { sendDailyHrReport, sendNoOpenJobsNotice } from "@/lib/email";
import type { Candidate, Job } from "@/lib/types";

export const maxDuration = 60;

/**
 * Self-hosted cron endpoint (triggered by your own server crontab or scheduler).
 * Only sends emails when `cron_enabled` is turned ON in Dashboard -> Settings.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isLocalMode()) {
    const db = readLocalDb();
    if (!db.settings.cron_enabled) {
      return NextResponse.json({ status: "skipped_cron_disabled" });
    }

    const recipient = db.settings.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com";
    const openJobs = db.jobs.filter((j) => j.status === "open");

    if (openJobs.length === 0) {
      if (!db.settings.no_open_jobs_notified) {
        await sendNoOpenJobsNotice(recipient);
        db.settings.no_open_jobs_notified = true;
        db.settings.updated_at = new Date().toISOString();
        writeLocalDb(db);
        return NextResponse.json({ status: "stopped_notified_no_open_jobs" });
      }
      return NextResponse.json({ status: "skipped_no_open_jobs" });
    }

    db.settings.no_open_jobs_notified = false;
    const openJobIds = openJobs.map((j) => j.id);
    const newCandidates = db.candidates.filter(
      (c) =>
        openJobIds.includes(c.job_id) &&
        ["shortlisted", "not_selected"].includes(c.status) &&
        !c.emailed_at
    );

    if (newCandidates.length === 0) {
      return NextResponse.json({ status: "skipped_no_new_candidates" });
    }

    await sendDailyHrReport({ to: recipient, jobs: openJobs, candidates: newCandidates });
    const now = new Date().toISOString();
    for (const c of newCandidates) c.emailed_at = now;
    db.settings.last_report_sent_at = now;
    db.settings.updated_at = now;
    writeLocalDb(db);

    return NextResponse.json({ status: "sent", recipient, candidate_count: newCandidates.length });
  }

  const admin = createAdminClient();
  const { data: settings } = await admin.from("app_settings").select("*").eq("id", 1).single();

  if (!settings?.cron_enabled) {
    return NextResponse.json({ status: "skipped_cron_disabled" });
  }

  const recipient = settings?.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com";

  const { data: openJobs } = await admin.from("jobs").select("*").eq("status", "open");
  if (!openJobs || openJobs.length === 0) {
    if (!settings?.no_open_jobs_notified) {
      await sendNoOpenJobsNotice(recipient);
      await admin
        .from("app_settings")
        .update({ no_open_jobs_notified: true, updated_at: new Date().toISOString() })
        .eq("id", 1);
      return NextResponse.json({ status: "stopped_notified_no_open_jobs" });
    }
    return NextResponse.json({ status: "skipped_no_open_jobs" });
  }

  if (settings?.no_open_jobs_notified) {
    await admin
      .from("app_settings")
      .update({ no_open_jobs_notified: false, updated_at: new Date().toISOString() })
      .eq("id", 1);
  }

  const openJobIds = openJobs.map((j) => j.id);
  const { data: newCandidates } = await admin
    .from("candidates")
    .select("*")
    .in("job_id", openJobIds)
    .in("status", ["shortlisted", "not_selected"])
    .is("emailed_at", null);

  if (!newCandidates || newCandidates.length === 0) {
    return NextResponse.json({ status: "skipped_no_new_candidates" });
  }

  await sendDailyHrReport({
    to: recipient,
    jobs: openJobs as Job[],
    candidates: newCandidates as Candidate[],
  });

  const now = new Date().toISOString();
  await admin
    .from("candidates")
    .update({ emailed_at: now })
    .in("id", newCandidates.map((c) => c.id));
  await admin
    .from("app_settings")
    .update({ last_report_sent_at: now, updated_at: now })
    .eq("id", 1);

  return NextResponse.json({ status: "sent", recipient, candidate_count: newCandidates.length });
}

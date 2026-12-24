import { isLocalMode } from "./mode";
import { readLocalDb, writeLocalDb } from "./local-store";
import { createAdminClient } from "./supabase/admin";
import { sendDailyHrReport, sendNoOpenJobsNotice } from "./email";
import type { Candidate, Job } from "./types";

declare global {
  var __hrSchedulerStarted: boolean | undefined;
  var __hrLastRunKey: string | undefined;
}

function getCurrentTimeInZone(timezone: string): { dateStr: string; timeStr: string } {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const timeStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return { dateStr, timeStr };
}

export async function runScheduledReportTick() {
  if (isLocalMode()) {
    const db = readLocalDb();
    if (!db.settings.cron_enabled) return;

    const tz = db.settings.cron_timezone || "Asia/Kolkata";
    const targetTime = db.settings.cron_time || "09:00";
    const { dateStr, timeStr } = getCurrentTimeInZone(tz);
    const runKey = `${dateStr}@${targetTime}`;

    if (timeStr !== targetTime || global.__hrLastRunKey === runKey) return;
    global.__hrLastRunKey = runKey;

    const recipient = db.settings.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com";
    const openJobs = db.jobs.filter((j) => j.status === "open");

    if (openJobs.length === 0) {
      if (!db.settings.no_open_jobs_notified) {
        await sendNoOpenJobsNotice(recipient);
        db.settings.no_open_jobs_notified = true;
        db.settings.updated_at = new Date().toISOString();
        writeLocalDb(db);
      }
      return;
    }

    db.settings.no_open_jobs_notified = false;
    const openJobIds = openJobs.map((j) => j.id);
    const newCandidates = db.candidates.filter(
      (c) =>
        openJobIds.includes(c.job_id) &&
        ["shortlisted", "not_selected"].includes(c.status) &&
        !c.emailed_at
    );

    if (newCandidates.length === 0) return;

    await sendDailyHrReport({ to: recipient, jobs: openJobs, candidates: newCandidates });
    const now = new Date().toISOString();
    for (const c of newCandidates) c.emailed_at = now;
    db.settings.last_report_sent_at = now;
    db.settings.updated_at = now;
    writeLocalDb(db);
    console.log(`[scheduler] Sent daily HR report to ${recipient} (${newCandidates.length} candidates).`);
    return;
  }

  const admin = createAdminClient();
  const { data: settings } = await admin.from("app_settings").select("*").eq("id", 1).single();
  if (!settings?.cron_enabled) return;

  const tz = settings.cron_timezone || "Asia/Kolkata";
  const targetTime = settings.cron_time || "09:00";
  const { dateStr, timeStr } = getCurrentTimeInZone(tz);
  const runKey = `${dateStr}@${targetTime}`;

  if (timeStr !== targetTime || global.__hrLastRunKey === runKey) return;
  global.__hrLastRunKey = runKey;

  const recipient = settings.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com";
  const { data: openJobs } = await admin.from("jobs").select("*").eq("status", "open");

  if (!openJobs || openJobs.length === 0) {
    if (!settings.no_open_jobs_notified) {
      await sendNoOpenJobsNotice(recipient);
      await admin
        .from("app_settings")
        .update({ no_open_jobs_notified: true, updated_at: new Date().toISOString() })
        .eq("id", 1);
    }
    return;
  }

  if (settings.no_open_jobs_notified) {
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

  if (!newCandidates || newCandidates.length === 0) return;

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

  console.log(`[scheduler] Sent daily HR report to ${recipient} (${newCandidates.length} candidates).`);
}

export function startDailyReportScheduler() {
  if (global.__hrSchedulerStarted) return;
  global.__hrSchedulerStarted = true;

  const timer = setInterval(() => {
    void runScheduledReportTick().catch((err) => {
      console.error("[scheduler] Daily report error:", err);
    });
  }, 30_000);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
  console.log("[scheduler] Built-in daily email scheduler started.");
}

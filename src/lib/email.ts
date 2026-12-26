import { Resend } from "resend";
import type { Candidate, Job } from "./types";
import { getAppBaseUrl } from "./utils";

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendDailyHrReport(input: {
  to: string;
  jobs: Job[];
  candidates: Candidate[];
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is missing. Add it in your environment variables.");
  }

  const from = process.env.EMAIL_FROM || "HR Dashboard <onboarding@resend.dev>";
  const appUrl = getAppBaseUrl();
  const resend = new Resend(apiKey);
  const dateLabel = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const shortlisted = input.candidates.filter((c) => c.status === "shortlisted");
  const notSelected = input.candidates.filter((c) => c.status === "not_selected");

  const sectionsHtml = input.jobs
    .map((job) => {
      const jobCandidates = input.candidates.filter((c) => c.job_id === job.id);
      if (jobCandidates.length === 0) return "";
      const jobShort = jobCandidates.filter((c) => c.status === "shortlisted");
      const jobRej = jobCandidates.filter((c) => c.status === "not_selected");

      const renderRows = (list: Candidate[], badgeColor: string, label: string) =>
        list
          .map(
            (c) => `
            <tr>
              <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-weight:600;color:#111827;">
                ${escapeHtml(c.full_name)}
                ${c.email ? `<div style="font-weight:400;font-size:12px;color:#6b7280;">${escapeHtml(c.email)}</div>` : ""}
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;white-space:nowrap;">
                <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;background:${badgeColor};color:#111827;">
                  ${label} · ${c.match_score ?? "—"}/100
                </span>
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-size:13px;color:#374151;line-height:1.5;">
                ${escapeHtml(c.reasoning || c.summary || "No notes provided.")}
                ${c.hr_feedback?.trim() ? `<div style="margin-top:6px;padding:6px 8px;background:#fff7ed;border-left:3px solid #f27127;font-size:12px;color:#9a3412;"><strong>HR Feedback:</strong> ${escapeHtml(c.hr_feedback.trim())}</div>` : ""}
              </td>
            </tr>`
          )
          .join("");

      return `
        <div style="margin-top:24px;">
          <h2 style="margin:0 0 8px;font-size:17px;color:#111827;">${escapeHtml(job.title)}</h2>
          <p style="margin:0 0 12px;font-size:13px;color:#6b7280;">
            ${jobShort.length} shortlisted · ${jobRej.length} not selected
          </p>
          <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
            <thead>
              <tr style="background:#f9fafb;text-align:left;font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em;">
                <th style="padding:10px 12px;border-bottom:1px solid #e5e7eb;">Candidate</th>
                <th style="padding:10px 12px;border-bottom:1px solid #e5e7eb;">Decision</th>
                <th style="padding:10px 12px;border-bottom:1px solid #e5e7eb;">Reasoning</th>
              </tr>
            </thead>
            <tbody>
              ${renderRows(jobShort, "#dcfce7", "Shortlisted")}
              ${renderRows(jobRej, "#fee2e2", "Not Selected")}
            </tbody>
          </table>
        </div>`;
    })
    .join("");

  const html = `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:760px;margin:0 auto;padding:24px;color:#111827;">
    <h1 style="margin:0 0 4px;font-size:22px;">Daily Resume Screening Report</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;">${escapeHtml(dateLabel)} · ${input.candidates.length} new candidates (${shortlisted.length} shortlisted, ${notSelected.length} not selected)</p>
    ${sectionsHtml}
    <div style="margin-top:28px;padding-top:16px;border-top:1px solid #e5e7eb;">
      <a href="${escapeHtml(appUrl)}/dashboard/candidates" style="display:inline-block;padding:10px 16px;background:#111827;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Open HR Dashboard &amp; Chatbot</a>
    </div>
  </div>`;

  const result = await resend.emails.send({
    from,
    to: input.to.split(",").map((s) => s.trim()).filter(Boolean),
    subject: `Daily Resume Screening Report — ${dateLabel} (${shortlisted.length} Shortlisted)`,
    html,
  });

  if (result.error) {
    throw new Error(result.error.message);
  }
  return result.data;
}

export async function sendNoOpenJobsNotice(to: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is missing.");
  }
  const from = process.env.EMAIL_FROM || "HR Dashboard <onboarding@resend.dev>";
  const appUrl = getAppBaseUrl();
  const resend = new Resend(apiKey);

  const result = await resend.emails.send({
    from,
    to: to.split(",").map((s) => s.trim()).filter(Boolean),
    subject: "HR Resume Screening — No Open Job Postings",
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111827;">
        <h2 style="margin:0 0 8px;">No Open Job Postings Found</h2>
        <p style="color:#374151;line-height:1.6;">
          The daily resume screening job checked your HR dashboard and found <strong>0 open job postings</strong>.
          Daily screening emails are now paused automatically until a new job posting is opened.
        </p>
        <p style="margin-top:20px;">
          <a href="${escapeHtml(appUrl)}/dashboard/jobs" style="display:inline-block;padding:10px 16px;background:#111827;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Manage Job Postings</a>
        </p>
      </div>`,
  });

  if (result.error) {
    throw new Error(result.error.message);
  }
  return result.data;
}

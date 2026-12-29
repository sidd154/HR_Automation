import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocalMode } from "@/lib/mode";
import { newId, readLocalDb, saveLocalResumeFile, writeLocalDb } from "@/lib/local-store";
import {
  extractResumeText,
  getResumeContentType,
  getResumeFileKind,
} from "@/lib/resume-parser";
import { analyzeResumeWithDeepSeek } from "@/lib/ollama";
import {
  normalizeLinkedInProfileUrl,
  normalizeNameFileKey,
  SYNC_CORS_HEADERS,
  verifySyncKey,
} from "@/lib/sync-auth";
import { inferNameFromFilename, isValidUuid, sanitizeFilename } from "@/lib/utils";
import type { Candidate } from "@/lib/types";

export const maxDuration = 60;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: SYNC_CORS_HEADERS });
}

export async function POST(request: Request) {
  if (!verifySyncKey(request)) {
    return NextResponse.json(
      { error: "Unauthorized — invalid or missing x-sync-key header." },
      { status: 401, headers: SYNC_CORS_HEADERS }
    );
  }

  const formData = await request.formData();
  const jobId = String(formData.get("job_id") || "").trim();
  const linkLinkedinUrl = String(formData.get("link_linkedin_url") || "").trim();
  const fullNameRaw = String(formData.get("full_name") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const linkedinUrl = String(formData.get("linkedin_url") || "").trim();
  const coverLetter = String(formData.get("cover_letter") || "").trim();
  const extraRaw = String(formData.get("extra_fields") || "{}");
  const fileEntry = formData.get("resume");
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (!isValidUuid(jobId)) {
    return NextResponse.json(
      { error: "Invalid job_id." },
      { status: 400, headers: SYNC_CORS_HEADERS }
    );
  }

  let extraFields: Record<string, string> = {};
  try {
    const parsedExtra = JSON.parse(extraRaw);
    if (parsedExtra && typeof parsedExtra === "object") {
      extraFields = parsedExtra as Record<string, string>;
    }
  } catch {
    extraFields = {};
  }

  const filename = file ? file.name : "";
  if (file) {
    if (getResumeFileKind(filename, file.type) === "unknown") {
      return NextResponse.json(
        { error: "Allowed resume types: .pdf, .doc, .docx" },
        { status: 400, headers: SYNC_CORS_HEADERS }
      );
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Resume file must be 10 MB or smaller." },
        { status: 400, headers: SYNC_CORS_HEADERS }
      );
    }
  }

  const normProfile = normalizeLinkedInProfileUrl(linkedinUrl);
  const normEmail = email.toLowerCase();
  const displayName = fullNameRaw || (filename ? inferNameFromFilename(filename) : "LinkedIn Applicant");
  const normNameFile = normalizeNameFileKey(displayName, filename);

  const isDuplicate = (existing: Array<{ full_name: string; email: string | null; linkedin_url: string | null; resume_filename: string }>) =>
    existing.some((c) => {
      if (normProfile && normalizeLinkedInProfileUrl(c.linkedin_url) === normProfile) return true;
      if (normEmail && (c.email || "").toLowerCase().trim() === normEmail) return true;
      if (normNameFile && normalizeNameFileKey(c.full_name, c.resume_filename) === normNameFile) return true;
      return false;
    });

  let buffer: Buffer | null = null;
  let resumeText = "";
  if (file) {
    buffer = Buffer.from(await file.arrayBuffer());
    try {
      resumeText = await extractResumeText(buffer, filename, file.type);
    } catch {
      resumeText = "";
    }
  }

  const supplementary: string[] = [];
  if (coverLetter) supplementary.push(`Cover Letter:\n${coverLetter}`);
  for (const [k, v] of Object.entries(extraFields)) {
    if (v && String(v).trim()) supplementary.push(`${k}: ${String(v).trim()}`);
  }
  const analysisInputText = [resumeText, ...supplementary].filter(Boolean).join("\n\n");

  if (isLocalMode()) {
    const db = readLocalDb();
    const jobIdx = db.jobs.findIndex((j) => j.id === jobId);
    if (jobIdx === -1) {
      return NextResponse.json({ error: "Job not found." }, { status: 404, headers: SYNC_CORS_HEADERS });
    }
    const job = db.jobs[jobIdx];
    if (job.status !== "open") {
      return NextResponse.json(
        { error: "Cannot sync into a closed or archived job posting." },
        { status: 400, headers: SYNC_CORS_HEADERS }
      );
    }

    if (linkLinkedinUrl && !job.linkedin_url) {
      db.jobs[jobIdx] = { ...job, linkedin_url: linkLinkedinUrl, updated_at: new Date().toISOString() };
    }

    const existing = db.candidates.filter((c) => c.job_id === jobId);
    if (isDuplicate(existing)) {
      if (linkLinkedinUrl && !job.linkedin_url) writeLocalDb(db);
      return NextResponse.json(
        { ok: true, skipped: true, reason: "already_exists" },
        { headers: SYNC_CORS_HEADERS }
      );
    }

    let storagePath = "";
    if (buffer && file) {
      storagePath = `${jobId}/${Date.now()}-${sanitizeFilename(filename)}`;
      saveLocalResumeFile(storagePath, buffer);
    }

    let candidate: Candidate = {
      id: newId(),
      job_id: jobId,
      full_name: displayName,
      email: email || null,
      phone: phone || null,
      linkedin_url: linkedinUrl || null,
      cover_letter: coverLetter || null,
      extra_fields: extraFields,
      source: "upload",
      resume_filename: filename || "no-resume-attached",
      resume_storage_path: storagePath,
      resume_text: analysisInputText,
      status: "pending",
      match_score: null,
      summary: null,
      reasoning: file ? null : "No resume file was attached on LinkedIn.",
      strengths: [],
      gaps: [],
      model_used: null,
      emailed_at: null,
      resume_viewed_at: null,
      created_at: new Date().toISOString(),
    };

    if (analysisInputText) {
      try {
        const analysis = await analyzeResumeWithDeepSeek({
          jobTitle: job.title,
          jobDescription: job.description,
          resumeText: analysisInputText,
          fallbackName: displayName,
        });
        candidate = {
          ...candidate,
          full_name: fullNameRaw || analysis.full_name || displayName,
          email: email || analysis.email || null,
          phone: phone || analysis.phone || null,
          status: analysis.decision,
          match_score: analysis.match_score,
          summary: analysis.summary,
          reasoning: analysis.reasoning,
          strengths: analysis.strengths,
          gaps: analysis.gaps,
          model_used: analysis.model_used,
        };
      } catch (err) {
        candidate.status = "error";
        candidate.reasoning = err instanceof Error ? err.message : "AI analysis failed";
      }
    }

    db.candidates.unshift(candidate);
    writeLocalDb(db);

    return NextResponse.json(
      {
        ok: true,
        skipped: false,
        candidate_id: candidate.id,
        full_name: candidate.full_name,
        status: candidate.status,
        match_score: candidate.match_score,
      },
      { headers: SYNC_CORS_HEADERS }
    );
  }

  // Supabase mode
  const admin = createAdminClient();
  const { data: job, error: jobErr } = await admin.from("jobs").select("*").eq("id", jobId).single();
  if (jobErr || !job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404, headers: SYNC_CORS_HEADERS });
  }
  if (job.status !== "open") {
    return NextResponse.json(
      { error: "Cannot sync into a closed or archived job posting." },
      { status: 400, headers: SYNC_CORS_HEADERS }
    );
  }
  if (linkLinkedinUrl && !job.linkedin_url) {
    await admin
      .from("jobs")
      .update({ linkedin_url: linkLinkedinUrl, updated_at: new Date().toISOString() })
      .eq("id", jobId);
  }

  const { data: existing } = await admin
    .from("candidates")
    .select("full_name, email, linkedin_url, resume_filename")
    .eq("job_id", jobId);

  if (isDuplicate(existing || [])) {
    return NextResponse.json(
      { ok: true, skipped: true, reason: "already_exists" },
      { headers: SYNC_CORS_HEADERS }
    );
  }

  let storagePath = "";
  if (buffer && file) {
    storagePath = `${jobId}/${Date.now()}-${sanitizeFilename(filename)}`;
    const { error: upErr } = await admin.storage
      .from("resumes")
      .upload(storagePath, buffer, {
        contentType: getResumeContentType(filename),
        upsert: false,
      });
    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 500, headers: SYNC_CORS_HEADERS });
    }
  }

  let analysisPatch: Record<string, unknown> = {
    status: "pending",
    reasoning: file ? null : "No resume file was attached on LinkedIn.",
  };

  if (analysisInputText) {
    try {
      const analysis = await analyzeResumeWithDeepSeek({
        jobTitle: job.title,
        jobDescription: job.description,
        resumeText: analysisInputText,
        fallbackName: displayName,
      });
      analysisPatch = {
        full_name: fullNameRaw || analysis.full_name || displayName,
        email: email || analysis.email || null,
        phone: phone || analysis.phone || null,
        status: analysis.decision,
        match_score: analysis.match_score,
        summary: analysis.summary,
        reasoning: analysis.reasoning,
        strengths: analysis.strengths,
        gaps: analysis.gaps,
        model_used: analysis.model_used,
      };
    } catch (err) {
      analysisPatch = {
        status: "error",
        reasoning: err instanceof Error ? err.message : "AI analysis failed",
      };
    }
  }

  const { data: inserted, error: insErr } = await admin
    .from("candidates")
    .insert({
      job_id: jobId,
      full_name: displayName,
      email: email || null,
      phone: phone || null,
      linkedin_url: linkedinUrl || null,
      cover_letter: coverLetter || null,
      extra_fields: extraFields,
      source: "upload",
      resume_filename: filename || "no-resume-attached",
      resume_storage_path: storagePath,
      resume_text: analysisInputText,
      ...analysisPatch,
    })
    .select("id, full_name, status, match_score")
    .single();

  if (insErr || !inserted) {
    return NextResponse.json(
      { error: insErr?.message || "Failed to save candidate." },
      { status: 500, headers: SYNC_CORS_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      skipped: false,
      candidate_id: inserted.id,
      full_name: inserted.full_name,
      status: inserted.status,
      match_score: inserted.match_score,
    },
    { headers: SYNC_CORS_HEADERS }
  );
}

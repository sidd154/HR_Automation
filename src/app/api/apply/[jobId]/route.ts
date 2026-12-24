import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocalMode } from "@/lib/mode";
import { newId, readLocalDb, saveLocalResumeFile, writeLocalDb } from "@/lib/local-store";
import { extractTextFromPdf } from "@/lib/pdf";
import { analyzeResumeWithDeepSeek } from "@/lib/ollama";
import { inferNameFromFilename, isValidUuid, sanitizeFilename } from "@/lib/utils";
import type { Candidate } from "@/lib/types";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId: jobIdOrSlug } = await context.params;
  const lookupKey = decodeURIComponent(jobIdOrSlug).trim();
  if (!lookupKey) return NextResponse.json({ error: "Invalid job link." }, { status: 400 });

  const formData = await request.formData();
  const fullName = String(formData.get("full_name") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const linkedinUrl = String(formData.get("linkedin_url") || "").trim();
  const coverLetter = String(formData.get("cover_letter") || "").trim();
  const extraRaw = String(formData.get("extra_fields") || "{}");
  let extraFields: Record<string, string> = {};
  try {
    const parsedExtra = JSON.parse(extraRaw);
    if (parsedExtra && typeof parsedExtra === "object") {
      extraFields = parsedExtra as Record<string, string>;
    }
  } catch {
    extraFields = {};
  }

  const file = formData.get("resume");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please upload your resume." }, { status: 400 });
  }

  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === "application/pdf" || lowerName.endsWith(".pdf");
  const isDoc = lowerName.endsWith(".doc") || lowerName.endsWith(".docx");
  if (!isPdf && !isDoc) {
    return NextResponse.json(
      { error: "Allowed file types: .pdf, .doc, .docx" },
      { status: 400 }
    );
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "File must be 10 MB or smaller." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  let resumeText = "";
  if (isPdf) {
    try {
      resumeText = await extractTextFromPdf(buffer);
    } catch {
      resumeText = "";
    }
  }

  // Enrich resume text passed to DeepSeek with cover letter & custom field answers
  const supplementary: string[] = [];
  if (coverLetter) supplementary.push(`Cover Letter:\n${coverLetter}`);
  for (const [k, v] of Object.entries(extraFields)) {
    if (v && v.trim()) supplementary.push(`${k}: ${v.trim()}`);
  }
  const analysisInputText = [resumeText, ...supplementary].filter(Boolean).join("\n\n");
  const displayName = fullName || inferNameFromFilename(file.name);

  if (isLocalMode()) {
    const db = readLocalDb();
    const job = db.jobs.find(
      (j) => j.id === lookupKey || j.slug === lookupKey.toLowerCase()
    );
    if (!job || job.status !== "open") {
      return NextResponse.json({ error: "This job posting is closed or does not exist." }, { status: 404 });
    }
    const jobId = job.id;
    const storagePath = `${jobId}/${Date.now()}-${sanitizeFilename(file.name)}`;
    saveLocalResumeFile(storagePath, buffer);

    let candidate: Candidate = {
      id: newId(),
      job_id: jobId,
      full_name: displayName,
      email: email || null,
      phone: phone || null,
      linkedin_url: linkedinUrl || null,
      cover_letter: coverLetter || null,
      extra_fields: extraFields,
      source: "apply_link",
      resume_filename: file.name,
      resume_storage_path: storagePath,
      resume_text: analysisInputText,
      status: "pending",
      match_score: null,
      summary: null,
      reasoning: null,
      strengths: [],
      gaps: [],
      model_used: null,
      emailed_at: null,
      created_at: new Date().toISOString(),
    };

    try {
      const analysis = await analyzeResumeWithDeepSeek({
        jobTitle: job.title,
        jobDescription: job.description,
        resumeText: analysisInputText,
        fallbackName: displayName,
      });
      candidate = {
        ...candidate,
        full_name: fullName || analysis.full_name || displayName,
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

    db.candidates.unshift(candidate);
    writeLocalDb(db);
    return NextResponse.json({ ok: true, message: "Application submitted! Thank you for applying." });
  }

  const admin = createAdminClient();
  const jobQuery = isValidUuid(lookupKey)
    ? admin.from("jobs").select("*").eq("id", lookupKey).single()
    : admin.from("jobs").select("*").eq("slug", lookupKey.toLowerCase()).single();
  const { data: job, error: jobError } = await jobQuery;
  if (jobError || !job || job.status !== "open") {
    return NextResponse.json({ error: "This job posting is closed or does not exist." }, { status: 404 });
  }
  const jobId = job.id as string;
  const storagePath = `${jobId}/${Date.now()}-${sanitizeFilename(file.name)}`;

  const { error: uploadError } = await admin.storage
    .from("resumes")
    .upload(storagePath, buffer, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });
  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });

  let analysisPatch: Record<string, unknown> = { status: "pending" };
  try {
    const analysis = await analyzeResumeWithDeepSeek({
      jobTitle: job.title,
      jobDescription: job.description,
      resumeText: analysisInputText,
      fallbackName: displayName,
    });
    analysisPatch = {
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

  const { error: insertError } = await admin.from("candidates").insert({
    job_id: jobId,
    full_name: displayName,
    email: email || null,
    phone: phone || null,
    linkedin_url: linkedinUrl || null,
    cover_letter: coverLetter || null,
    extra_fields: extraFields,
    source: "apply_link",
    resume_filename: file.name,
    resume_storage_path: storagePath,
    resume_text: analysisInputText,
    ...analysisPatch,
  });
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });

  return NextResponse.json({ ok: true, message: "Application submitted! Thank you for applying." });
}

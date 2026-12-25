import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { newId, readLocalDb, saveLocalResumeFile, writeLocalDb } from "@/lib/local-store";
import { extractResumeText, getResumeContentType, getResumeFileKind } from "@/lib/resume-parser";
import { analyzeResumeWithDeepSeek } from "@/lib/ollama";
import { inferNameFromFilename, isValidUuid, sanitizeFilename } from "@/lib/utils";
import type { Candidate } from "@/lib/types";

export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await request.formData();
  const jobId = String(formData.get("job_id") || "");
  const files = formData.getAll("files").filter((f): f is File => f instanceof File);

  if (!isValidUuid(jobId)) {
    return NextResponse.json({ error: "Please select a valid job posting." }, { status: 400 });
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "Please upload at least one PDF resume." }, { status: 400 });
  }

  const results: Array<{
    filename: string;
    ok: boolean;
    candidate_id?: string;
    full_name?: string;
    status?: string;
    match_score?: number | null;
    error?: string;
  }> = [];

  if (isLocalMode()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job) return NextResponse.json({ error: "Job posting not found." }, { status: 404 });

    for (const file of files) {
      if (getResumeFileKind(file.name, file.type) === "unknown") {
        results.push({ filename: file.name, ok: false, error: "Allowed types: .pdf, .doc, .docx" });
        continue;
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const storagePath = `${jobId}/${Date.now()}-${sanitizeFilename(file.name)}`;
      saveLocalResumeFile(storagePath, buffer);

      let resumeText = "";
      try {
        resumeText = await extractResumeText(buffer, file.name, file.type);
      } catch {
        resumeText = "";
      }

      const fallbackName = inferNameFromFilename(file.name);
      let candidate: Candidate = {
        id: newId(),
        job_id: jobId,
        full_name: fallbackName,
        email: null,
        phone: null,
        linkedin_url: null,
        source: "upload",
        resume_filename: file.name,
        resume_storage_path: storagePath,
        resume_text: resumeText,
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
          resumeText,
          fallbackName,
        });
        candidate = {
          ...candidate,
          full_name: analysis.full_name || fallbackName,
          email: analysis.email || null,
          phone: analysis.phone || null,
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
      results.push({
        filename: file.name,
        ok: true,
        candidate_id: candidate.id,
        full_name: candidate.full_name,
        status: candidate.status,
        match_score: candidate.match_score,
      });
    }

    writeLocalDb(db);
    return NextResponse.json({ results });
  }

  const supabase = await createClient();
  const { data: job, error: jobError } = await supabase.from("jobs").select("*").eq("id", jobId).single();
  if (jobError || !job) return NextResponse.json({ error: "Job posting not found." }, { status: 404 });

  for (const file of files) {
    if (getResumeFileKind(file.name, file.type) === "unknown") {
      results.push({ filename: file.name, ok: false, error: "Allowed types: .pdf, .doc, .docx" });
      continue;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const storagePath = `${jobId}/${Date.now()}-${sanitizeFilename(file.name)}`;

    const { error: uploadError } = await supabase.storage
      .from("resumes")
      .upload(storagePath, buffer, {
        contentType: getResumeContentType(file.name),
        upsert: false,
      });
    if (uploadError) {
      results.push({ filename: file.name, ok: false, error: uploadError.message });
      continue;
    }

    let resumeText = "";
    try {
      resumeText = await extractResumeText(buffer, file.name, file.type);
    } catch {
      resumeText = "";
    }

    const fallbackName = inferNameFromFilename(file.name);
    let candidateRow: Record<string, unknown> = {
      job_id: jobId,
      full_name: fallbackName,
      source: "upload",
      resume_filename: file.name,
      resume_storage_path: storagePath,
      resume_text: resumeText,
      status: "pending",
    };

    try {
      const analysis = await analyzeResumeWithDeepSeek({
        jobTitle: job.title,
        jobDescription: job.description,
        resumeText,
        fallbackName,
      });
      candidateRow = {
        ...candidateRow,
        full_name: analysis.full_name || fallbackName,
        email: analysis.email || null,
        phone: analysis.phone || null,
        status: analysis.decision,
        match_score: analysis.match_score,
        summary: analysis.summary,
        reasoning: analysis.reasoning,
        strengths: analysis.strengths,
        gaps: analysis.gaps,
        model_used: analysis.model_used,
      };
    } catch (err) {
      candidateRow = {
        ...candidateRow,
        status: "error",
        reasoning: err instanceof Error ? err.message : "AI analysis failed",
      };
    }

    const { data: inserted, error: insertError } = await supabase
      .from("candidates")
      .insert(candidateRow)
      .select("id, full_name, status, match_score")
      .single();

    if (insertError || !inserted) {
      results.push({ filename: file.name, ok: false, error: insertError?.message || "Failed to save candidate." });
      continue;
    }

    results.push({
      filename: file.name,
      ok: true,
      candidate_id: inserted.id,
      full_name: inserted.full_name,
      status: inserted.status,
      match_score: inserted.match_score,
    });
  }

  return NextResponse.json({ results });
}

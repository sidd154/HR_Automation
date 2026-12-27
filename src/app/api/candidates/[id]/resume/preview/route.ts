import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb, readLocalResumeFile, writeLocalDb } from "@/lib/local-store";
import {
  extractDocxPreviewHtml,
  extractResumeText,
  getResumeFileKind,
} from "@/lib/resume-parser";
import { isValidUuid } from "@/lib/utils";

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid candidate ID" }, { status: 400 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let filename = "";
  let fileBuffer: Buffer | null = null;
  let storedText = "";

  if (isLocalMode()) {
    const db = readLocalDb();
    const idx = db.candidates.findIndex((c) => c.id === id);
    if (idx === -1) return NextResponse.json({ error: "Resume not found" }, { status: 404 });
    const candidate = db.candidates[idx];
    filename = candidate.resume_filename;
    storedText = candidate.resume_text || "";
    fileBuffer = readLocalResumeFile(candidate.resume_storage_path);
    if (fileBuffer && !candidate.resume_viewed_at) {
      db.candidates[idx] = { ...candidate, resume_viewed_at: new Date().toISOString() };
      writeLocalDb(db);
    }
  } else {
    const supabase = await createClient();
    const { data: candidate, error } = await supabase
      .from("candidates")
      .select("resume_filename, resume_storage_path, resume_text, resume_viewed_at")
      .eq("id", id)
      .single();
    if (error || !candidate) return NextResponse.json({ error: "Resume not found" }, { status: 404 });
    filename = candidate.resume_filename;
    storedText = candidate.resume_text || "";
    const { data: blob } = await supabase.storage
      .from("resumes")
      .download(candidate.resume_storage_path);
    if (blob) {
      fileBuffer = Buffer.from(await blob.arrayBuffer());
      if (!candidate.resume_viewed_at) {
        await supabase
          .from("candidates")
          .update({ resume_viewed_at: new Date().toISOString() })
          .eq("id", id);
      }
    }
  }

  if (!fileBuffer) {
    return NextResponse.json({ error: "Resume file missing from storage" }, { status: 404 });
  }

  const kind = getResumeFileKind(filename);
  if (kind === "pdf") {
    return NextResponse.json({ kind: "pdf" });
  }

  if (kind === "docx") {
    try {
      const html = await extractDocxPreviewHtml(fileBuffer);
      if (html.trim()) {
        return NextResponse.json({ kind: "docx", html });
      }
    } catch {
      // Fall back to extracted plain text below
    }
  }

  if (kind === "doc" || kind === "docx") {
    try {
      const text = (await extractResumeText(fileBuffer, filename)) || storedText;
      const html = text
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
        .join("");
      return NextResponse.json({
        kind,
        html: html || "<p><em>No readable text found in this document.</em></p>",
      });
    } catch {
      return NextResponse.json({
        kind,
        html: `<p>${escapeHtml(storedText || "Could not preview this document. Please download it to view.").replace(/\n/g, "<br/>")}</p>`,
      });
    }
  }

  return NextResponse.json({ error: "Unsupported file format for preview" }, { status: 400 });
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb, readLocalResumeFile, writeLocalDb } from "@/lib/local-store";
import { getResumeContentType } from "@/lib/resume-parser";
import { isValidUuid } from "@/lib/utils";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid candidate ID" }, { status: 400 });

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const download = new URL(request.url).searchParams.get("download") === "1";

  if (isLocalMode()) {
    const db = readLocalDb();
    const idx = db.candidates.findIndex((c) => c.id === id);
    if (idx === -1) return NextResponse.json({ error: "Resume not found" }, { status: 404 });
    const candidate = db.candidates[idx];
    const fileBuffer = readLocalResumeFile(candidate.resume_storage_path);
    if (!fileBuffer) return NextResponse.json({ error: "Resume missing from local storage" }, { status: 404 });

    if (!download && !candidate.resume_viewed_at) {
      db.candidates[idx] = { ...candidate, resume_viewed_at: new Date().toISOString() };
      writeLocalDb(db);
    }

    const disposition = download
      ? `attachment; filename="${candidate.resume_filename.replace(/"/g, "")}"`
      : `inline; filename="${candidate.resume_filename.replace(/"/g, "")}"`;

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": getResumeContentType(candidate.resume_filename),
        "Content-Disposition": disposition,
        "Cache-Control": "private, max-age=60",
      },
    });
  }

  const supabase = await createClient();
  const { data: candidate, error } = await supabase
    .from("candidates")
    .select("resume_filename, resume_storage_path, resume_viewed_at")
    .eq("id", id)
    .single();
  if (error || !candidate) return NextResponse.json({ error: "Resume not found" }, { status: 404 });

  if (!download && !candidate.resume_viewed_at) {
    await supabase
      .from("candidates")
      .update({ resume_viewed_at: new Date().toISOString() })
      .eq("id", id);
  }

  const { data: blob, error: dlError } = await supabase.storage
    .from("resumes")
    .download(candidate.resume_storage_path);
  if (dlError || !blob) return NextResponse.json({ error: "Could not load file from storage" }, { status: 500 });

  const disposition = download
    ? `attachment; filename="${candidate.resume_filename.replace(/"/g, "")}"`
    : `inline; filename="${candidate.resume_filename.replace(/"/g, "")}"`;

  return new NextResponse(await blob.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": getResumeContentType(candidate.resume_filename),
      "Content-Disposition": disposition,
      "Cache-Control": "private, max-age=60",
    },
  });
}

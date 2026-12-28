import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { newId, readLocalChats, readLocalDb, writeLocalChats, writeLocalDb } from "@/lib/local-store";
import { ollamaChat, type OllamaMessage } from "@/lib/ollama";
import type { CandidateHrTag, ChatMessageItem, ResumeAttachmentCard } from "@/lib/types";

export const maxDuration = 60;

const ActionItemSchema = z.object({
  candidate_id: z.string().min(1),
  hr_tag: z.enum(["selected", "maybe", "rejected"]).nullable().optional(),
  hr_feedback: z.string().max(4000).nullable().optional(),
});

const ChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1),
      })
    )
    .min(1),
  job_id: z.string().optional().nullable(),
  thread_id: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = ChatSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid chat request" }, { status: 400 });

  const lastUserMessage = parsed.data.messages[parsed.data.messages.length - 1]?.content || "";

  let jobsList: Array<{ id: string; title: string; status: string; location: string | null; description: string }> = [];
  let list: Array<{
    id: string;
    job_id: string;
    full_name: string;
    email: string | null;
    phone?: string | null;
    linkedin_url?: string | null;
    cover_letter?: string | null;
    extra_fields?: Record<string, string>;
    status: "pending" | "shortlisted" | "not_selected" | "error";
    hr_tag?: CandidateHrTag;
    hr_feedback?: string | null;
    match_score: number | null;
    reasoning: string | null;
    strengths: string[];
    gaps: string[];
    resume_filename: string;
    resume_text: string;
    job_title: string;
  }> = [];

  if (isLocalMode()) {
    const db = readLocalDb();
    const activeJobs = db.jobs.filter((j) => j.status !== "archived");
    const activeJobIds = new Set(activeJobs.map((j) => j.id));
    jobsList = parsed.data.job_id
      ? activeJobs.filter((j) => j.id === parsed.data.job_id)
      : activeJobs;
    const rawCandidates = parsed.data.job_id
      ? db.candidates.filter((c) => c.job_id === parsed.data.job_id && activeJobIds.has(c.job_id))
      : db.candidates.filter((c) => activeJobIds.has(c.job_id));
    list = rawCandidates
      .sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1))
      .slice(0, 60)
      .map((c) => ({
        ...c,
        job_title: activeJobs.find((j) => j.id === c.job_id)?.title || "Role",
      }));
  } else {
    const supabase = await createClient();
    let jobsQuery = supabase
      .from("jobs")
      .select("id, title, status, location, description")
      .neq("status", "archived");
    if (parsed.data.job_id) jobsQuery = jobsQuery.eq("id", parsed.data.job_id);
    const { data: jobs } = await jobsQuery;
    jobsList = jobs || [];

    let candidatesQuery = supabase
      .from("candidates")
      .select("id, job_id, full_name, email, phone, linkedin_url, cover_letter, extra_fields, status, hr_tag, hr_feedback, match_score, reasoning, strengths, gaps, resume_filename, resume_text, jobs!inner(title, status)")
      .neq("jobs.status", "archived")
      .order("match_score", { ascending: false, nullsFirst: false })
      .limit(60);
    if (parsed.data.job_id) candidatesQuery = candidatesQuery.eq("job_id", parsed.data.job_id);
    const { data: candidates } = await candidatesQuery;
    list = (candidates || []).map((c) => ({
      id: c.id,
      job_id: c.job_id,
      full_name: c.full_name,
      email: c.email,
      phone: c.phone || null,
      linkedin_url: c.linkedin_url || null,
      cover_letter: c.cover_letter || null,
      extra_fields: (c.extra_fields as Record<string, string>) || {},
      status: c.status,
      hr_tag: c.hr_tag || null,
      hr_feedback: c.hr_feedback || null,
      match_score: c.match_score,
      reasoning: c.reasoning,
      strengths: Array.isArray(c.strengths) ? c.strengths : [],
      gaps: Array.isArray(c.gaps) ? c.gaps : [],
      resume_filename: c.resume_filename,
      resume_text: c.resume_text || "",
      job_title: Array.isArray(c.jobs)
        ? c.jobs[0]?.title || "Role"
        : (c.jobs as { title?: string } | null)?.title || "Role",
    }));
  }

  const lowerMsg = lastUserMessage.toLowerCase();
  const matchedCandidates = list.filter((c) => {
    const full = c.full_name.toLowerCase().trim();
    if (!full) return false;
    if (lowerMsg.includes(full)) return true;
    const parts = full.split(/\s+/).filter((p) => p.length >= 3);
    return parts.some((part) =>
      new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lastUserMessage)
    );
  });

  const wantsResume = /(pull\s*up|show|open|view|fetch|get|display|attach|send)\b[\s\S]*\b(resume|cv|pdf|profile)\b|\b(resume|cv|pdf)\b[\s\S]*\b(for|of)\b/i.test(
    lastUserMessage
  );

  const contextLines: string[] = ["=== JOB POSTINGS ==="];
  for (const j of jobsList) {
    contextLines.push(
      `- [${j.status.toUpperCase()}] ${j.title} (${j.location || "Location unspecified"}): ${j.description.slice(0, 600)}`
    );
  }
  contextLines.push("\n=== CANDIDATES ===");
  for (const c of list) {
    const extraPairs = Object.entries(c.extra_fields || {})
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
      .map(([k, v]) => `${k}: ${String(v).trim()}`);
    const contactParts = [
      `Email: ${c.email || "—"}`,
      c.phone ? `Phone: ${c.phone}` : null,
      c.linkedin_url ? `LinkedIn: ${c.linkedin_url}` : null,
    ].filter(Boolean);
    const appFieldsStr = extraPairs.length > 0 ? ` | Application Fields: ${extraPairs.join("; ")}` : "";
    const coverStr = c.cover_letter?.trim() ? ` | Cover Letter: ${c.cover_letter.trim().slice(0, 600)}` : "";

    const feedbackStr = c.hr_feedback?.trim() ? ` | HR Feedback: ${c.hr_feedback.trim()}` : "";

    contextLines.push(
      `ID: ${c.id} | Name: ${c.full_name} | Job: ${c.job_title} | AI Decision: ${c.status} | HR Manual Tag: ${c.hr_tag || "none"}${feedbackStr} | Score: ${c.match_score ?? "N/A"}/100 | ${contactParts.join(" | ")}${appFieldsStr}${coverStr} | Reasoning: ${c.reasoning || "—"} | Strengths: ${c.strengths.join("; ")} | Gaps: ${c.gaps.join("; ")}`
    );
    if (matchedCandidates.some((m) => m.id === c.id) && c.resume_text) {
      contextLines.push(`  [Full Resume Excerpt for ${c.full_name}]: ${c.resume_text.slice(0, 3500)}`);
    }
  }

  const systemPrompt = `You are the Pixel Studios HR Recruiting Assistant powered by DeepSeek.
Answer strictly using the job postings and candidate screening data provided below.
- When asked why a candidate was rejected or shortlisted, cite their exact score, AI decision, HR manual tag (if set), strengths, gaps, and reasoning against the job description.
- Clearly distinguish between the AI Decision (shortlisted/not_selected) and the HR Manual Tag (selected / maybe (50-50) / rejected / none) whenever asked who HR tagged or selected/rejected.
- You also have WRITE ACCESS to update a candidate's HR Manual Tag or HR Feedback when the user explicitly asks you to do so (e.g., "tag Priya as 50-50", "mark Rahul selected", "reject Karthik", "add feedback for Shravan: good SQL skills").
  When applying one or more updates, confirm what you updated in plain text AND append a single line at the very end of your reply:
  ACTIONS_JSON: [{"candidate_id":"<id>","hr_tag":"selected|maybe|rejected|null","hr_feedback":"<feedback text>"}]
  (Omit any property you are not changing. Do NOT mention ACTIONS_JSON in prose.)
- When asked to compare candidates, produce a clear, structured comparison.
- When asked to pull up a candidate's resume, confirm you've attached their interactive resume card below and give a brief snapshot of their profile.
- Never invent candidate details that are not in the data. If no candidates are uploaded yet, tell the user clearly.
- Format your responses cleanly with short paragraphs, bullet points, or compact tables — do not output raw HTML tags.

Also, if the user asks to view/pull up one or more specific candidates' resumes (or asks in detail about a single candidate's resume), end your reply with a marker line on its own:
RESUME_IDS: <comma-separated candidate IDs>
Do NOT mention the marker format in prose.

${contextLines.join("\n")}`;

  const llmMessages: OllamaMessage[] = [
    { role: "system", content: systemPrompt },
    ...parsed.data.messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
  ];

  try {
    const { content, model } = await ollamaChat(llmMessages, { temperature: 0.2 });
    let replyText = content;
    const idSet = new Set<string>();
    const appliedActions: Array<{ candidate_name: string; summary: string }> = [];

    const actionsMatch = replyText.match(/\n?ACTIONS_JSON:\s*(\[[\s\S]*?\])\s*$/i);
    if (actionsMatch) {
      replyText = replyText.replace(actionsMatch[0], "").trim();
      try {
        const rawActions = JSON.parse(actionsMatch[1]);
        const validActions = z.array(ActionItemSchema).safeParse(rawActions);
        if (validActions.success) {
          const now = new Date().toISOString();
          if (isLocalMode()) {
            const db = readLocalDb();
            for (const act of validActions.data) {
              const idx = db.candidates.findIndex((c) => c.id === act.candidate_id);
              if (idx === -1) continue;
              const existing = db.candidates[idx];
              const patch: Record<string, unknown> = {};
              const parts: string[] = [];
              if (act.hr_tag !== undefined) {
                patch.hr_tag = act.hr_tag;
                parts.push(`Tag → ${act.hr_tag === "maybe" ? "50-50" : act.hr_tag ?? "cleared"}`);
              }
              if (act.hr_feedback !== undefined) {
                patch.hr_feedback = act.hr_feedback?.trim() || null;
                parts.push("Feedback saved");
              }
              if (parts.length > 0) {
                if (!existing.resume_viewed_at && (patch.hr_tag || patch.hr_feedback)) {
                  patch.resume_viewed_at = now;
                }
                db.candidates[idx] = { ...existing, ...patch };
                appliedActions.push({
                  candidate_name: existing.full_name,
                  summary: parts.join(" · "),
                });
              }
            }
            if (appliedActions.length > 0) writeLocalDb(db);
          } else {
            const supabase = await createClient();
            for (const act of validActions.data) {
              const target = list.find((c) => c.id === act.candidate_id);
              if (!target) continue;
              const patch: Record<string, unknown> = {};
              const parts: string[] = [];
              if (act.hr_tag !== undefined) {
                patch.hr_tag = act.hr_tag;
                parts.push(`Tag → ${act.hr_tag === "maybe" ? "50-50" : act.hr_tag ?? "cleared"}`);
              }
              if (act.hr_feedback !== undefined) {
                patch.hr_feedback = act.hr_feedback?.trim() || null;
                parts.push("Feedback saved");
              }
              if (parts.length > 0) {
                if (patch.hr_tag || patch.hr_feedback) {
                  patch.resume_viewed_at = now;
                }
                const { error: upErr } = await supabase
                  .from("candidates")
                  .update(patch)
                  .eq("id", act.candidate_id);
                if (!upErr) {
                  appliedActions.push({
                    candidate_name: target.full_name,
                    summary: parts.join(" · "),
                  });
                }
              }
            }
          }
        }
      } catch {
        // Ignore malformed action JSON
      }
    }

    const markerMatch = replyText.match(/\n?RESUME_IDS:\s*([^\n]+)$/i);
    if (markerMatch) {
      replyText = replyText.replace(markerMatch[0], "").trim();
      for (const rawId of markerMatch[1].split(",")) {
        const clean = rawId.trim();
        if (clean) idSet.add(clean);
      }
    }
    if (wantsResume) {
      for (const m of matchedCandidates) idSet.add(m.id);
    }

    const resumes: ResumeAttachmentCard[] = list
      .filter((c) => idSet.has(c.id))
      .slice(0, 4)
      .map((c) => ({
        id: c.id,
        full_name: c.full_name,
        job_title: c.job_title,
        status: c.status,
        match_score: c.match_score,
        resume_filename: c.resume_filename,
        reasoning: c.reasoning,
        strengths: c.strengths,
        gaps: c.gaps,
      }));

    const nowIso = new Date().toISOString();
    const userMsgItem: ChatMessageItem = {
      role: "user",
      content: lastUserMessage,
      created_at: nowIso,
    };
    const assistantMsgItem: ChatMessageItem = {
      role: "assistant",
      content: replyText,
      resumes,
      actions_applied: appliedActions,
      created_at: nowIso,
    };

    const autoTitle =
      lastUserMessage.trim().replace(/\s+/g, " ").slice(0, 48) || "HR Chat";
    let savedThreadId = parsed.data.thread_id || null;
    let savedThreadTitle = autoTitle;

    try {
      if (isLocalMode()) {
        const threads = readLocalChats();
        const existingIdx = savedThreadId
          ? threads.findIndex((t) => t.id === savedThreadId)
          : -1;
        if (existingIdx !== -1) {
          threads[existingIdx].messages.push(userMsgItem, assistantMsgItem);
          threads[existingIdx].updated_at = nowIso;
          savedThreadTitle = threads[existingIdx].title;
        } else {
          savedThreadId = newId();
          threads.unshift({
            id: savedThreadId,
            title: autoTitle,
            job_id: parsed.data.job_id || null,
            messages: [userMsgItem, assistantMsgItem],
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
        writeLocalChats(threads);
      } else {
        const supabase = await createClient();
        if (savedThreadId) {
          const { data: existing } = await supabase
            .from("chat_threads")
            .select("id, title, messages")
            .eq("id", savedThreadId)
            .single();
          if (existing) {
            const prevMsgs = Array.isArray(existing.messages) ? existing.messages : [];
            const nextMsgs = [...prevMsgs, userMsgItem, assistantMsgItem].slice(-100);
            await supabase
              .from("chat_threads")
              .update({ messages: nextMsgs, updated_at: nowIso })
              .eq("id", savedThreadId);
            savedThreadTitle = existing.title;
          } else {
            savedThreadId = null;
          }
        }
        if (!savedThreadId) {
          const { data: created } = await supabase
            .from("chat_threads")
            .insert({
              title: autoTitle,
              job_id: parsed.data.job_id || null,
              messages: [userMsgItem, assistantMsgItem],
              updated_at: nowIso,
            })
            .select("id, title")
            .single();
          if (created) {
            savedThreadId = created.id;
            savedThreadTitle = created.title;
          }
        }
      }
    } catch {
      // Non-fatal: still return the AI reply even if thread persistence fails
    }

    return NextResponse.json({
      reply: replyText,
      model,
      resumes,
      actions_applied: appliedActions,
      thread_id: savedThreadId,
      thread_title: savedThreadTitle,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reach Ollama DeepSeek API." },
      { status: 500 }
    );
  }
}

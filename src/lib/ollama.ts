import { z } from "zod";
import type { AnalysisResult } from "./types";

const AnalysisSchema = z.object({
  full_name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  decision: z.enum(["shortlisted", "not_selected"]),
  match_score: z.number().min(0).max(100),
  summary: z.string().min(1),
  reasoning: z.string().min(1),
  strengths: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
});

export interface OllamaMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function getOllamaConfig() {
  const baseUrl = (process.env.OLLAMA_BASE_URL || "https://ollama.com/api").replace(/\/$/, "");
  const apiKey = process.env.OLLAMA_API_KEY || "";
  const model = process.env.OLLAMA_MODEL || "deepseek-v4.1-flash";
  return { baseUrl, apiKey, model };
}

export async function ollamaChat(
  messages: OllamaMessage[],
  options?: { json?: boolean; temperature?: number }
): Promise<{ content: string; model: string }> {
  const { baseUrl, apiKey, model } = getOllamaConfig();

  if (!apiKey && baseUrl.includes("ollama.com")) {
    throw new Error("OLLAMA_API_KEY is missing. Add it in your environment variables.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    stream: false,
    options: {
      temperature: options?.temperature ?? 0.2,
    },
  };

  if (options?.json) {
    body.format = "json";
  }

  const response = await fetch(`${baseUrl}/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Ollama API error (${response.status}): ${errText || response.statusText}`);
  }

  const data = await response.json();
  const content: string = data?.message?.content ?? "";
  if (!content) {
    throw new Error("Ollama returned an empty response.");
  }
  return { content, model };
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Model did not return valid JSON.");
  }
}

export async function analyzeResumeWithDeepSeek(input: {
  jobTitle: string;
  jobDescription: string;
  resumeText: string;
  fallbackName?: string;
}): Promise<AnalysisResult> {
  const truncatedResume = input.resumeText.slice(0, 18000);
  const truncatedJd = input.jobDescription.slice(0, 8000);

  const systemPrompt = `You are a senior technical and HR recruiter for Pixel Studios.
Evaluate the candidate's resume STRICTLY against the provided job posting description.
Be fair, objective, evidence-based, and concise. Do not hallucinate skills that are not in the resume.

Return ONLY a valid JSON object matching this exact structure:
{
  "full_name": "Candidate full name extracted from resume",
  "email": "Email extracted from resume or null",
  "phone": "Phone extracted from resume or null",
  "decision": "shortlisted" or "not_selected",
  "match_score": integer from 0 to 100,
  "summary": "1-2 sentence executive summary of the candidate's fit",
  "reasoning": "Clear explanation of why the candidate should be shortlisted or why they are not selected, referencing concrete requirements from the job description",
  "strengths": ["3 to 5 specific matching skills/experiences"],
  "gaps": ["0 to 5 missing requirements or risks"]
}

Shortlist threshold guideline: match_score >= 70 with core must-have requirements met => "shortlisted"; otherwise "not_selected".`;

  const userPrompt = `JOB TITLE: ${input.jobTitle}

JOB DESCRIPTION:
${truncatedJd}

CANDIDATE RESUME TEXT:
${truncatedResume || "(No text could be extracted from the PDF — evaluate conservatively and mark as not_selected noting unreadable PDF.)"}`;

  const { content, model } = await ollamaChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    { json: true, temperature: 0.1 }
  );

  const parsed = AnalysisSchema.parse(extractJsonObject(content));
  return {
    ...parsed,
    full_name: parsed.full_name?.trim() || input.fallbackName || "Candidate",
    match_score: Math.round(parsed.match_score),
    model_used: model,
  };
}

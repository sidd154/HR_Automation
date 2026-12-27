"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Loader2, FileText, Download, Sparkles, User, Bot, Trash2 } from "lucide-react";
import type { Job, ResumeAttachmentCard } from "@/lib/types";
import { ResumeModal } from "./ResumeModal";

interface AppliedAction {
  candidate_name: string;
  summary: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  resumes?: ResumeAttachmentCard[];
  actions_applied?: AppliedAction[];
}

const STORAGE_KEY = "pixel_studios_hr_chat_history_v1";

const DEFAULT_MESSAGE: ChatMessage = {
  role: "assistant",
  content:
    "Hi! I'm your Pixel Studios HR AI assistant. Ask me why a candidate was rejected or shortlisted, compare applicants, or say \"pull up <name>'s resume\" to view their PDF right here.",
};

const SUGGESTIONS = [
  "Who are the top shortlisted candidates across open roles?",
  "Summarize why candidates were not selected.",
  "Pull up the resume of the highest scoring candidate.",
];

function renderInline(text: string): React.ReactNode[] {
  // Parse **bold**, *italic*, and `code` cleanly without exposing raw asterisks
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-slate-200/80 text-[12px] font-mono text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={i} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i += 1;
      continue;
    }

    // Markdown heading (#, ##, ###)
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <div key={`h-${i}`} className="font-semibold text-slate-900 text-[14px] pt-1">
          {renderInline(headingMatch[1])}
        </div>
      );
      i += 1;
      continue;
    }

    // Markdown table block
    if (line.includes("|") && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const parseRow = (row: string) =>
        row
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(tableLines[0]);
      const bodyRows = tableLines.slice(2).map(parseRow);

      blocks.push(
        <div key={`t-${i}`} className="overflow-x-auto rounded-lg border border-slate-200 bg-white my-1">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-2.5 py-1.5 font-semibold text-slate-700 whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 text-slate-700 align-top">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Bullet list block (- or *)
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list block (1. 2. ...)
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="border-slate-200 my-1" />);
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInline(line)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2">{blocks}</div>;
}

export function ChatWidget({ jobs }: { jobs: Job[] }) {
  const [messages, setMessages] = useState<ChatMessage[]>([DEFAULT_MESSAGE]);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [jobId, setJobId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeResume, setActiveResume] = useState<ResumeAttachmentCard | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Restore saved chat history from localStorage on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        }
      }
    } catch {
      // Ignore corrupt storage
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist chat history to localStorage whenever messages update
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-50)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, hydrated]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function clearHistory() {
    setMessages([DEFAULT_MESSAGE]);
    setError(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    setInput("");
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
          job_id: jobId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Chat request failed");
      }
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          resumes: data.resumes || [],
          actions_applied: data.actions_applied || [],
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get response");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="flex flex-col h-[calc(100vh-11rem)] rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-neutral-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111111]">
            <Sparkles className="w-4 h-4 text-[#F27127]" />
            HR Assistant
          </div>
          <div className="flex items-center gap-2">
            <select
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
            >
              <option value="">All job postings</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} ({j.status})
                </option>
              ))}
            </select>
            {messages.length > 1 && (
              <button
                type="button"
                onClick={clearHistory}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-red-600 hover:border-red-200 transition cursor-pointer"
                title="Clear saved chat history"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "assistant" && (
                <div className="h-8 w-8 rounded-full bg-[#111111] text-[#F27127] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div className={`max-w-2xl space-y-3 ${msg.role === "user" ? "items-end flex flex-col" : ""}`}>
                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#111111] text-white whitespace-pre-wrap"
                      : "bg-neutral-100 text-[#111111]"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <FormattedMessage content={msg.content} />
                  ) : (
                    msg.content
                  )}
                </div>

                {msg.actions_applied && msg.actions_applied.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {msg.actions_applied.map((act, aIdx) => (
                      <span
                        key={aIdx}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-orange-50 text-[#c24f0c] border border-orange-200"
                      >
                        ✓ Updated {act.candidate_name}: {act.summary}
                      </span>
                    ))}
                  </div>
                )}

                {msg.resumes && msg.resumes.length > 0 && (
                  <div className="grid gap-2.5 w-full">
                    {msg.resumes.map((card) => (
                      <div
                        key={card.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-slate-900">
                                {card.full_name}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                  card.status === "shortlisted"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : card.status === "not_selected"
                                    ? "bg-red-100 text-red-800"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {card.status === "shortlisted"
                                  ? "Shortlisted"
                                  : card.status === "not_selected"
                                  ? "Not Selected"
                                  : card.status}
                                {typeof card.match_score === "number"
                                  ? ` · ${card.match_score}/100`
                                  : ""}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {card.job_title} · {card.resume_filename}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => setActiveResume(card)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              View PDF
                            </button>
                            <a
                              href={`/api/candidates/${card.id}/resume?download=1`}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
                              title="Download PDF"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                        {card.reasoning && (
                          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                            {card.reasoning}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {msg.role === "user" && (
                <div className="h-8 w-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-slate-900 text-white flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div className="rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing...
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
          {messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => void sendMessage(s)}
                  className="text-xs px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask "Why was Rahul rejected?" or "Pull up Priya&#39;s resume"...'
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F27127] text-white text-sm font-medium hover:bg-[#e06019] disabled:opacity-40 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>
      </div>

      {activeResume && (
        <ResumeModal
          candidateId={activeResume.id}
          candidateName={activeResume.full_name}
          filename={activeResume.resume_filename}
          onClose={() => setActiveResume(null)}
        />
      )}
    </>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Send,
  Loader2,
  FileText,
  Download,
  Sparkles,
  User,
  Bot,
  Trash2,
  Plus,
  MessageSquare,
  Search,
} from "lucide-react";
import type { ChatMessageItem, Job, ResumeAttachmentCard } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { ResumeModal } from "./ResumeModal";

interface ThreadSummary {
  id: string;
  title: string;
  job_id: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
}

const DEFAULT_MESSAGE: ChatMessageItem = {
  role: "assistant",
  content:
    "Hi! I'm your Pixel Studios HR AI assistant. Ask me why a candidate was rejected or shortlisted, compare applicants, say \"pull up <name>'s resume\", or tell me to tag candidates and log feedback.",
};

const SUGGESTIONS = [
  "Who are the top shortlisted candidates across open roles?",
  "Summarize why candidates were not selected.",
  "Pull up the resume of the highest scoring candidate.",
];

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-neutral-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-neutral-200/80 text-[12px] font-mono text-neutral-800"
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
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <div key={`h-${i}`} className="font-semibold text-neutral-900 text-[14px] pt-1">
          {renderInline(headingMatch[1])}
        </div>
      );
      i += 1;
      continue;
    }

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
        <div key={`t-${i}`} className="overflow-x-auto rounded-lg border border-neutral-200 bg-white my-1">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-2.5 py-1.5 font-semibold text-neutral-700 whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 text-neutral-700 align-top">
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

    if (/^---+$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="border-neutral-200 my-1" />);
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
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [threadSearch, setThreadSearch] = useState("");
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([DEFAULT_MESSAGE]);
  const [input, setInput] = useState("");
  const [jobId, setJobId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeResume, setActiveResume] = useState<ResumeAttachmentCard | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(async () => {
    try {
      const res = await fetch("/api/chats");
      if (!res.ok) return;
      const data = await res.json();
      setThreads(data.threads || []);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function startNewChat() {
    setActiveThreadId(null);
    setMessages([DEFAULT_MESSAGE]);
    setError(null);
    setInput("");
  }

  async function selectThread(id: string) {
    setLoadingThread(true);
    setError(null);
    try {
      const res = await fetch(`/api/chats/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load chat.");
      setActiveThreadId(id);
      setJobId(data.thread?.job_id || "");
      const loadedMsgs: ChatMessageItem[] = data.thread?.messages || [];
      setMessages(loadedMsgs.length > 0 ? loadedMsgs : [DEFAULT_MESSAGE]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chat.");
    } finally {
      setLoadingThread(false);
    }
  }

  async function deleteThread(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    await fetch(`/api/chats/${id}`, { method: "DELETE" });
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeThreadId === id) {
      startNewChat();
    }
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;

    const nextMessages: ChatMessageItem[] = [...messages, { role: "user", content: text }];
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
          thread_id: activeThreadId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Chat request failed");
      }

      if (data.thread_id) {
        setActiveThreadId(data.thread_id);
        void loadThreads();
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

  const filteredThreads = threadSearch.trim()
    ? threads.filter((t) =>
        t.title.toLowerCase().includes(threadSearch.trim().toLowerCase())
      )
    : threads;

  return (
    <>
      <div className="flex h-[calc(100vh-11rem)] rounded-2xl border border-neutral-200 bg-white overflow-hidden">
        {/* Left saved chat history sidebar */}
        <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-neutral-200 bg-neutral-50/70">
          <div className="p-3 border-b border-neutral-200 space-y-2">
            <button
              type="button"
              onClick={startNewChat}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#F27127] text-white text-xs font-semibold hover:bg-[#e06019] transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Chat
            </button>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Search chats..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs text-neutral-800 focus:outline-none focus:ring-2 focus:ring-[#F27127]/30"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredThreads.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-neutral-400">
                {threads.length === 0
                  ? "Past chats will appear here automatically."
                  : "No matching chats."}
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const active = thread.id === activeThreadId;
                return (
                  <div
                    key={thread.id}
                    onClick={() => void selectThread(thread.id)}
                    className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg cursor-pointer transition ${
                      active
                        ? "bg-[#111111] text-white"
                        : "text-neutral-700 hover:bg-neutral-200/70"
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <MessageSquare
                        className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                          active ? "text-[#F27127]" : "text-neutral-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{thread.title}</div>
                        <div
                          className={`text-[10px] ${
                            active ? "text-neutral-400" : "text-neutral-500"
                          }`}
                        >
                          {formatDate(thread.updated_at)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => void deleteThread(thread.id, e)}
                      className={`p-1 rounded opacity-0 group-hover:opacity-100 transition cursor-pointer ${
                        active
                          ? "hover:bg-neutral-700 text-neutral-300"
                          : "hover:bg-neutral-300/70 text-neutral-500 hover:text-red-600"
                      }`}
                      title="Delete chat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right main chat pane */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="px-5 py-3 border-b border-neutral-200 bg-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111111]">
              <Sparkles className="w-4 h-4 text-[#F27127]" />
              HR Assistant
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startNewChat}
                className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F27127] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
              <select
                value={jobId}
                onChange={(e) => setJobId(e.target.value)}
                className="text-xs rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#F27127]/30"
              >
                <option value="">All job postings</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {loadingThread ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-neutral-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#F27127]" />
                Loading chat history...
              </div>
            ) : (
              messages.map((msg, idx) => (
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
                            className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm text-[#111111]">
                                    {card.full_name}
                                  </span>
                                  <span
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                      card.status === "shortlisted"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : card.status === "not_selected"
                                        ? "bg-red-100 text-red-800"
                                        : "bg-neutral-100 text-neutral-700"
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
                                <div className="text-xs text-neutral-500 mt-0.5">
                                  {card.job_title} · {card.resume_filename}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  onClick={() => setActiveResume(card)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#111111] text-white text-xs font-medium hover:bg-[#F27127] transition cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  View
                                </button>
                                <a
                                  href={`/api/candidates/${card.id}/resume?download=1`}
                                  className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100 transition"
                                  title="Download"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </div>
                            {card.reasoning && (
                              <p className="mt-2 text-xs text-neutral-600 leading-relaxed">
                                {card.reasoning}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {msg.role === "user" && (
                    <div className="h-8 w-8 rounded-full bg-neutral-200 text-neutral-700 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-full bg-[#111111] text-[#F27127] flex items-center justify-center">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="rounded-2xl bg-neutral-100 px-4 py-3 text-sm text-neutral-600 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#F27127]" />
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

          <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50/70 space-y-2.5">
            {messages.length <= 2 && (
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => void sendMessage(s)}
                    className="text-xs px-2.5 py-1 rounded-full bg-white border border-neutral-200 text-neutral-600 hover:border-[#F27127] hover:text-[#F27127] transition cursor-pointer"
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
                placeholder='Ask "Why was Rahul rejected?" or "Tag Priya as 50-50"...'
                className="flex-1 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#F27127]/30"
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

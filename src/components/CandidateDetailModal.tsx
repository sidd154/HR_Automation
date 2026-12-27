"use client";

import { useState } from "react";
import {
  X,
  FileText,
  Download,
  CheckCircle2,
  XCircle,
  Mail,
  Phone,
  Link as LinkIcon,
  Calendar,
  Save,
  Loader2,
  MessageSquareText,
} from "lucide-react";
import type { Candidate } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface CandidateDetailModalProps {
  candidate: Candidate;
  onClose: () => void;
  onViewResume: (candidate: Candidate) => void;
  onSaved?: () => void;
}

export function CandidateDetailModal({
  candidate,
  onClose,
  onViewResume,
  onSaved,
}: CandidateDetailModalProps) {
  const [feedback, setFeedback] = useState(candidate.hr_feedback || "");
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  async function saveFeedback() {
    setSavingFeedback(true);
    setSavedNotice(false);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hr_feedback: feedback.trim() || null }),
      });
      if (res.ok) {
        setSavedNotice(true);
        onSaved?.();
        setTimeout(() => setSavedNotice(false), 2500);
      }
    } finally {
      setSavingFeedback(false);
    }
  }
  const extraEntries = Object.entries(candidate.extra_fields || {}).filter(
    ([, val]) => val !== null && val !== undefined && String(val).trim() !== ""
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold text-[#111111] truncate">
                {candidate.full_name}
              </h2>
              {candidate.status === "shortlisted" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  AI Shortlisted
                </span>
              )}
              {candidate.status === "not_selected" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                  <XCircle className="w-3.5 h-3.5" />
                  AI Not Selected
                </span>
              )}
              {candidate.hr_tag && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    candidate.hr_tag === "selected"
                      ? "bg-emerald-600 text-white"
                      : candidate.hr_tag === "maybe"
                      ? "bg-amber-500 text-white"
                      : "bg-red-600 text-white"
                  }`}
                >
                  HR{" "}
                  {candidate.hr_tag === "selected"
                    ? "Selected"
                    : candidate.hr_tag === "maybe"
                    ? "50-50"
                    : "Rejected"}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Applied {formatDateTime(candidate.created_at)}
              </span>
              <span>
                Score: <strong className="text-[#111111]">{candidate.match_score ?? "—"}/100</strong>
              </span>
              <span>
                Source: {candidate.source === "apply_link" ? "Apply Link" : "PDF Upload"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-[#111111] cursor-pointer"
            aria-label="Close application details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Submitted Form Fields */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#F27127]">
              Submitted Application Fields
            </h3>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3">
                <div className="text-[11px] font-medium text-neutral-500">Full Name</div>
                <div className="text-sm font-medium text-[#111111] mt-0.5">
                  {candidate.full_name || "—"}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3">
                <div className="text-[11px] font-medium text-neutral-500 flex items-center gap-1">
                  <Mail className="w-3 h-3" /> Email
                </div>
                <div className="text-sm font-medium text-[#111111] mt-0.5 break-all">
                  {candidate.email || "—"}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3">
                <div className="text-[11px] font-medium text-neutral-500 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Phone
                </div>
                <div className="text-sm font-medium text-[#111111] mt-0.5">
                  {candidate.phone || "—"}
                </div>
              </div>

              {candidate.linkedin_url && (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3">
                  <div className="text-[11px] font-medium text-neutral-500 flex items-center gap-1">
                    <LinkIcon className="w-3 h-3" /> LinkedIn URL
                  </div>
                  <a
                    href={candidate.linkedin_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-medium text-[#0557B8] hover:underline mt-0.5 block truncate"
                  >
                    {candidate.linkedin_url}
                  </a>
                </div>
              )}

              {/* Custom configurable form fields */}
              {extraEntries.map(([label, val]) => {
                const text = String(val);
                const isUrl = /^https?:\/\//i.test(text);
                return (
                  <div
                    key={label}
                    className={`rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 ${
                      text.length > 80 ? "sm:col-span-2" : ""
                    }`}
                  >
                    <div className="text-[11px] font-medium text-neutral-500">{label}</div>
                    {isUrl ? (
                      <a
                        href={text}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-[#0557B8] hover:underline mt-0.5 block break-all"
                      >
                        {text}
                      </a>
                    ) : (
                      <div className="text-sm font-medium text-[#111111] mt-0.5 whitespace-pre-wrap">
                        {text}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {candidate.cover_letter && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5">
                <div className="text-[11px] font-medium text-neutral-500 mb-1">
                  Cover Letter
                </div>
                <p className="text-sm text-neutral-800 whitespace-pre-wrap leading-relaxed">
                  {candidate.cover_letter}
                </p>
              </div>
            )}
          </section>

          {/* HR Feedback (persisted in DB & used by AI Assistant + reports) */}
          <section className="space-y-2.5 pt-4 border-t border-neutral-200">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#F27127] flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5" />
                HR Feedback
              </h3>
              <span className="text-[11px] text-neutral-500">
                Saved in DB &amp; visible to the AI Assistant
              </span>
            </div>
            <textarea
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Add interview notes, strengths, concerns, or hiring decision feedback..."
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:ring-2 focus:ring-[#F27127]/30 resize-y"
            />
            <div className="flex items-center justify-between gap-3">
              {savedNotice ? (
                <span className="text-xs font-medium text-emerald-700">
                  Feedback saved.
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={savingFeedback}
                onClick={() => void saveFeedback()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F27127] text-white text-xs font-medium hover:bg-[#e06019] disabled:opacity-50 transition cursor-pointer"
              >
                {savingFeedback ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save Feedback
              </button>
            </div>
          </section>

          {/* AI Analysis Section */}
          <section className="space-y-2.5 pt-4 border-t border-neutral-200">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#F27127]">
              AI Analysis
            </h3>
            <p className="text-sm text-neutral-700 leading-relaxed">
              {candidate.reasoning || candidate.summary || "No analysis available."}
            </p>
            {Array.isArray(candidate.strengths) && candidate.strengths.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {candidate.strengths.map((s, i) => (
                  <span
                    key={i}
                    className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded"
                  >
                    + {s}
                  </span>
                ))}
              </div>
            )}
            {Array.isArray(candidate.gaps) && candidate.gaps.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {candidate.gaps.map((g, i) => (
                  <span
                    key={i}
                    className="text-xs bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded"
                  >
                    − {g}
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer actions */}
        <div className="px-6 py-3.5 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-neutral-500 truncate max-w-[260px]">
            File: {candidate.resume_filename}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onViewResume(candidate)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111111] text-white text-xs font-medium hover:bg-[#F27127] transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              View Resume
            </button>
            <a
              href={`/api/candidates/${candidate.id}/resume?download=1`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-medium text-neutral-700 hover:bg-neutral-100 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { FileText, CheckCircle2, XCircle, AlertTriangle, Trash2, Tag } from "lucide-react";
import type { Candidate, CandidateHrTag } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { ResumeModal } from "./ResumeModal";
import { CandidateDetailModal } from "./CandidateDetailModal";

export function CandidateTable({
  candidates,
  showJobColumn = false,
  onChanged,
}: {
  candidates: Candidate[];
  showJobColumn?: boolean;
  onChanged?: () => void;
}) {
  const [selectedResume, setSelectedResume] = useState<Candidate | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function toggleHrTag(candidate: Candidate, target: "selected" | "maybe" | "rejected") {
    const nextTag: CandidateHrTag = candidate.hr_tag === target ? null : target;
    setBusyId(candidate.id);
    try {
      await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hr_tag: nextTag }),
      });
      onChanged?.();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteCandidate(id: string) {
    if (!confirm("Delete this candidate and their stored PDF resume?")) return;
    setBusyId(id);
    try {
      await fetch(`/api/candidates/${id}`, { method: "DELETE" });
      onChanged?.();
    } finally {
      setBusyId(null);
    }
  }

  if (candidates.length === 0) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500">
        No candidates match this filter yet.
      </div>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-neutral-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-neutral-50 border-b border-neutral-200 text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-4 py-3">Candidate</th>
              {showJobColumn && <th className="px-4 py-3">Job</th>}
              <th className="px-4 py-3">AI Decision &amp; Score</th>
              <th className="px-4 py-3">Manual HR Tag</th>
              <th className="px-4 py-3">Why (AI Analysis)</th>
              <th className="px-4 py-3">Added</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {candidates.map((c) => {
              const jobTitle = c.jobs?.title;
              return (
                <tr key={c.id} className="hover:bg-neutral-50/70 align-top">
                  <td className="px-4 py-3.5 min-w-[170px]">
                    <button
                      type="button"
                      onClick={() => setSelectedCandidate(c)}
                      className="text-left group cursor-pointer"
                      title="Click to view submitted application fields"
                    >
                      <div className="font-semibold text-[#111111] group-hover:text-[#F27127] group-hover:underline transition">
                        {c.full_name}
                      </div>
                      {c.email && <div className="text-xs text-neutral-500">{c.email}</div>}
                    </button>
                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="inline-block text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">
                        {c.source === "apply_link" ? "Apply Link" : "PDF Upload"}
                      </span>
                      {c.resume_viewed_at ? (
                        <span className="inline-block text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 border border-neutral-200 font-medium">
                          Seen
                        </span>
                      ) : (
                        <span className="inline-block text-[11px] px-1.5 py-0.5 rounded bg-[#F27127] text-white font-semibold">
                          New — Resume Not Viewed
                        </span>
                      )}
                    </div>
                    {c.hr_feedback?.trim() && (
                      <div className="mt-2 rounded-md border-l-2 border-[#F27127] bg-orange-50/70 px-2 py-1 text-[11px] text-neutral-700 leading-snug max-w-[230px]">
                        <span className="font-semibold text-[#c24f0c]">Feedback: </span>
                        {c.hr_feedback.trim()}
                      </div>
                    )}
                  </td>

                  {showJobColumn && (
                    <td className="px-4 py-3.5 text-neutral-700 min-w-[140px]">
                      {jobTitle || "—"}
                    </td>
                  )}

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {c.status === "shortlisted" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Shortlisted
                      </span>
                    )}
                    {c.status === "not_selected" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                        <XCircle className="w-3.5 h-3.5" />
                        Not Selected
                      </span>
                    )}
                    {c.status === "pending" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-700">
                        Pending
                      </span>
                    )}
                    {c.status === "error" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Error
                      </span>
                    )}
                    <div className="mt-1.5 text-xs font-medium text-neutral-600">
                      Score: {c.match_score ?? "—"}/100
                    </div>
                  </td>

                  {/* Manual HR Tagging Column (keeps original AI decision intact) */}
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex flex-col gap-1.5 items-start">
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void toggleHrTag(c, "selected")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer disabled:opacity-40 ${
                          c.hr_tag === "selected"
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "bg-white border-neutral-300 text-neutral-600 hover:border-emerald-500 hover:text-emerald-700"
                        }`}
                        title={
                          c.hr_tag === "selected"
                            ? "Click to clear Selected tag"
                            : "Tag candidate as Selected"
                        }
                      >
                        <Tag className="w-3 h-3" />
                        Selected
                      </button>

                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void toggleHrTag(c, "maybe")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer disabled:opacity-40 ${
                          c.hr_tag === "maybe"
                            ? "bg-amber-500 border-amber-500 text-white"
                            : "bg-white border-neutral-300 text-neutral-600 hover:border-amber-500 hover:text-amber-700"
                        }`}
                        title={
                          c.hr_tag === "maybe"
                            ? "Click to clear 50-50 tag"
                            : "Tag candidate as 50-50"
                        }
                      >
                        <Tag className="w-3 h-3" />
                        50-50
                      </button>

                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void toggleHrTag(c, "rejected")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer disabled:opacity-40 ${
                          c.hr_tag === "rejected"
                            ? "bg-red-600 border-red-600 text-white"
                            : "bg-white border-neutral-300 text-neutral-600 hover:border-red-500 hover:text-red-700"
                        }`}
                        title={
                          c.hr_tag === "rejected"
                            ? "Click to clear Rejected tag"
                            : "Tag candidate as Rejected"
                        }
                      >
                        <Tag className="w-3 h-3" />
                        Rejected
                      </button>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 max-w-md">
                    <p className="text-neutral-700 leading-relaxed text-xs">
                      {c.reasoning || c.summary || "No analysis available."}
                    </p>
                    {Array.isArray(c.strengths) && c.strengths.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {c.strengths.slice(0, 3).map((s, i) => (
                          <span
                            key={i}
                            className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded"
                          >
                            + {s}
                          </span>
                        ))}
                      </div>
                    )}
                    {Array.isArray(c.gaps) && c.gaps.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.gaps.slice(0, 2).map((g, i) => (
                          <span
                            key={i}
                            className="text-[11px] bg-red-50 text-red-700 border border-red-200 px-1.5 py-0.5 rounded"
                          >
                            − {g}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-xs text-neutral-500 whitespace-nowrap">
                    {formatDate(c.created_at)}
                    {c.emailed_at && (
                      <div className="text-[11px] text-emerald-600 mt-1">Emailed</div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => setSelectedResume(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-100 transition cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Resume
                      </button>
                      <button
                        disabled={busyId === c.id}
                        onClick={() => void deleteCandidate(c.id)}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-40"
                        title="Delete candidate"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedCandidate && (
        <CandidateDetailModal
          candidate={selectedCandidate}
          onClose={() => setSelectedCandidate(null)}
          onSaved={() => onChanged?.()}
          onViewResume={(cand) => {
            setSelectedCandidate(null);
            setSelectedResume(cand);
          }}
        />
      )}

      {selectedResume && (
        <ResumeModal
          candidateId={selectedResume.id}
          candidateName={selectedResume.full_name}
          filename={selectedResume.resume_filename}
          onClose={() => {
            setSelectedResume(null);
            onChanged?.();
          }}
        />
      )}
    </>
  );
}

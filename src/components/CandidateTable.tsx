"use client";

import { useState } from "react";
import { FileText, CheckCircle2, XCircle, AlertTriangle, Trash2 } from "lucide-react";
import type { Candidate } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { ResumeModal } from "./ResumeModal";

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
  const [busyId, setBusyId] = useState<string | null>(null);

  async function updateStatus(id: string, status: "shortlisted" | "not_selected") {
    setBusyId(id);
    try {
      await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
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
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        No candidates found yet. Upload resumes or share the LinkedIn apply link to get started.
      </div>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Candidate</th>
              {showJobColumn && <th className="px-4 py-3">Job</th>}
              <th className="px-4 py-3">Decision &amp; Score</th>
              <th className="px-4 py-3">Why (AI Analysis)</th>
              <th className="px-4 py-3">Added</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {candidates.map((c) => {
              const jobTitle = c.jobs?.title;
              return (
                <tr key={c.id} className="hover:bg-slate-50/70 align-top">
                  <td className="px-4 py-3.5 min-w-[180px]">
                    <div className="font-semibold text-slate-900">{c.full_name}</div>
                    {c.email && <div className="text-xs text-slate-500">{c.email}</div>}
                    <div className="mt-1 inline-block text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {c.source === "apply_link" ? "Apply Link" : "PDF Upload"}
                    </div>
                  </td>

                  {showJobColumn && (
                    <td className="px-4 py-3.5 text-slate-700 min-w-[150px]">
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
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                        Pending
                      </span>
                    )}
                    {c.status === "error" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Error
                      </span>
                    )}
                    <div className="mt-1.5 text-xs font-medium text-slate-600">
                      Score: {c.match_score ?? "—"}/100
                    </div>
                  </td>

                  <td className="px-4 py-3.5 max-w-md">
                    <p className="text-slate-700 leading-relaxed text-xs">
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

                  <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                    {formatDate(c.created_at)}
                    {c.emailed_at && (
                      <div className="text-[11px] text-emerald-600 mt-1">Emailed</div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => setSelectedResume(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Resume
                      </button>
                      {c.status !== "shortlisted" && (
                        <button
                          disabled={busyId === c.id}
                          onClick={() => void updateStatus(c.id, "shortlisted")}
                          className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 transition cursor-pointer disabled:opacity-40"
                          title="Mark Shortlisted"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      {c.status !== "not_selected" && (
                        <button
                          disabled={busyId === c.id}
                          onClick={() => void updateStatus(c.id, "not_selected")}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-40"
                          title="Mark Not Selected"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        disabled={busyId === c.id}
                        onClick={() => void deleteCandidate(c.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-40"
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

      {selectedResume && (
        <ResumeModal
          candidateId={selectedResume.id}
          candidateName={selectedResume.full_name}
          filename={selectedResume.resume_filename}
          onClose={() => setSelectedResume(null)}
        />
      )}
    </>
  );
}

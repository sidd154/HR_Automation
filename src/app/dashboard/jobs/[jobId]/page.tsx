"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Copy,
  Check,
  Mail,
  Loader2,
  Upload,
  X,
  Search,
  ChevronDown,
  ChevronUp,
  Download,
} from "lucide-react";
import type { Candidate, Job } from "@/lib/types";
import { copyTextToClipboard } from "@/lib/utils";
import { UploadDropzone } from "@/components/UploadDropzone";
import { CandidateTable } from "@/components/CandidateTable";

type DecisionFilter =
  | "all"
  | "shortlisted"
  | "not_selected"
  | "pending"
  | "hr_selected"
  | "hr_rejected"
  | "not_viewed"
  | "seen";

export default function JobDetailPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showJd, setShowJd] = useState(false);
  const [filter, setFilter] = useState<DecisionFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}`);
      const data = await res.json();
      setJob(data.job || null);
      setCandidates(data.candidates || []);
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function copyLink() {
    const url = `${window.location.origin}/apply/${job?.slug || jobId}`;
    await copyTextToClipboard(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function sendJobReport() {
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/report/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: job?.id || jobId, only_unemailed: false }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send");
      setNotice(`Emailed ${data.count} candidates for this role to ${data.sent_to}.`);
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to send email");
    } finally {
      setSending(false);
    }
  }

  function exportCandidatesCsv() {
    const rowsToExport = filteredCandidates;
    if (rowsToExport.length === 0) return;

    // Collect every unique custom application field key across the exported candidates
    const extraKeySet = new Set<string>();
    for (const c of rowsToExport) {
      for (const k of Object.keys(c.extra_fields || {})) {
        if (k.trim()) extraKeySet.add(k);
      }
    }
    const extraKeys = Array.from(extraKeySet);

    const csvEscape = (value: unknown) => {
      const str = value === null || value === undefined ? "" : String(value);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = [
      "Full Name",
      "Email",
      "Phone",
      "LinkedIn URL",
      "Source",
      "AI Decision",
      "Match Score",
      "HR Manual Tag",
      "HR Feedback",
      "AI Reasoning",
      "Strengths",
      "Gaps",
      "Cover Letter",
      ...extraKeys,
      "Resume Filename",
      "Applied At",
      "Emailed At",
    ];

    const lines = [
      headers.map(csvEscape).join(","),
      ...rowsToExport.map((c) => {
        const extraValues = extraKeys.map((k) => c.extra_fields?.[k] ?? "");
        return [
          c.full_name,
          c.email ?? "",
          c.phone ?? "",
          c.linkedin_url ?? "",
          c.source === "apply_link" ? "Apply Link" : "Upload",
          c.status,
          c.match_score ?? "",
          c.hr_tag ?? "",
          c.hr_feedback ?? "",
          c.reasoning ?? c.summary ?? "",
          Array.isArray(c.strengths) ? c.strengths.join("; ") : "",
          Array.isArray(c.gaps) ? c.gaps.join("; ") : "",
          c.cover_letter ?? "",
          ...extraValues,
          c.resume_filename,
          c.created_at,
          c.emailed_at ?? "",
        ]
          .map(csvEscape)
          .join(",");
      }),
    ];

    // Prepend UTF-8 BOM so Excel opens special characters cleanly
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const slug = job?.slug || jobId;
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `${slug}-candidates-${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const totalCount = candidates.length;
  const shortlistedCount = candidates.filter((c) => c.status === "shortlisted").length;
  const notSelectedCount = candidates.filter((c) => c.status === "not_selected").length;
  const pendingCount = candidates.filter(
    (c) => c.status === "pending" || c.status === "error"
  ).length;
  const hrSelectedCount = candidates.filter((c) => c.hr_tag === "selected").length;
  const hrRejectedCount = candidates.filter((c) => c.hr_tag === "rejected").length;
  const notViewedCount = candidates.filter((c) => !c.resume_viewed_at).length;
  const seenCount = candidates.filter((c) => Boolean(c.resume_viewed_at)).length;

  const filteredCandidates = candidates.filter((c) => {
    if (filter === "shortlisted" && c.status !== "shortlisted") return false;
    if (filter === "not_selected" && c.status !== "not_selected") return false;
    if (filter === "pending" && c.status !== "pending" && c.status !== "error") return false;
    if (filter === "hr_selected" && c.hr_tag !== "selected") return false;
    if (filter === "hr_rejected" && c.hr_tag !== "rejected") return false;
    if (filter === "not_viewed" && Boolean(c.resume_viewed_at)) return false;
    if (filter === "seen" && !c.resume_viewed_at) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return [c.full_name, c.email, c.reasoning, c.summary, c.hr_tag]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  if (loading && !job) {
    return <div className="p-8 text-sm text-slate-500">Loading job details...</div>;
  }

  if (!job) {
    return (
      <div className="space-y-3">
        <Link href="/dashboard/jobs" className="text-sm text-slate-600 hover:underline">
          ← Back to Job Postings
        </Link>
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          Job posting not found.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header row with compact action buttons including Upload Resumes */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/dashboard/jobs"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Job Postings
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-900">{job.title}</h1>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                job.status === "open"
                  ? "bg-emerald-100 text-emerald-800"
                  : job.status === "closed"
                  ? "bg-slate-200 text-slate-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {job.status === "open"
                ? "Open"
                : job.status === "closed"
                ? "Closed"
                : "Archived"}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {[job.location, job.experience, job.salary_range, job.employment_type]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredCandidates.length === 0}
            onClick={exportCandidatesCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-medium text-neutral-700 hover:border-[#F27127] hover:text-[#F27127] disabled:opacity-40 cursor-pointer transition"
            title="Download filtered candidates as Excel-compatible CSV"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#F27127] bg-orange-50/50 text-xs font-medium text-[#c24f0c] hover:bg-[#F27127] hover:text-white cursor-pointer transition"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Resumes
          </button>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? "Copied Apply Link!" : "Copy Apply Link"}
          </button>
          <button
            type="button"
            onClick={() => void sendJobReport()}
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F27127] text-white text-xs font-medium hover:bg-[#e06019] disabled:opacity-50 cursor-pointer transition"
          >
            {sending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mail className="w-3.5 h-3.5" />
            )}
            Email Role Report
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700">
          {notice}
        </div>
      )}

      {/* Top Candidate Analysis Summary Counts (clickable filters!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            filter === "all"
              ? "border-[#111111] bg-[#111111] text-white"
              : "border-neutral-200 bg-white hover:border-[#F27127]"
          }`}
        >
          <div className={`text-xs font-medium ${filter === "all" ? "text-slate-300" : "text-slate-500"}`}>
            Total Applicants
          </div>
          <div className="mt-1 text-2xl font-bold">{totalCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("shortlisted")}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            filter === "shortlisted"
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-emerald-200 bg-emerald-50/70 hover:border-emerald-300"
          }`}
        >
          <div className={`text-xs font-medium ${filter === "shortlisted" ? "text-emerald-100" : "text-emerald-700"}`}>
            Shortlisted
          </div>
          <div className={`mt-1 text-2xl font-bold ${filter === "shortlisted" ? "text-white" : "text-emerald-800"}`}>
            {shortlistedCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("not_selected")}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            filter === "not_selected"
              ? "border-red-600 bg-red-600 text-white"
              : "border-red-200 bg-red-50/70 hover:border-red-300"
          }`}
        >
          <div className={`text-xs font-medium ${filter === "not_selected" ? "text-red-100" : "text-red-700"}`}>
            Not Selected
          </div>
          <div className={`mt-1 text-2xl font-bold ${filter === "not_selected" ? "text-white" : "text-red-800"}`}>
            {notSelectedCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("pending")}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            filter === "pending"
              ? "border-[#F27127] bg-[#F27127] text-white"
              : "border-neutral-200 bg-white hover:border-[#F27127]"
          }`}
        >
          <div className={`text-xs font-medium ${filter === "pending" ? "text-amber-100" : "text-slate-500"}`}>
            Pending / Error
          </div>
          <div className={`mt-1 text-2xl font-bold ${filter === "pending" ? "text-white" : "text-slate-800"}`}>
            {pendingCount}
          </div>
        </button>
      </div>

      {/* Collapsible Job Description (keeps focus on candidate analysis) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowJd((v) => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
        >
          <span>Job Description (criteria used for AI analysis)</span>
          {showJd ? (
            <ChevronUp className="w-4 h-4 text-[#F27127]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#F27127]" />
          )}
        </button>
        {showJd && (
          <div className="px-4 pb-4 pt-1 border-t border-slate-100">
            <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
              {job.description}
            </p>
          </div>
        )}
      </div>

      {/* Candidate Analysis Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search candidates by name, email, or reason..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
          />
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-neutral-200 bg-white p-1 gap-0.5 text-xs font-medium">
          {(
            [
              ["all", `All (${totalCount})`],
              ["shortlisted", `AI Shortlisted (${shortlistedCount})`],
              ["not_selected", `AI Not Selected (${notSelectedCount})`],
              ["hr_selected", `HR Selected (${hrSelectedCount})`],
              ["hr_rejected", `HR Rejected (${hrRejectedCount})`],
              ["not_viewed", `Not Viewed (${notViewedCount})`],
              ["seen", `Seen (${seenCount})`],
              ["pending", `Pending (${pendingCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                filter === key
                  ? "bg-[#F27127] text-white"
                  : "text-neutral-600 hover:bg-orange-50 hover:text-[#F27127]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Candidate Analysis Table */}
      <CandidateTable candidates={filteredCandidates} onChanged={() => void load()} />

      {/* Bulk Upload Modal (opened from compact header button) */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowUploadModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Bulk Upload Resumes
                </h2>
                <p className="text-xs text-slate-500">
                  Optional backup for LinkedIn Easy Apply PDFs — AI analysis evaluates each upload automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label="Close upload modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <UploadDropzone jobId={job.id} onUploaded={() => void load()} />
          </div>
        </div>
      )}
    </div>
  );
}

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

type AiFilter = "all" | "shortlisted" | "not_selected" | "pending";
type HrTagFilter = "all" | "selected" | "maybe" | "rejected" | "none";
type ViewFilter = "all" | "not_viewed" | "seen";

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

  // Combinable multi-filters (use 2 or more at once!)
  const [aiFilter, setAiFilter] = useState<AiFilter>("all");
  const [hrFilter, setHrFilter] = useState<HrTagFilter>("all");
  const [viewFilter, setViewFilter] = useState<ViewFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const hasActiveFilters =
    aiFilter !== "all" || hrFilter !== "all" || viewFilter !== "all" || searchQuery.trim() !== "";

  function clearFilters() {
    setAiFilter("all");
    setHrFilter("all");
    setViewFilter("all");
    setSearchQuery("");
  }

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

  const totalCount = candidates.length;
  const shortlistedCount = candidates.filter((c) => c.status === "shortlisted").length;
  const notSelectedCount = candidates.filter((c) => c.status === "not_selected").length;
  const pendingCount = candidates.filter(
    (c) => c.status === "pending" || c.status === "error"
  ).length;
  const hrSelectedCount = candidates.filter((c) => c.hr_tag === "selected").length;
  const hrMaybeCount = candidates.filter((c) => c.hr_tag === "maybe").length;
  const hrRejectedCount = candidates.filter((c) => c.hr_tag === "rejected").length;
  const notViewedCount = candidates.filter((c) => !c.resume_viewed_at).length;
  const seenCount = candidates.filter((c) => Boolean(c.resume_viewed_at)).length;

  const filteredCandidates = candidates.filter((c) => {
    if (aiFilter === "shortlisted" && c.status !== "shortlisted") return false;
    if (aiFilter === "not_selected" && c.status !== "not_selected") return false;
    if (aiFilter === "pending" && c.status !== "pending" && c.status !== "error") return false;

    if (hrFilter === "selected" && c.hr_tag !== "selected") return false;
    if (hrFilter === "maybe" && c.hr_tag !== "maybe") return false;
    if (hrFilter === "rejected" && c.hr_tag !== "rejected") return false;
    if (hrFilter === "none" && Boolean(c.hr_tag)) return false;

    if (viewFilter === "not_viewed" && Boolean(c.resume_viewed_at)) return false;
    if (viewFilter === "seen" && !c.resume_viewed_at) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return [c.full_name, c.email, c.reasoning, c.summary, c.hr_tag, c.hr_feedback]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  function exportCandidatesCsv() {
    const rowsToExport = filteredCandidates;
    if (rowsToExport.length === 0) return;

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
      "Viewed Status",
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
          c.hr_tag === "maybe" ? "50-50" : c.hr_tag ?? "",
          c.hr_feedback ?? "",
          c.resume_viewed_at ? "Seen" : "New - Resume Not Viewed",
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

  if (loading && !job) {
    return <div className="p-8 text-sm text-neutral-500">Loading job details...</div>;
  }

  if (!job) {
    return (
      <div className="space-y-3">
        <Link href="/dashboard/jobs" className="text-sm text-neutral-600 hover:underline">
          ← Back to Job Postings
        </Link>
        <div className="rounded-xl border border-neutral-200 bg-white p-8 text-sm text-neutral-600">
          Job posting not found.
        </div>
      </div>
    );
  }

  const chipClass = (active: boolean, activeStyle = "bg-[#F27127] text-white border-[#F27127]") =>
    `px-2.5 py-1 rounded-full text-xs font-medium border transition cursor-pointer ${
      active
        ? activeStyle
        : "bg-white border-neutral-200 text-neutral-600 hover:border-[#F27127] hover:text-[#F27127]"
    }`;

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/dashboard/jobs"
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-[#111111] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Job Postings
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-[#111111]">{job.title}</h1>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                job.status === "open"
                  ? "bg-emerald-100 text-emerald-800"
                  : job.status === "closed"
                  ? "bg-neutral-200 text-neutral-700"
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
          <div className="text-xs text-neutral-500 mt-1">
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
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
        <div className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-700">
          {notice}
        </div>
      )}

      {/* Top clickable KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={clearFilters}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            !hasActiveFilters
              ? "border-[#111111] bg-[#111111] text-white"
              : "border-neutral-200 bg-white hover:border-[#F27127]"
          }`}
        >
          <div className={`text-xs font-medium ${!hasActiveFilters ? "text-neutral-300" : "text-neutral-500"}`}>
            Total Applicants
          </div>
          <div className="mt-1 text-2xl font-bold">{totalCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setAiFilter((v) => (v === "shortlisted" ? "all" : "shortlisted"))}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            aiFilter === "shortlisted"
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-emerald-200 bg-emerald-50/70 hover:border-emerald-300"
          }`}
        >
          <div className={`text-xs font-medium ${aiFilter === "shortlisted" ? "text-emerald-100" : "text-emerald-700"}`}>
            AI Shortlisted
          </div>
          <div className={`mt-1 text-2xl font-bold ${aiFilter === "shortlisted" ? "text-white" : "text-emerald-800"}`}>
            {shortlistedCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAiFilter((v) => (v === "not_selected" ? "all" : "not_selected"))}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            aiFilter === "not_selected"
              ? "border-red-600 bg-red-600 text-white"
              : "border-red-200 bg-red-50/70 hover:border-red-300"
          }`}
        >
          <div className={`text-xs font-medium ${aiFilter === "not_selected" ? "text-red-100" : "text-red-700"}`}>
            AI Not Selected
          </div>
          <div className={`mt-1 text-2xl font-bold ${aiFilter === "not_selected" ? "text-white" : "text-red-800"}`}>
            {notSelectedCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setViewFilter((v) => (v === "not_viewed" ? "all" : "not_viewed"))}
          className={`text-left rounded-xl border p-4 transition cursor-pointer ${
            viewFilter === "not_viewed"
              ? "border-[#F27127] bg-[#F27127] text-white"
              : "border-orange-200 bg-orange-50/60 hover:border-[#F27127]"
          }`}
        >
          <div className={`text-xs font-medium ${viewFilter === "not_viewed" ? "text-orange-100" : "text-[#c24f0c]"}`}>
            Not Viewed Yet
          </div>
          <div className={`mt-1 text-2xl font-bold ${viewFilter === "not_viewed" ? "text-white" : "text-[#c24f0c]"}`}>
            {notViewedCount}
          </div>
        </button>
      </div>

      {/* Collapsible Job Description */}
      <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowJd((v) => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
        >
          <span>Job Description (criteria used for AI analysis)</span>
          {showJd ? (
            <ChevronUp className="w-4 h-4 text-[#F27127]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#F27127]" />
          )}
        </button>
        {showJd && (
          <div className="px-4 pb-4 pt-1 border-t border-neutral-100">
            <p className="text-xs text-neutral-600 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
              {job.description}
            </p>
          </div>
        )}
      </div>

      {/* Combinable Multi-Filter Toolbar */}
      <div className="rounded-xl border border-neutral-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, feedback, or reason..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#F27127]/30"
            />
          </div>

          <div className="flex items-center gap-3 text-xs text-neutral-600">
            <span>
              Showing <strong className="text-[#111111]">{filteredCandidates.length}</strong> of {totalCount}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-semibold text-[#F27127] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-1 border-t border-neutral-100">
          {/* AI Decision filter group */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400 mr-1">
              AI:
            </span>
            <button type="button" onClick={() => setAiFilter("all")} className={chipClass(aiFilter === "all", "bg-[#111111] text-white border-[#111111]")}>
              All
            </button>
            <button type="button" onClick={() => setAiFilter(aiFilter === "shortlisted" ? "all" : "shortlisted")} className={chipClass(aiFilter === "shortlisted", "bg-emerald-600 text-white border-emerald-600")}>
              Shortlisted ({shortlistedCount})
            </button>
            <button type="button" onClick={() => setAiFilter(aiFilter === "not_selected" ? "all" : "not_selected")} className={chipClass(aiFilter === "not_selected", "bg-red-600 text-white border-red-600")}>
              Not Selected ({notSelectedCount})
            </button>
            {pendingCount > 0 && (
              <button type="button" onClick={() => setAiFilter(aiFilter === "pending" ? "all" : "pending")} className={chipClass(aiFilter === "pending")}>
                Pending ({pendingCount})
              </button>
            )}
          </div>

          {/* HR Manual Tag filter group */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400 mr-1">
              HR Tag:
            </span>
            <button type="button" onClick={() => setHrFilter("all")} className={chipClass(hrFilter === "all", "bg-[#111111] text-white border-[#111111]")}>
              All
            </button>
            <button type="button" onClick={() => setHrFilter(hrFilter === "selected" ? "all" : "selected")} className={chipClass(hrFilter === "selected", "bg-emerald-600 text-white border-emerald-600")}>
              Selected ({hrSelectedCount})
            </button>
            <button type="button" onClick={() => setHrFilter(hrFilter === "maybe" ? "all" : "maybe")} className={chipClass(hrFilter === "maybe", "bg-amber-500 text-white border-amber-500")}>
              50-50 ({hrMaybeCount})
            </button>
            <button type="button" onClick={() => setHrFilter(hrFilter === "rejected" ? "all" : "rejected")} className={chipClass(hrFilter === "rejected", "bg-red-600 text-white border-red-600")}>
              Rejected ({hrRejectedCount})
            </button>
          </div>

          {/* Resume Viewed filter group */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400 mr-1">
              Resume:
            </span>
            <button type="button" onClick={() => setViewFilter("all")} className={chipClass(viewFilter === "all", "bg-[#111111] text-white border-[#111111]")}>
              All
            </button>
            <button type="button" onClick={() => setViewFilter(viewFilter === "not_viewed" ? "all" : "not_viewed")} className={chipClass(viewFilter === "not_viewed")}>
              Not Viewed ({notViewedCount})
            </button>
            <button type="button" onClick={() => setViewFilter(viewFilter === "seen" ? "all" : "seen")} className={chipClass(viewFilter === "seen", "bg-[#111111] text-white border-[#111111]")}>
              Seen ({seenCount})
            </button>
          </div>
        </div>
      </div>

      {/* Main Candidate Analysis Table */}
      <CandidateTable candidates={filteredCandidates} onChanged={() => void load()} />

      {/* Bulk Upload Modal */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowUploadModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#111111]">
                  Bulk Upload Resumes
                </h2>
                <p className="text-xs text-neutral-500">
                  Optional backup for LinkedIn Easy Apply files — AI analysis evaluates each upload automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-[#111111] cursor-pointer"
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

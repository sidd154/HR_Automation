"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Briefcase, CheckCircle2, Mail, MessageSquare, Users, XCircle, Loader2 } from "lucide-react";
import type { Candidate, Job } from "@/lib/types";
import { CandidateTable } from "@/components/CandidateTable";

interface JobWithCounts extends Job {
  counts?: { total: number; shortlisted: number; not_selected: number };
}

export default function DashboardOverviewPage() {
  const [jobs, setJobs] = useState<JobWithCounts[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsRes, candRes] = await Promise.all([
        fetch("/api/jobs"),
        fetch("/api/candidates"),
      ]);
      const jobsData = await jobsRes.json();
      const candData = await candRes.json();
      setJobs(jobsData.jobs || []);
      setCandidates(candData.candidates || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function sendReportNow() {
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/report/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ only_unemailed: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send email");
      setNotice({
        type: "ok",
        text: `Report sent to ${data.sent_to} (${data.count} candidates).`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to send email",
      });
    } finally {
      setSending(false);
    }
  }

  const openJobs = jobs.filter((j) => j.status === "open").length;
  const shortlisted = candidates.filter((c) => c.status === "shortlisted").length;
  const notSelected = candidates.filter((c) => c.status === "not_selected").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track open LinkedIn job postings, AI resume analysis, and daily HR email reports.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard/chat"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <MessageSquare className="w-4 h-4" />
            Ask AI Chatbot
          </Link>
          <button
            onClick={() => void sendReportNow()}
            disabled={sending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F27127] text-white text-sm font-medium hover:bg-[#e06019] disabled:opacity-50 transition cursor-pointer"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            Send Report Now
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border ${
            notice.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-amber-50 border-amber-200 text-amber-800"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-neutral-200 border-t-4 border-t-[#F27127] bg-white p-5">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-medium">
            Open Job Postings
            <Briefcase className="w-4 h-4 text-[#F27127]" />
          </div>
          <div className="mt-2 text-3xl font-bold text-[#111111]">{openJobs}</div>
        </div>
        <div className="rounded-2xl border border-neutral-200 border-t-4 border-t-[#111111] bg-white p-5">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-medium">
            Total Applicants
            <Users className="w-4 h-4 text-[#F27127]" />
          </div>
          <div className="mt-2 text-3xl font-bold text-[#111111]">{candidates.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-emerald-600 text-xs font-medium">
            Shortlisted
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="mt-2 text-3xl font-bold text-emerald-700">{shortlisted}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-red-600 text-xs font-medium">
            Not Selected
            <XCircle className="w-4 h-4" />
          </div>
          <div className="mt-2 text-3xl font-bold text-red-700">{notSelected}</div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Recent Screened Candidates</h2>
          <Link
            href="/dashboard/candidates"
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading candidates...
          </div>
        ) : (
          <CandidateTable
            candidates={candidates.slice(0, 10)}
            showJobColumn
            onChanged={() => void loadData()}
          />
        )}
      </div>
    </div>
  );
}

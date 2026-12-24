"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import type { Candidate, Job } from "@/lib/types";
import { CandidateTable } from "@/components/CandidateTable";

export default function CandidatesPage() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (jobId) params.set("job_id", jobId);
      if (status) params.set("status", status);
      if (q.trim()) params.set("q", q.trim());

      const [candRes, jobsRes] = await Promise.all([
        fetch(`/api/candidates?${params.toString()}`),
        fetch("/api/jobs"),
      ]);
      const candData = await candRes.json();
      const jobsData = await jobsRes.json();
      setCandidates(candData.candidates || []);
      setJobs((jobsData.jobs || []).filter((j: Job) => j.status !== "archived"));
    } finally {
      setLoading(false);
    }
  }, [jobId, status, q]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Candidates</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Filter shortlisted and not-selected candidates across all job postings and preview PDF resumes.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email, or summary..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
          />
        </div>

        <select
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Jobs</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Decisions</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="not_selected">Not Selected</option>
          <option value="pending">Pending</option>
          <option value="error">Error</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading candidates...
        </div>
      ) : (
        <CandidateTable
          candidates={candidates}
          showJobColumn
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}

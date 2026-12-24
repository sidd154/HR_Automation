"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Copy, Check, ArrowRight, Loader2, X, Trash2, ExternalLink, Search, Archive, RotateCcw, Pencil } from "lucide-react";
import type { FormFieldConfig, FormFieldType, Job, JobStatus } from "@/lib/types";
import { DEFAULT_FORM_FIELDS, slugifyFieldKey } from "@/lib/form-defaults";
import { copyTextToClipboard } from "@/lib/utils";

interface JobWithCounts extends Job {
  counts: { total: number; shortlisted: number; not_selected: number; new_count?: number };
}

export default function JobsPage() {
  const [jobs, setJobs] = useState<JobWithCounts[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingJob, setEditingJob] = useState<JobWithCounts | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "open" | "closed" | "archived" | "all">("active");

  // Core metadata fields matching the Pixel Studios Figma hero banner
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [location, setLocation] = useState("Chennai");
  const [experience, setExperience] = useState("2-4 Years");
  const [salaryRange, setSalaryRange] = useState("20-24 LPA");
  const [employmentType, setEmploymentType] = useState("Full-time");
  const [linkedinUrl, setLinkedinUrl] = useState("");

  // Left-column content sections matching Figma
  const [aboutRole, setAboutRole] = useState("");
  const [responsibilities, setResponsibilities] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [qualificationBullets, setQualificationBullets] = useState("");

  // Right-column configurable Apply Now form fields
  const [formFields, setFormFields] = useState<FormFieldConfig[]>(DEFAULT_FORM_FIELDS);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<FormFieldType>("text");
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState("");

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/jobs");
      const data = await res.json();
      setJobs(data.jobs || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  function toggleField(id: string, prop: "enabled" | "required") {
    setFormFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, [prop]: !f[prop] } : f))
    );
  }

  function removeField(id: string) {
    setFormFields((prev) => prev.filter((f) => f.id !== id));
  }

  function addCustomField() {
    const label = newFieldLabel.trim();
    if (!label) return;
    const options =
      newFieldType === "select"
        ? newFieldOptions
            .split(",")
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined;

    setFormFields((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        key: slugifyFieldKey(label),
        label,
        type: newFieldType,
        required: newFieldRequired,
        enabled: true,
        options,
      },
    ]);
    setNewFieldLabel("");
    setNewFieldType("text");
    setNewFieldRequired(false);
    setNewFieldOptions("");
  }

  function resetForm() {
    setEditingJob(null);
    setTitle("");
    setDepartment("");
    setLocation("Chennai");
    setExperience("2-4 Years");
    setSalaryRange("20-24 LPA");
    setEmploymentType("Full-time");
    setLinkedinUrl("");
    setAboutRole("");
    setResponsibilities("");
    setQualifications("");
    setQualificationBullets("");
    setFormFields(DEFAULT_FORM_FIELDS);
    setError(null);
  }

  function startEdit(job: JobWithCounts) {
    setEditingJob(job);
    setTitle(job.title || "");
    setDepartment(job.department || "");
    setLocation(job.location || "");
    setExperience(job.experience || "");
    setSalaryRange(job.salary_range || "");
    setEmploymentType(job.employment_type || "Full-time");
    setLinkedinUrl(job.linkedin_url || "");
    setAboutRole(job.about_role || job.description || "");
    setResponsibilities(job.responsibilities || "");
    setQualifications(job.qualifications || "");
    setQualificationBullets(
      Array.isArray(job.qualification_bullets) ? job.qualification_bullets.join("\n") : ""
    );
    setFormFields(
      Array.isArray(job.form_fields) && job.form_fields.length > 0
        ? job.form_fields
        : DEFAULT_FORM_FIELDS
    );
    setError(null);
    setShowCreate(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const bullets = qualificationBullets
        .split("\n")
        .map((line) => line.replace(/^[-*•]\s*/, "").trim())
        .filter(Boolean);

      const payload = {
        title,
        department,
        location,
        experience,
        salary_range: salaryRange,
        employment_type: employmentType,
        linkedin_url: linkedinUrl,
        about_role: aboutRole,
        responsibilities,
        qualifications,
        qualification_bullets: bullets,
        form_fields: formFields,
      };

      const res = editingJob
        ? await fetch(`/api/jobs/${editingJob.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/jobs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save job");

      resetForm();
      setShowCreate(false);
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save job");
    } finally {
      setCreating(false);
    }
  }

  async function setJobStatus(jobId: string, next: JobStatus) {
    await fetch(`/api/jobs/${jobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    await loadJobs();
  }

  async function deleteJob(job: JobWithCounts) {
    const ok = confirm(
      `Permanently delete "${job.title}" and all ${job.counts?.total || 0} associated candidates? This cannot be undone.`
    );
    if (!ok) return;
    await fetch(`/api/jobs/${job.id}`, { method: "DELETE" });
    await loadJobs();
  }

  const filteredJobs = jobs.filter((job) => {
    if (statusFilter === "active" && job.status === "archived") return false;
    if (statusFilter === "open" && job.status !== "open") return false;
    if (statusFilter === "closed" && job.status !== "closed") return false;
    if (statusFilter === "archived" && job.status !== "archived") return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return [job.title, job.location, job.department, job.experience, job.salary_range]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  async function copyApplyLink(job: JobWithCounts) {
    const url = `${window.location.origin}/apply/${job.slug || job.id}`;
    await copyTextToClipboard(url);
    setCopiedId(job.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Job Postings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Create a posting, configure its application form fields, and paste the generated Apply Link onto LinkedIn.
          </p>
        </div>
        <button
          onClick={() => {
            if (showCreate) {
              resetForm();
              setShowCreate(false);
            } else {
              resetForm();
              setShowCreate(true);
            }
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F27127] text-white text-sm font-medium hover:bg-[#e06019] transition cursor-pointer"
        >
          {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showCreate ? "Cancel" : "New Job Posting"}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingJob ? `Edit Job Posting — ${editingJob.title}` : "Create Job Posting"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingJob
                ? `Editing updates the page content only — your Apply Link (/apply/${editingJob.slug || editingJob.id}) stays unchanged.`
                : "These fields populate the Pixel Studios branded application page automatically."}
            </p>
          </div>

          {/* 1. Hero banner metadata */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Data Stage Developer"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Chennai"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Experience</label>
              <input
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                placeholder="2-4 Years"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Salary Range</label>
              <input
                value={salaryRange}
                onChange={(e) => setSalaryRange(e.target.value)}
                placeholder="20-24 LPA"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Engineering"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
              <input
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                placeholder="Full-time"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
          </div>

          {/* 2. Left-column Job Description Sections */}
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Job Description Sections</h3>
            <div>
              <label className="block text-xs font-medium text-[#F27127] mb-1">About the Role *</label>
              <textarea
                required
                rows={3}
                value={aboutRole}
                onChange={(e) => setAboutRole(e.target.value)}
                placeholder="Describe the role, team, and mission..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#F27127] mb-1">What You Will Be Doing</label>
              <textarea
                rows={3}
                value={responsibilities}
                onChange={(e) => setResponsibilities(e.target.value)}
                placeholder="Key day-to-day responsibilities..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
              />
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#F27127] mb-1">Qualification (Intro Paragraph)</label>
                <textarea
                  rows={4}
                  value={qualifications}
                  onChange={(e) => setQualifications(e.target.value)}
                  placeholder="Summary of ideal background..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#F27127] mb-1">
                  Qualification Bullet Points (one per line)
                </label>
                <textarea
                  rows={4}
                  value={qualificationBullets}
                  onChange={(e) => setQualificationBullets(e.target.value)}
                  placeholder={"2-4 years experience in React & Next.js\nStrong TypeScript and SQL skills\nExperience with REST APIs"}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                />
              </div>
            </div>
          </div>

          {/* 3. Configurable Right-Column Form Fields */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Configurable Application Form Fields (&ldquo;Apply now&rdquo;)
              </h3>
              <p className="text-xs text-slate-500">
                Toggle which fields appear, mark required/optional, or add custom fields (e.g. Portfolio URL, Notice Period, Expected CTC). Upload Resume &amp; Consent checkbox are always included.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              {formFields.map((field) => (
                <div
                  key={field.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={field.enabled}
                      onChange={() => toggleField(field.id, "enabled")}
                      className="rounded border-slate-300"
                    />
                    <span className={`font-medium ${field.enabled ? "text-slate-900" : "text-slate-400 line-through"}`}>
                      {field.label}
                    </span>
                    <span className="text-[11px] uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {field.type}
                    </span>
                    {field.options && field.options.length > 0 && (
                      <span className="text-[11px] text-slate-500">
                        ({field.options.join(", ")})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={field.required}
                        disabled={!field.enabled}
                        onChange={() => toggleField(field.id, "required")}
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() => removeField(field.id)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Remove field"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add custom field bar */}
            <div className="flex flex-wrap items-end gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Add Custom Field Label
                </label>
                <input
                  type="text"
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="e.g., Notice Period or Portfolio URL"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Type</label>
                <select
                  value={newFieldType}
                  onChange={(e) => setNewFieldType(e.target.value as FormFieldType)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="text">Text</option>
                  <option value="email">Email</option>
                  <option value="tel">Phone</option>
                  <option value="url">URL</option>
                  <option value="textarea">Long Text</option>
                  <option value="select">Dropdown</option>
                </select>
              </div>
              {newFieldType === "select" && (
                <div className="min-w-[180px] flex-1">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Options (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={newFieldOptions}
                    onChange={(e) => setNewFieldOptions(e.target.value)}
                    placeholder="Immediate, 30 Days, 60 Days"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 pb-1.5 px-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newFieldRequired}
                  onChange={(e) => setNewFieldRequired(e.target.checked)}
                />
                Required
              </label>
              <button
                type="button"
                onClick={addCustomField}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Field
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              LinkedIn Job URL (optional reference)
            </label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://www.linkedin.com/jobs/view/..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
            />
          </div>

          {error && <div className="text-xs text-red-600">{error}</div>}

          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F27127] text-white text-sm font-medium hover:bg-[#e06019] disabled:opacity-50 transition cursor-pointer"
          >
            {creating && <Loader2 className="w-4 h-4 animate-spin" />}
            {editingJob ? "Save Changes (Keep Same Link)" : "Create & Generate Apply Link"}
          </button>
        </form>
      )}

      {/* Search & Status Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search job postings by title, location, department..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
          />
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 gap-0.5 text-xs font-medium">
          {(
            [
              ["active", "Active"],
              ["open", "Open"],
              ["closed", "Closed"],
              ["archived", "Archived"],
              ["all", "All"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                statusFilter === key
                  ? "bg-[#F27127] text-white"
                  : "text-neutral-600 hover:bg-orange-50 hover:text-[#F27127]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading job postings...
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {jobs.length === 0
            ? "No job postings yet. Create your first open role to get a LinkedIn-safe Apply Link."
            : "No job postings match your search or status filter."}
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredJobs.map((job) => (
            <div
              key={job.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Link
                    href={`/dashboard/jobs/${job.slug || job.id}`}
                    className="text-base font-semibold text-slate-900 hover:underline"
                  >
                    {job.title}
                  </Link>
                  {(job.counts?.new_count ?? 0) > 0 && (
                    <span
                      className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F27127] text-white shadow-xs"
                      title="Newly applied since you last checked this role"
                    >
                      {job.counts.new_count} new
                    </span>
                  )}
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
                <div className="text-xs text-slate-500">
                  {[job.location, job.experience, job.salary_range].filter(Boolean).join(" · ") || "—"}
                </div>
                <div className="text-xs text-slate-600 pt-1">
                  <strong>{job.counts?.total || 0}</strong> applicants ·{" "}
                  <span className="text-emerald-700 font-medium">
                    {job.counts?.shortlisted || 0} shortlisted
                  </span>{" "}
                  ·{" "}
                  <span className="text-red-700 font-medium">
                    {job.counts?.not_selected || 0} not selected
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => startEdit(job)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-xs font-medium text-neutral-700 hover:border-[#F27127] hover:text-[#F27127] transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <a
                  href={`/apply/${job.slug || job.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Preview Form
                </a>
                {job.status === "open" && (
                  <button
                    onClick={() => copyApplyLink(job)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    {copiedId === job.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === job.id ? "Link Copied!" : "Copy Apply Link"}
                  </button>
                )}
                {job.status === "open" && (
                  <button
                    onClick={() => void setJobStatus(job.id, "closed")}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Close Role
                  </button>
                )}
                {job.status === "closed" && (
                  <>
                    <button
                      onClick={() => void setJobStatus(job.id, "open")}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                    >
                      Reopen
                    </button>
                    <button
                      onClick={() => void setJobStatus(job.id, "archived")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-800 hover:bg-amber-100 transition cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Archive
                    </button>
                  </>
                )}
                {job.status === "archived" && (
                  <>
                    <button
                      onClick={() => void setJobStatus(job.id, "closed")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                    <button
                      onClick={() => void deleteJob(job)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 bg-red-50 text-xs font-medium text-red-700 hover:bg-red-100 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </>
                )}
                <Link
                  href={`/dashboard/jobs/${job.slug || job.id}`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111111] text-white text-xs font-medium hover:bg-[#F27127] transition"
                >
                  Manage
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

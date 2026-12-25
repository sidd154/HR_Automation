"use client";

import { useRef, useState } from "react";
import { UploadCloud, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

interface UploadResultItem {
  filename: string;
  ok: boolean;
  full_name?: string;
  status?: string;
  match_score?: number | null;
  error?: string;
}

export function UploadDropzone({
  jobId,
  onUploaded,
}: {
  jobId: string;
  onUploaded?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<UploadResultItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setResults([]);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("job_id", jobId);
      Array.from(fileList).forEach((file) => formData.append("files", file));

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Upload failed");
      }
      setResults(data.results || []);
      onUploaded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !uploading && inputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-8 text-center transition cursor-pointer ${
          dragging
            ? "border-slate-900 bg-slate-100"
            : "border-slate-300 bg-white hover:border-slate-400"
        } ${uploading ? "opacity-70 cursor-wait" : ""}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        {uploading ? (
          <div className="flex flex-col items-center gap-2 text-slate-700">
            <Loader2 className="w-8 h-8 animate-spin" />
            <div className="text-sm font-medium">
              Uploading &amp; running AI analysis...
            </div>
            <div className="text-xs text-slate-500">
              This can take 5–15 seconds per resume.
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <UploadCloud className="w-8 h-8 text-slate-500" />
            <div className="text-sm font-medium text-slate-900">
              Drop resume files here (.pdf, .doc, .docx), or click to browse
            </div>
            <div className="text-xs text-slate-500">
              Supports bulk PDF &amp; Word uploads · Evaluated automatically against this job description
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {results.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {results.map((r, i) => (
            <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2 min-w-0">
                {r.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                )}
                <span className="truncate font-medium text-slate-900">
                  {r.full_name || r.filename}
                </span>
              </div>
              {r.ok ? (
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                    r.status === "shortlisted"
                      ? "bg-emerald-100 text-emerald-800"
                      : r.status === "not_selected"
                      ? "bg-red-100 text-red-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {r.status === "shortlisted"
                    ? "Shortlisted"
                    : r.status === "not_selected"
                    ? "Not Selected"
                    : r.status}
                  {typeof r.match_score === "number" ? ` · ${r.match_score}/100` : ""}
                </span>
              ) : (
                <span className="text-xs text-red-600 shrink-0">{r.error}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

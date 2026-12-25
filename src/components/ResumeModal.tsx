"use client";

import { useEffect, useState } from "react";
import { Download, X, FileText, Loader2, AlertCircle } from "lucide-react";

interface ResumeModalProps {
  candidateId: string;
  candidateName: string;
  filename: string;
  onClose: () => void;
}

export function ResumeModal({
  candidateId,
  candidateName,
  filename,
  onClose,
}: ResumeModalProps) {
  const inlineUrl = `/api/candidates/${candidateId}/resume`;
  const downloadUrl = `/api/candidates/${candidateId}/resume?download=1`;
  const isPdf = filename.toLowerCase().endsWith(".pdf");

  const [loading, setLoading] = useState(!isPdf);
  const [docHtml, setDocHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isPdf) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/candidates/${candidateId}/resume/preview`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not preview document.");
        if (!cancelled) setDocHtml(data.html || "");
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not preview document.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [candidateId, isPdf]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-[#F27127] shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm text-[#111111] truncate">
                {candidateName}
              </div>
              <div className="text-xs text-neutral-500 truncate">{filename}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#111111] text-white hover:bg-[#F27127] transition"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-[#111111] transition cursor-pointer"
              aria-label="Close resume viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {isPdf ? (
          <iframe
            src={inlineUrl}
            title={`${candidateName} Resume`}
            className="flex-1 w-full bg-neutral-100"
          />
        ) : (
          <div className="flex-1 overflow-y-auto bg-neutral-100 p-6 md:p-8">
            {loading && (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-neutral-600">
                <Loader2 className="w-5 h-5 animate-spin text-[#F27127]" />
                Rendering Word document preview...
              </div>
            )}
            {!loading && error && (
              <div className="max-w-lg mx-auto rounded-xl border border-red-200 bg-red-50 p-4 flex items-center gap-2 text-sm text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}
            {!loading && !error && docHtml !== null && (
              <article
                className="max-w-[780px] mx-auto bg-white shadow-sm border border-neutral-200 rounded-sm p-8 md:p-12 text-[14px] leading-relaxed text-[#222222] [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3 [&_li]:mb-1 [&_strong]:font-semibold [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_td]:border [&_td]:border-neutral-300 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-neutral-300 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:bg-neutral-50"
                dangerouslySetInnerHTML={{ __html: docHtml }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

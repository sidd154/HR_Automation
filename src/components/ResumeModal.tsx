"use client";

import { Download, X, FileText } from "lucide-react";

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

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-slate-700 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm text-slate-900 truncate">
                {candidateName}
              </div>
              <div className="text-xs text-slate-500 truncate">{filename}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
              aria-label="Close resume viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <iframe
          src={inlineUrl}
          title={`${candidateName} Resume`}
          className="flex-1 w-full bg-slate-100"
        />
      </div>
    </div>
  );
}

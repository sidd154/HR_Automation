"use client";

import { useState } from "react";
import { ArrowRight, Check, Loader2, Upload, AlertCircle, CheckCircle2 } from "lucide-react";
import type { FormFieldConfig } from "@/lib/types";

export function ApplyForm({
  jobId,
  jobTitle,
  fields,
}: {
  jobId: string;
  jobTitle: string;
  fields: FormFieldConfig[];
}) {
  const activeFields = fields.filter((f) => f.enabled);
  const [values, setValues] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setValue(key: string, val: string) {
    setValues((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!consent) {
      setError("Please agree to the storage and handling of your data.");
      return;
    }

    for (const f of activeFields) {
      if (f.required && !(values[f.key] || "").trim()) {
        setError(`Please fill in ${f.label}.`);
        return;
      }
    }

    if (!file) {
      setError("Please upload your resume (.pdf, .doc, .docx).");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      const extraFields: Record<string, string> = {};

      for (const f of activeFields) {
        const val = (values[f.key] || "").trim();
        if (["full_name", "email", "phone", "linkedin_url", "cover_letter"].includes(f.key)) {
          formData.append(f.key, val);
        } else if (val) {
          extraFields[f.label] = val;
        }
      }

      formData.append("extra_fields", JSON.stringify(extraFields));
      formData.append("resume", file);

      const res = await fetch(`/api/apply/${jobId}`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not submit application.");
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit application.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="border border-[#0095D9] bg-[#f4fbff] p-8 text-center">
        <CheckCircle2 className="w-10 h-10 text-[#0095D9] mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-[#222222]">Application Submitted</h3>
        <p className="text-sm text-[#4A4A4A] mt-2 leading-relaxed">
          Thank you for applying for <strong>{jobTitle}</strong> at Pixel Studios. Our HR team will review your profile and get in touch if shortlisted.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {activeFields.map((field) => {
        const value = values[field.key] || "";
        const baseClass =
          "w-full rounded-none border border-[#2B87D3] bg-white px-3.5 text-[13px] text-[#222222] placeholder:font-semibold placeholder:text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#2B87D3]";

        if (field.type === "textarea") {
          return (
            <div key={field.id}>
              <textarea
                rows={5}
                required={field.required}
                value={value}
                onChange={(e) => setValue(field.key, e.target.value)}
                placeholder={field.label}
                aria-label={field.label}
                className={`${baseClass} py-3 h-[126px] resize-y`}
              />
            </div>
          );
        }

        if (field.type === "select") {
          return (
            <div key={field.id}>
              <select
                required={field.required}
                value={value}
                onChange={(e) => setValue(field.key, e.target.value)}
                aria-label={field.label}
                className={`${baseClass} h-[42px] font-semibold`}
              >
                <option value="">{field.label}</option>
                {(field.options || []).map((opt) => (
                  <option key={opt} value={opt} className="font-normal">
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          );
        }

        return (
          <div key={field.id}>
            <input
              type={field.type}
              required={field.required}
              value={value}
              onChange={(e) => setValue(field.key, e.target.value)}
              placeholder={field.label}
              aria-label={field.label}
              className={`${baseClass} h-[42px]`}
            />
          </div>
        );
      })}

      {/* Solid blue rectangular Upload Resume box */}
      <label className="flex items-center gap-2 w-full h-[42px] rounded-none border border-[#2B87D3] bg-white px-3.5 cursor-pointer hover:bg-[#f8fbff] transition overflow-hidden">
        <Upload className="w-3.5 h-3.5 text-[#1E7CC8] shrink-0" strokeWidth={2.2} />
        <span className="text-[12.5px] font-semibold text-[#222222] truncate">
          {file ? file.name : "Upload Resume"}
        </span>
        {!file && (
          <span className="text-[11px] text-[#4A4A4A] truncate">
            (Allowed type: .pdf, .doc, .docx)
          </span>
        )}
        <input
          type="file"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
        />
      </label>

      {/* Data consent checkbox */}
      <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
        <span className="relative mt-0.5 shrink-0">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="sr-only"
          />
          <span
            className={`w-[16px] h-[16px] rounded-[3px] flex items-center justify-center border transition ${
              consent
                ? "bg-[#0095D9] border-[#0095D9] text-white"
                : "bg-white border-slate-400"
            }`}
          >
            {consent && <Check className="w-3 h-3" strokeWidth={3} />}
          </span>
        </span>
        <span className="text-[12.5px] leading-[1.45] text-[#4A4A4A]">
          By using this form you agree with the storage and handling of your data by this website.
        </span>
      </label>

      {error && (
        <div className="flex items-center gap-2 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Pill-shaped outline SUBMIT -> button */}
      <div className="pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2.5 h-[38px] px-6 rounded-full border-[1.5px] border-[#0095D9] bg-transparent text-[#0095D9] text-[12px] font-semibold uppercase tracking-[0.08em] hover:bg-[#0095D9] hover:text-white disabled:opacity-50 transition cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <span>Submit</span>
              <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </>
          )}
        </button>
      </div>
    </form>
  );
}

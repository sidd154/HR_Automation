"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Clock, Download, Chrome } from "lucide-react";
import { formatDateTime } from "@/lib/utils";

interface SettingsPayload {
  settings: {
    report_email: string;
    cron_enabled: boolean;
    cron_time: string;
    cron_timezone: string;
    no_open_jobs_notified: boolean;
    last_report_sent_at: string | null;
  };
}

export default function SettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [reportEmail, setReportEmail] = useState("");
  const [cronEnabled, setCronEnabled] = useState(false);
  const [cronTime, setCronTime] = useState("09:00");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((payload: SettingsPayload) => {
        setData(payload);
        setReportEmail(payload.settings?.report_email || "hr@pixel-studios.com");
        setCronEnabled(Boolean(payload.settings?.cron_enabled));
        setCronTime(payload.settings?.cron_time || "09:00");
      });
  }, []);

  async function saveSettings(patch?: { cron_enabled?: boolean }) {
    setSaving(true);
    setSavedMsg(null);
    const nextEnabled = patch?.cron_enabled ?? cronEnabled;
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_email: reportEmail,
          cron_enabled: nextEnabled,
          cron_time: cronTime,
        }),
      });
      if (!res.ok) throw new Error("Failed to save");
      const updated = await res.json();
      setData((prev) => (prev ? { ...prev, settings: updated.settings } : prev));
      setSavedMsg(
        patch?.cron_enabled !== undefined
          ? nextEnabled
            ? `Schedule turned ON — emails will send automatically at ${cronTime} IST.`
            : "Schedule turned OFF — automated emails are paused."
          : "Settings saved — schedule updated automatically."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[#111111]">Settings</h1>
        <p className="text-sm text-neutral-500 mt-0.5">
          Configure your automated daily email report schedule and recipients.
        </p>
      </div>

      <div className="rounded-2xl border border-neutral-200 border-t-4 border-t-[#F27127] bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-orange-50 text-[#F27127]">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#111111]">
                Automated Daily Email Report
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Automatically emails shortlisted &amp; not-selected summaries at the exact time below when turned <strong>ON</strong>. Stops on its own when no open job postings exist.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving || !data}
            onClick={() => {
              const next = !cronEnabled;
              setCronEnabled(next);
              void saveSettings({ cron_enabled: next });
            }}
            className={`relative inline-flex h-7 w-14 items-center rounded-full transition cursor-pointer disabled:opacity-50 ${
              cronEnabled ? "bg-[#F27127]" : "bg-neutral-300"
            }`}
            aria-label="Toggle daily email report"
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                cronEnabled ? "translate-x-8" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            className={`px-2.5 py-0.5 rounded-full ${
              cronEnabled
                ? "bg-emerald-100 text-emerald-800"
                : "bg-neutral-200 text-neutral-700"
            }`}
          >
            {cronEnabled ? `ON — Sending daily at ${cronTime} IST` : "OFF — Paused"}
          </span>
          <span className="text-neutral-500 font-normal">
            Last sent: {formatDateTime(data?.settings?.last_report_sent_at)}
          </span>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 pt-3 border-t border-neutral-100">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Recipient Email(s)
            </label>
            <input
              type="text"
              required
              value={reportEmail}
              onChange={(e) => setReportEmail(e.target.value)}
              placeholder="hr@pixel-studios.com"
              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F27127]/30"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Daily Send Time (IST)
            </label>
            <input
              type="time"
              value={cronTime}
              onChange={(e) => setCronTime(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F27127]/30"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          {savedMsg ? (
            <div className="text-xs text-emerald-700 font-medium">{savedMsg}</div>
          ) : (
            <div />
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveSettings()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F27127] text-white text-sm font-medium hover:bg-[#e06019] disabled:opacity-50 cursor-pointer transition"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save
          </button>
        </div>
      </div>

      {/* Chrome Extension Download Card */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 space-y-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-neutral-100 text-[#111111]">
            <Chrome className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-[#111111]">
              1-Click LinkedIn Chrome Extension
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5 leading-relaxed">
              Download the extension ZIP, extract it, open <code className="bg-neutral-100 px-1 rounded">chrome://extensions</code>, enable <strong>Developer mode</strong>, and click <strong>Load unpacked</strong>.
            </p>
          </div>
        </div>
        <div className="pt-1 flex flex-wrap items-center gap-3">
          <a
            href="/pixel-hr-sync.zip"
            download="pixel-hr-sync.zip"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111111] text-white text-sm font-medium hover:bg-[#F27127] transition"
          >
            <Download className="w-4 h-4" />
            Download Chrome Extension (.zip)
          </a>
          <span className="text-xs text-neutral-500">
            Direct link: <code className="bg-neutral-100 px-1.5 py-0.5 rounded">https://jobs.pixel-studios.com/pixel-hr-sync.zip</code>
          </span>
        </div>
      </div>
    </div>
  );
}

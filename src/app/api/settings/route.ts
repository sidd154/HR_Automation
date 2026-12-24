import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb, writeLocalDb } from "@/lib/local-store";
import { getOllamaConfig } from "@/lib/ollama";

const PatchSettingsSchema = z.object({
  report_email: z.string().min(3).max(300).optional(),
  cron_enabled: z.boolean().optional(),
  cron_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  cron_timezone: z.string().min(2).max(80).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ollama = getOllamaConfig();
  const integrations = {
    ollama_configured: Boolean(ollama.apiKey) || !ollama.baseUrl.includes("ollama.com"),
    ollama_base_url: ollama.baseUrl,
    ollama_model: ollama.model,
    resend_configured: Boolean(process.env.RESEND_API_KEY),
    cron_configured: Boolean(process.env.CRON_SECRET),
  };

  if (isLocalMode()) {
    return NextResponse.json({
      settings: readLocalDb().settings,
      integrations,
    });
  }

  const supabase = await createClient();
  const { data: settings } = await supabase.from("app_settings").select("*").eq("id", 1).single();
  return NextResponse.json({
    settings: settings || {
      id: 1,
      report_email: process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com",
      cron_enabled: false,
      cron_time: "09:00",
      cron_timezone: "Asia/Kolkata",
      no_open_jobs_notified: false,
      last_report_sent_at: null,
    },
    integrations,
  });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = PatchSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
  }

  const now = new Date().toISOString();

  if (isLocalMode()) {
    const db = readLocalDb();
    db.settings = {
      ...db.settings,
      ...(parsed.data.report_email !== undefined
        ? { report_email: parsed.data.report_email.trim() }
        : {}),
      ...(parsed.data.cron_enabled !== undefined
        ? { cron_enabled: parsed.data.cron_enabled }
        : {}),
      ...(parsed.data.cron_time !== undefined ? { cron_time: parsed.data.cron_time } : {}),
      ...(parsed.data.cron_timezone !== undefined
        ? { cron_timezone: parsed.data.cron_timezone }
        : {}),
      updated_at: now,
    };
    writeLocalDb(db);
    return NextResponse.json({ settings: db.settings });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .upsert({
      id: 1,
      ...parsed.data,
      updated_at: now,
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
}

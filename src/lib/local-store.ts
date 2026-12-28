import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { AppSettings, Candidate, ChatThread, Job } from "./types";
import { DEFAULT_FORM_FIELDS } from "./form-defaults";
import { slugifyJobTitle } from "./utils";

const DATA_DIR = path.join(process.cwd(), ".local-data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const CHATS_FILE = path.join(DATA_DIR, "chats.json");
const RESUMES_DIR = path.join(DATA_DIR, "resumes");
const MAX_CHAT_THREADS = 100;
const MAX_MESSAGES_PER_THREAD = 100;

interface LocalDatabase {
  jobs: Job[];
  candidates: Candidate[];
  settings: AppSettings;
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(RESUMES_DIR)) fs.mkdirSync(RESUMES_DIR, { recursive: true });
}

function normalizeJob(job: Partial<Job> & Pick<Job, "id" | "title" | "description" | "status" | "created_at" | "updated_at">): Job {
  return {
    id: job.id,
    slug: job.slug || slugifyJobTitle(job.title),
    title: job.title,
    department: job.department ?? null,
    location: job.location ?? null,
    experience: job.experience ?? null,
    salary_range: job.salary_range ?? null,
    employment_type: job.employment_type ?? "Full-time",
    description: job.description,
    about_role: job.about_role ?? job.description,
    responsibilities: job.responsibilities ?? null,
    qualifications: job.qualifications ?? null,
    qualification_bullets: Array.isArray(job.qualification_bullets) ? job.qualification_bullets : [],
    form_fields:
      Array.isArray(job.form_fields) && job.form_fields.length > 0
        ? job.form_fields
        : DEFAULT_FORM_FIELDS,
    linkedin_url: job.linkedin_url ?? null,
    status: job.status,
    last_checked_at: job.last_checked_at ?? null,
    created_at: job.created_at,
    updated_at: job.updated_at,
  };
}

function seedDatabase(): LocalDatabase {
  const now = new Date().toISOString();
  const jobId = "11111111-1111-4111-8111-111111111111";
  return {
    jobs: [
      {
        id: jobId,
        slug: "senior-full-stack-engineer",
        title: "Senior Full-Stack Engineer",
        department: "Engineering",
        location: "Chennai",
        experience: "2-4 Years",
        salary_range: "20-24 LPA",
        employment_type: "Full-time",
        about_role:
          "We are looking for a Senior Full-Stack Engineer to design, build, and ship modern web applications at Pixel Studios using React, Next.js, TypeScript, and Node.js.",
        responsibilities:
          "You will collaborate closely with product designers and backend engineers to build responsive interfaces, design scalable APIs, integrate LLM-powered workflows, and deploy reliable production releases on Vercel.",
        qualifications:
          "Ideal candidates combine strong full-stack fundamentals with a passion for clean UI craftsmanship and practical problem-solving.",
        qualification_bullets: [
          "2-4+ years of hands-on experience with React, Next.js (App Router), and TypeScript.",
          "Strong command of Tailwind CSS and responsive, pixel-accurate UI implementation.",
          "Experience building REST APIs with Node.js and PostgreSQL / Supabase.",
          "Familiarity with LLM API integrations, prompt design, and structured JSON outputs.",
          "Comfortable deploying and debugging production apps on Vercel.",
          "Clear communication skills and ownership mindset.",
        ],
        description:
          "We are looking for a Senior Full-Stack Engineer with 2-4+ years of experience in React, Next.js (App Router), TypeScript, Tailwind CSS, Node.js, and PostgreSQL/Supabase. Experience integrating LLM APIs, deploying on Vercel, and writing clean, maintainable code is a strong plus.",
        form_fields: DEFAULT_FORM_FIELDS,
        linkedin_url: null,
        status: "open",
        created_at: now,
        updated_at: now,
      },
    ],
    candidates: [],
    settings: {
      id: 1,
      report_email: process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com",
      cron_enabled: false,
      cron_time: "09:00",
      cron_timezone: "Asia/Kolkata",
      no_open_jobs_notified: false,
      last_report_sent_at: null,
      updated_at: now,
    },
  };
}

export function readLocalDb(): LocalDatabase {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = seedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  const raw = fs.readFileSync(DB_FILE, "utf8");
  const parsed = JSON.parse(raw) as LocalDatabase;
  parsed.jobs = (parsed.jobs || []).map(normalizeJob);
  parsed.settings = {
    id: 1,
    report_email: parsed.settings?.report_email || process.env.HR_REPORT_EMAIL || "hr@pixel-studios.com",
    cron_enabled: Boolean(parsed.settings?.cron_enabled),
    cron_time: parsed.settings?.cron_time || "09:00",
    cron_timezone: parsed.settings?.cron_timezone || "Asia/Kolkata",
    no_open_jobs_notified: Boolean(parsed.settings?.no_open_jobs_notified),
    last_report_sent_at: parsed.settings?.last_report_sent_at || null,
    updated_at: parsed.settings?.updated_at || new Date().toISOString(),
  };
  return parsed;
}

export function writeLocalDb(db: LocalDatabase) {
  ensureDirs();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

export function newId() {
  return crypto.randomUUID();
}

export function saveLocalResumeFile(storagePath: string, buffer: Buffer) {
  ensureDirs();
  const fullPath = path.join(RESUMES_DIR, storagePath);
  const parent = path.dirname(fullPath);
  if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true });
  fs.writeFileSync(fullPath, buffer);
}

export function readLocalResumeFile(storagePath: string): Buffer | null {
  const fullPath = path.join(RESUMES_DIR, storagePath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

export function deleteLocalResumeFile(storagePath: string) {
  const fullPath = path.join(RESUMES_DIR, storagePath);
  if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
}

export function readLocalChats(): ChatThread[] {
  ensureDirs();
  if (!fs.existsSync(CHATS_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(CHATS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatThread[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalChats(threads: ChatThread[]) {
  ensureDirs();
  const capped = [...threads]
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, MAX_CHAT_THREADS)
    .map((t) => ({
      ...t,
      messages: (t.messages || []).slice(-MAX_MESSAGES_PER_THREAD),
    }));
  fs.writeFileSync(CHATS_FILE, JSON.stringify(capped, null, 2), "utf8");
}

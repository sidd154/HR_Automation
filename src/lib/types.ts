export type JobStatus = "open" | "closed" | "archived";
export type CandidateStatus = "pending" | "shortlisted" | "not_selected" | "error";
export type CandidateHrTag = "selected" | "maybe" | "rejected" | null;
export type CandidateSource = "apply_link" | "upload";
export type FormFieldType = "text" | "email" | "tel" | "url" | "textarea" | "select";

export interface FormFieldConfig {
  id: string;
  key: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  enabled: boolean;
  options?: string[];
}

export interface Job {
  id: string;
  slug: string;
  title: string;
  department: string | null;
  location: string | null;
  experience: string | null;
  salary_range: string | null;
  employment_type: string | null;
  description: string;
  about_role: string | null;
  responsibilities: string | null;
  qualifications: string | null;
  qualification_bullets: string[];
  form_fields: FormFieldConfig[];
  linkedin_url: string | null;
  status: JobStatus;
  last_checked_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Candidate {
  id: string;
  job_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  cover_letter?: string | null;
  extra_fields?: Record<string, string>;
  source: CandidateSource;
  resume_filename: string;
  resume_storage_path: string;
  resume_text: string;
  status: CandidateStatus;
  hr_tag?: CandidateHrTag;
  hr_feedback?: string | null;
  match_score: number | null;
  summary: string | null;
  reasoning: string | null;
  strengths: string[];
  gaps: string[];
  model_used: string | null;
  emailed_at: string | null;
  resume_viewed_at?: string | null;
  created_at: string;
  jobs?: {
    id: string;
    title: string;
    status: JobStatus;
  };
}

export interface AppSettings {
  id: number;
  report_email: string;
  cron_enabled: boolean;
  cron_time: string;
  cron_timezone: string;
  no_open_jobs_notified: boolean;
  last_report_sent_at: string | null;
  updated_at: string;
}

export interface AnalysisResult {
  full_name?: string;
  email?: string | null;
  phone?: string | null;
  decision: "shortlisted" | "not_selected";
  match_score: number;
  summary: string;
  reasoning: string;
  strengths: string[];
  gaps: string[];
  model_used: string;
}

export interface ResumeAttachmentCard {
  id: string;
  full_name: string;
  job_title: string;
  status: CandidateStatus;
  hr_tag?: CandidateHrTag;
  hr_feedback?: string | null;
  match_score: number | null;
  resume_filename: string;
  reasoning: string | null;
  strengths: string[];
  gaps: string[];
}

export interface AppliedChatAction {
  candidate_name: string;
  summary: string;
}

export interface ChatMessageItem {
  role: "user" | "assistant";
  content: string;
  resumes?: ResumeAttachmentCard[];
  actions_applied?: AppliedChatAction[];
  created_at?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  job_id: string | null;
  messages: ChatMessageItem[];
  created_at: string;
  updated_at: string;
}

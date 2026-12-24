import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Banknote, MapPin, Star } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocalMode } from "@/lib/mode";
import { readLocalDb } from "@/lib/local-store";
import { DEFAULT_FORM_FIELDS } from "@/lib/form-defaults";
import { isValidUuid } from "@/lib/utils";
import type { Job } from "@/lib/types";
import { PixelLogo } from "@/components/PixelLogo";
import { ApplyForm } from "./ApplyForm";

export const dynamic = "force-dynamic";

async function getJob(jobIdOrSlug: string): Promise<Job | null> {
  const key = decodeURIComponent(jobIdOrSlug).trim();
  if (!key) return null;

  if (isLocalMode()) {
    const db = readLocalDb();
    return (
      db.jobs.find((j) => j.id === key || j.slug === key.toLowerCase()) || null
    );
  }

  const admin = createAdminClient();
  if (isValidUuid(key)) {
    const { data } = await admin.from("jobs").select("*").eq("id", key).single();
    if (data) return data as Job;
  }
  const { data } = await admin
    .from("jobs")
    .select("*")
    .eq("slug", key.toLowerCase())
    .single();
  return (data as Job) || null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<Metadata> {
  const { jobId } = await params;
  const job = await getJob(jobId);

  if (!job) {
    return {
      title: "Role Not Found | Pixel Studios",
    };
  }

  const metaParts = [job.location, job.experience, job.salary_range].filter(Boolean);
  const description =
    metaParts.length > 0
      ? `Apply for ${job.title} at Pixel Studios (${metaParts.join(" · ")}).`
      : `Apply for ${job.title} at Pixel Studios.`;

  return {
    title: `${job.title} | Pixel Studios`,
    description,
    openGraph: {
      title: `${job.title} | Pixel Studios`,
      description,
    },
  };
}

export default async function PublicApplyPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const job = await getJob(jobId);

  if (!job) {
    notFound();
  }

  const formFields =
    Array.isArray(job.form_fields) && job.form_fields.length > 0
      ? job.form_fields
      : DEFAULT_FORM_FIELDS;

  const aboutText = job.about_role?.trim() || job.description;
  const responsibilitiesText = job.responsibilities?.trim() || "";
  const qualificationsText = job.qualifications?.trim() || "";
  const bullets = Array.isArray(job.qualification_bullets)
    ? job.qualification_bullets.filter(Boolean)
    : [];

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#222222]">
      {/* Minimal white header with exact Pixel Studios logo */}
      <header className="w-full">
        <div className="max-w-[1060px] mx-auto px-6 md:px-10 pt-5 pb-6">
          <PixelLogo className="h-[64px]" />
        </div>
      </header>

      <main className="flex-1 w-full">
        <div className="max-w-[1060px] mx-auto px-6 md:px-10 pb-16">
          {/* Light grey sharp-cornered hero banner */}
          <section className="bg-[#F2F2F2] rounded-none px-7 py-7 md:px-10 md:py-9">
            <h1 className="text-[26px] md:text-[34px] font-medium tracking-tight text-[#222222] leading-tight">
              {job.title}
            </h1>

            <div className="mt-4 flex flex-wrap items-center gap-x-12 gap-y-3 text-[13px] text-[#333333]">
              {job.location && (
                <div className="inline-flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#F27127]" strokeWidth={1.8} />
                  <span>{job.location}</span>
                </div>
              )}
              {job.experience && (
                <div className="inline-flex items-center gap-2">
                  <Star className="w-4 h-4 text-[#F27127]" strokeWidth={1.8} />
                  <span>{job.experience}</span>
                </div>
              )}
              {job.salary_range && (
                <div className="inline-flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-[#F27127]" strokeWidth={1.8} />
                  <span>{job.salary_range}</span>
                </div>
              )}
            </div>
          </section>

          {/* 2-Column Main Content: Job Description (left) + Apply Form (right) */}
          <section className="mt-10 md:mt-11 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Left column (~60%) */}
            <div className="lg:col-span-7 space-y-8">
              {aboutText && (
                <div>
                  <h2 className="text-[17px] md:text-[18px] font-medium text-[#F27127] mb-2.5">
                    About the Role
                  </h2>
                  <p className="text-[13px] leading-[1.7] text-[#333333] whitespace-pre-wrap">
                    {aboutText}
                  </p>
                </div>
              )}

              {responsibilitiesText && (
                <div>
                  <h2 className="text-[17px] md:text-[18px] font-medium text-[#F27127] mb-2.5">
                    What You Will Be Doing
                  </h2>
                  <p className="text-[13px] leading-[1.7] text-[#333333] whitespace-pre-wrap">
                    {responsibilitiesText}
                  </p>
                </div>
              )}

              {(qualificationsText || bullets.length > 0) && (
                <div>
                  <h2 className="text-[17px] md:text-[18px] font-medium text-[#F27127] mb-2.5">
                    Qualification
                  </h2>
                  {qualificationsText && (
                    <p className="text-[13px] leading-[1.7] text-[#333333] whitespace-pre-wrap mb-3">
                      {qualificationsText}
                    </p>
                  )}
                  {bullets.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-[13px] leading-[1.6] text-[#333333]">
                      {bullets.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Right column (~40%): Borderless Apply now form */}
            <div className="lg:col-span-5 lg:pl-6">
              <h2 className="text-[20px] md:text-[22px] font-medium text-[#222222] mb-4">
                Apply now
              </h2>

              {job.status === "open" ? (
                <ApplyForm
                  jobId={job.id}
                  jobTitle={job.title}
                  fields={formFields}
                />
              ) : (
                <div className="border border-slate-300 bg-[#F2F2F2] p-5 text-center">
                  <p className="text-sm font-medium text-[#222222]">
                    This position is no longer open
                  </p>
                  <p className="text-xs text-[#4A4A4A] mt-1">
                    We are no longer accepting applications for this role.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Full-bleed light grey footer */}
      <footer className="w-full bg-[#F2F2F2] mt-auto">
        <div className="max-w-[1060px] mx-auto px-6 md:px-10 h-[56px] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#222222]">
          <div>© 2026 Pixel Studios Pvt. Ltd. All rights reserved.</div>
          <div className="flex items-center gap-2">
            <a href="#privacy" className="hover:text-[#0557B8] transition">
              Privacy Policy
            </a>
            <span className="text-[#666666]">|</span>
            <a href="#terms" className="hover:text-[#0557B8] transition">
              Terms of Use
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

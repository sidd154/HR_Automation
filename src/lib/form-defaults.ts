import type { FormFieldConfig } from "./types";

export const DEFAULT_FORM_FIELDS: FormFieldConfig[] = [
  {
    id: "field-full-name",
    key: "full_name",
    label: "Full Name",
    type: "text",
    required: true,
    enabled: true,
  },
  {
    id: "field-email",
    key: "email",
    label: "Email",
    type: "email",
    required: true,
    enabled: true,
  },
  {
    id: "field-phone",
    key: "phone",
    label: "Phone",
    type: "tel",
    required: false,
    enabled: true,
  },
  {
    id: "field-cover-letter",
    key: "cover_letter",
    label: "Cover Letter",
    type: "textarea",
    required: false,
    enabled: true,
  },
];

export function slugifyFieldKey(label: string) {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "custom_field";
}

export function buildCombinedJobDescription(input: {
  description?: string | null;
  about_role?: string | null;
  responsibilities?: string | null;
  qualifications?: string | null;
  qualification_bullets?: string[];
}) {
  const parts: string[] = [];
  if (input.about_role?.trim()) {
    parts.push(`About the Role:\n${input.about_role.trim()}`);
  }
  if (input.responsibilities?.trim()) {
    parts.push(`What You Will Be Doing:\n${input.responsibilities.trim()}`);
  }
  if (input.qualifications?.trim()) {
    parts.push(`Qualification:\n${input.qualifications.trim()}`);
  }
  if (input.qualification_bullets && input.qualification_bullets.length > 0) {
    parts.push(input.qualification_bullets.map((b) => `- ${b}`).join("\n"));
  }
  if (parts.length === 0 && input.description?.trim()) {
    return input.description.trim();
  }
  return parts.join("\n\n");
}

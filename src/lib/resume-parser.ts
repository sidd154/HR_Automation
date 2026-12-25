export type ResumeFileKind = "pdf" | "docx" | "doc" | "unknown";

export function getResumeFileKind(filename: string, mimeType?: string): ResumeFileKind {
  const lower = (filename || "").toLowerCase();
  if (lower.endsWith(".pdf") || mimeType === "application/pdf") return "pdf";
  if (
    lower.endsWith(".docx") ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (lower.endsWith(".doc") || mimeType === "application/msword") return "doc";
  return "unknown";
}

export function getResumeContentType(filename: string): string {
  const kind = getResumeFileKind(filename);
  if (kind === "pdf") return "application/pdf";
  if (kind === "docx") {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (kind === "doc") return "application/msword";
  return "application/octet-stream";
}

function cleanText(raw: string): string {
  return (raw || "").replace(/\r\n/g, "\n").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function extractResumeText(
  buffer: Buffer,
  filename: string,
  mimeType?: string
): Promise<string> {
  const kind = getResumeFileKind(filename, mimeType);

  if (kind === "pdf") {
    const { extractTextFromPdf } = await import("./pdf");
    return cleanText(await extractTextFromPdf(buffer));
  }

  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return cleanText(result.value);
  }

  if (kind === "doc") {
    const WordExtractor = (await import("word-extractor")).default;
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buffer);
    const body = doc.getBody() || "";
    const headers = doc.getHeaders?.() || "";
    const footers = doc.getFooters?.() || "";
    return cleanText([headers, body, footers].filter(Boolean).join("\n\n"));
  }

  return "";
}

export async function extractDocxPreviewHtml(buffer: Buffer): Promise<string> {
  const mammoth = await import("mammoth");
  const result = await mammoth.convertToHtml({ buffer });
  return result.value || "";
}

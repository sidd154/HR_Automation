export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  // Import core parser directly so pdf-parse's index.js does NOT try to read its test fixture PDF.
  const pdfParse = (await import("pdf-parse/lib/pdf-parse.js")).default;
  let data;
  try {
    data = await pdfParse(buffer);
  } catch {
    // pdf.js v1.10.100 inside pdf-parse can intermittently fail on lazy init; retry once.
    data = await pdfParse(buffer);
  }
  const cleaned = (data.text || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return cleaned;
}

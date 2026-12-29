import crypto from "crypto";

export function verifySyncKey(request: Request): boolean {
  const expected = process.env.SYNC_API_KEY || "";
  if (!expected) return false;
  const provided = request.headers.get("x-sync-key") || "";
  if (!provided || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

export function extractLinkedInJobId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match =
    url.match(/\/jobs\/view\/(\d+)/i) ||
    url.match(/\/hiring\/jobs\/(\d+)/i) ||
    url.match(/currentJobId=(\d+)/i) ||
    url.match(/\b(\d{8,12})\b/);
  return match ? match[1] : null;
}

export function normalizeLinkedInProfileUrl(url: string | null | undefined): string {
  if (!url) return "";
  return url
    .toLowerCase()
    .trim()
    .split("?")[0]
    .replace(/\/+$/, "")
    .replace(/^https?:\/\/(www\.)?/, "");
}

export function normalizeNameFileKey(name: string | null | undefined, filename: string | null | undefined): string {
  const n = (name || "").toLowerCase().trim().replace(/\s+/g, " ");
  const f = (filename || "").toLowerCase().trim();
  return n && f ? `${n}::${f}` : "";
}

export const SYNC_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-sync-key",
};

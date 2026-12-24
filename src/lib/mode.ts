export function isLocalMode(): boolean {
  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export const LOCAL_SESSION_COOKIE = "hr_local_session";
export const LOCAL_DEFAULT_EMAIL = process.env.LOCAL_HR_EMAIL || "hr@pixel-studios.com";
export const LOCAL_DEFAULT_PASSWORD = process.env.LOCAL_HR_PASSWORD || "admin";

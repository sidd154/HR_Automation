import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isLocalMode, LOCAL_SESSION_COOKIE } from "@/lib/mode";

export async function getSessionUser(): Promise<{ email: string } | null> {
  if (isLocalMode()) {
    const cookieStore = await cookies();
    const val = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
    if (!val) return null;
    return { email: val };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) return null;
  return { email: user.email };
}

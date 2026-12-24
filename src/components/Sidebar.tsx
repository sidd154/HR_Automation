"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Briefcase,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Settings,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PixelLogo } from "@/components/PixelLogo";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/jobs", label: "Job Postings", icon: Briefcase },
  { href: "/dashboard/candidates", label: "Candidates", icon: Users },
  { href: "/dashboard/chat", label: "HR AI Chatbot", icon: MessageSquare },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function Sidebar({ userEmail }: { userEmail?: string | null }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    const modeRes = await fetch("/api/auth/mode").catch(() => null);
    const modeData = modeRes ? await modeRes.json().catch(() => ({})) : {};
    if (modeData.local_mode) {
      await fetch("/api/auth/logout", { method: "POST" });
    } else {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="w-64 shrink-0 border-r border-neutral-200 bg-white flex flex-col justify-between min-h-screen sticky top-0">
      <div>
        <div className="px-6 py-5 border-b-2 border-[#F27127] flex items-center">
          <Link href="/dashboard" aria-label="Pixel Studios HR">
            <PixelLogo className="h-[52px]" />
          </Link>
        </div>

        <nav className="p-3 space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition",
                  active
                    ? "bg-[#111111] text-white border-l-4 border-[#F27127]"
                    : "text-neutral-700 hover:bg-orange-50 hover:text-[#F27127] border-l-4 border-transparent"
                )}
              >
                <Icon
                  className={cn(
                    "w-4 h-4 shrink-0",
                    active ? "text-[#F27127]" : "text-neutral-500"
                  )}
                />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-neutral-200">
        {userEmail && (
          <div className="text-xs text-neutral-500 truncate mb-2 px-2">
            {userEmail}
          </div>
        )}
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-neutral-700 hover:bg-neutral-100 hover:text-[#F27127] transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </aside>
  );
}

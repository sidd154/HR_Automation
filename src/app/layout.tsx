import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pixel Studios HR — AI Resume Screening Dashboard",
  description:
    "LinkedIn-safe resume intake, automated AI resume analysis, daily HR reports, and an interactive recruiting assistant.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}

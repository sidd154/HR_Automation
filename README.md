# Pixel Studios HR — AI Resume Screening Dashboard

A Vercel-ready Next.js HR dashboard that keeps your LinkedIn account **100% ban-proof** (zero scraping, zero unofficial cookies/APIs).

## Features
- **HR Login** (Supabase Auth — email & password)
- **Open Job Postings Manager** (create, edit, open/close roles)
- **Ban-Proof LinkedIn Resume Intake:**
  1. **Public Apply Link** (`/apply/[jobId]`) — attach this URL to your LinkedIn job post (*"Apply on company website"*). Candidates upload PDF resumes directly into your dashboard.
  2. **Bulk PDF Upload** — drag and drop downloaded LinkedIn Easy Apply resume PDFs into any job posting for instant batch analysis.
- **DeepSeek Resume Screening (Ollama Cloud API):** Scores each resume strictly against the job description, producing **Shortlisted** vs **Not Selected**, strengths, gaps, and clear reasoning.
- **HR AI Chatbot (`/dashboard/chat`):** Ask *"Why was Rahul rejected?"*, compare candidates, or say *"Pull up Priya's resume"* to view and download the PDF right inside the chat.
- **Daily Outbound Email Reports (Vercel Cron → Resend):** Sends daily shortlisted/not-selected summaries to `hr@pixel-studios.com` at **9:00 AM IST (`03:30 UTC`)**. Automatically pauses when no open job postings exist. *(Email is outbound only — resumes never come from email sync.)*

---

## 1. Set Up Supabase
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the entire script in [`supabase/schema.sql`](./supabase/schema.sql).
3. Go to **Authentication → Users → Add user** and create the HR login account (e.g., `hr@pixel-studios.com`).
4. Copy your project values from **Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

## 2. Get Your Ollama Cloud API Key
1. Sign in at [ollama.com](https://ollama.com) and create an API key.
2. Default values in `.env.example`:
   - `OLLAMA_BASE_URL=https://ollama.com/api`
   - `OLLAMA_API_KEY=<your key>`
   - `OLLAMA_MODEL=deepseek-v3.1:671b-cloud` *(change to any DeepSeek model enabled on your Ollama Cloud account)*

## 3. Configure Outbound Email (Resend)
1. Create a free account at [resend.com](https://resend.com) and create an API key (`RESEND_API_KEY`).
2. Verify your sending domain (e.g. `pixel-studios.com`) so `EMAIL_FROM` can send to `hr@pixel-studios.com`.

## 4. Run Locally
```bash
cp .env.example .env.local
# fill in your Supabase, Ollama Cloud, and Resend keys
npm install
npm run dev
```

## 5. Deploy to Vercel
1. Push this folder to a GitHub repository.
2. Import the repo into [vercel.com](https://vercel.com).
3. Add all environment variables from `.env.example` (including a strong random `CRON_SECRET`).
4. Deploy! `vercel.json` automatically configures the daily cron job at `30 3 * * *` (9:00 AM IST).

# Pixel Studios HR — 1-Click LinkedIn Resume Sync (Chrome Extension)

## Install in 30 Seconds
1. Open Chrome and go to **`chrome://extensions`**.
2. Turn ON **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this **`chrome-extension`** folder.
4. Pin **Pixel Studios HR — LinkedIn Resume Sync** to your toolbar.

## One-Time Setup
1. Click the extension icon → click the **⚙** button.
2. **Dashboard Server URL:** `https://jobs.pixel-studios.com`
3. **Sync API Key:** Copy `SYNC_API_KEY` from your server's `.env.local`.
4. Click **Save Connection**.

## Daily Usage
1. Open any job's **Applicants** page on LinkedIn in Chrome.
2. Click the extension icon — it auto-matches the LinkedIn Job ID (or lets you pick the matching open role and link it forever).
3. Click **Sync New Resumes (max 25)**.
   - Already-synced applicants are **skipped before downloading any file**.
   - Paces requests gently (1.5–3.5s random delay between applicants).
   - Pulls name, email, phone, LinkedIn profile URL, screening answers, and `.pdf` / `.doc` / `.docx` resumes.
   - Stops immediately if LinkedIn asks for sign-in, 2FA, or security verification.
   - Supports **Retry Failed Only** if a request fails mid-batch.

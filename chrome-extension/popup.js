const DEFAULT_SERVER_URL = "https://jobs.pixel-studios.com";
const BATCH_LIMIT = 25;

let activeTab = null;
let pageInfo = null;
let jobs = [];
let failedQueue = [];

const $ = (id) => document.getElementById(id);

function normalizeProfileUrl(url) {
  if (!url) return "";
  return url
    .toLowerCase()
    .trim()
    .split("?")[0]
    .replace(/\/+$/, "")
    .replace(/^https?:\/\/(www\.)?/, "");
}

function humanDelay() {
  return new Promise((r) => setTimeout(r, 1500 + Math.floor(Math.random() * 2000)));
}

function logLine(text) {
  const box = $("logBox");
  box.classList.remove("hidden");
  const div = document.createElement("div");
  div.textContent = text;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function setStatus(text, type = "") {
  const el = $("statusBox");
  el.textContent = text;
  el.className = `status-box ${type}`.trim();
}

function base64ToBlob(base64, contentType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: contentType || "application/pdf" });
}

async function getConfig() {
  const data = await chrome.storage.local.get(["serverUrl", "syncKey"]);
  return {
    serverUrl: (data.serverUrl || DEFAULT_SERVER_URL).replace(/\/$/, ""),
    syncKey: data.syncKey || "",
  };
}

async function sendToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (res) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(res);
      }
    });
  });
}

function selectedJob() {
  const id = $("jobSelect").value;
  return jobs.find((j) => j.id === id) || null;
}

function updateLinkCheckboxVisibility() {
  const job = selectedJob();
  const wrap = $("linkWrap");
  if (job && pageInfo?.jobId && !job.linkedin_job_id) {
    wrap.classList.remove("hidden");
  } else {
    wrap.classList.add("hidden");
  }
}

async function init() {
  const cfg = await getConfig();
  $("serverUrl").value = cfg.serverUrl;
  $("syncKey").value = cfg.syncKey;

  if (!cfg.syncKey) {
    $("settingsPanel").classList.remove("hidden");
    setStatus("Add your Sync API Key in Settings (⚙) first.", "error");
    return;
  }

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tabs[0];

  if (!activeTab?.url || !activeTab.url.includes("linkedin.com/")) {
    setStatus("Open a LinkedIn job's Applicants page first, then click this extension.", "error");
    return;
  }

  try {
    pageInfo = await sendToTab(activeTab.id, { type: "GET_PAGE_INFO" });
  } catch {
    setStatus("Refresh the LinkedIn tab once and reopen this popup.", "error");
    return;
  }

  if (pageInfo.blocked) {
    setStatus(pageInfo.blocked, "error");
    return;
  }

  // Load open jobs + dedupe keys from Pixel Studios HR
  try {
    const res = await fetch(`${cfg.serverUrl}/api/sync/jobs`, {
      headers: { "x-sync-key": cfg.syncKey },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not connect to Pixel HR.");
    jobs = data.jobs || [];
  } catch (err) {
    setStatus(`Connection error: ${err.message}`, "error");
    return;
  }

  if (jobs.length === 0) {
    setStatus("No open job postings found in Pixel Studios HR.", "error");
    return;
  }

  const select = $("jobSelect");
  select.innerHTML = "";
  let matchedJob = null;

  for (const j of jobs) {
    const opt = document.createElement("option");
    opt.value = j.id;
    opt.textContent = `${j.title} (${j.total_applicants})`;
    select.appendChild(opt);
    if (pageInfo.jobId && j.linkedin_job_id === pageInfo.jobId) {
      matchedJob = j;
    }
  }

  if (matchedJob) {
    select.value = matchedJob.id;
    setStatus("Auto-matched to the exact Pixel Studios HR job posting.", "ok");
  } else {
    setStatus("Select the matching open role below before syncing.");
  }

  $("liJobTitle").textContent = pageInfo.jobTitle || "LinkedIn Job";
  $("matchSection").classList.remove("hidden");
  updateLinkCheckboxVisibility();

  // Preview applicant count on current page
  const listRes = await sendToTab(activeTab.id, { type: "LIST_APPLICANTS" });
  if (!listRes.blocked) {
    const job = selectedJob();
    const dedupeProfiles = new Set(job?.dedupe?.linkedin_urls || []);
    const onPage = listRes.applicants || [];
    const known = onPage.filter(
      (a) => a.linkedinUrl && dedupeProfiles.has(normalizeProfileUrl(a.linkedinUrl))
    ).length;
    const approxNew = Math.max(0, onPage.length - known);

    $("countsRow").innerHTML = `
      <span class="pill orange">${approxNew} likely new</span>
      <span class="pill green">${known} already synced</span>
      <span class="pill">${onPage.length} on page</span>
    `;
  }
}

async function runSync(retryOnly = false) {
  const cfg = await getConfig();
  const job = selectedJob();
  if (!job || !activeTab) return;

  $("syncBtn").disabled = true;
  $("retryBtn").disabled = true;
  $("progressWrap").classList.remove("hidden");
  $("logBox").innerHTML = "";
  $("logBox").classList.remove("hidden");

  const linkUrl =
    !job.linkedin_job_id &&
    pageInfo?.jobId &&
    $("linkJobCheckbox").checked
      ? `https://www.linkedin.com/jobs/view/${pageInfo.jobId}`
      : "";

  const dedupeProfiles = new Set(job.dedupe?.linkedin_urls || []);
  let synced = 0;
  let skipped = 0;
  let stopped = false;
  let pageNum = 1;
  const maxPages = 10;
  const nextFailed = [];

  async function processSingleApplicant(item, isFirstUpload) {
    const extracted = await sendToTab(activeTab.id, {
      type: "EXTRACT_APPLICANT",
      index: item.index,
      name: item.name,
      subtitle: item.subtitle,
      location: item.location,
    });

    if (extracted.blocked) {
      setStatus(extracted.blocked, "error");
      logLine(`STOPPED: ${extracted.blocked}`);
      stopped = true;
      return;
    }
    if (!extracted.ok) {
      throw new Error(extracted.error || "Extraction failed");
    }

    const d = extracted.detail;
    const fd = new FormData();
    fd.append("job_id", job.id);
    if (linkUrl && isFirstUpload) fd.append("link_linkedin_url", linkUrl);
    fd.append("full_name", d.full_name || "");
    fd.append("email", d.email || "");
    fd.append("phone", d.phone || "");
    fd.append("linkedin_url", d.linkedin_url || item.linkedinUrl || "");
    fd.append("extra_fields", JSON.stringify(d.extra_fields || {}));

    if (extracted.resume?.base64) {
      const blob = base64ToBlob(extracted.resume.base64, extracted.resume.contentType);
      fd.append("resume", blob, d.resume_filename || "resume.pdf");
    }

    const apiRes = await fetch(`${cfg.serverUrl}/api/sync/applicant`, {
      method: "POST",
      headers: { "x-sync-key": cfg.syncKey },
      body: fd,
    });
    const apiData = await apiRes.json();
    if (!apiRes.ok) throw new Error(apiData.error || "Upload failed");

    if (apiData.skipped) {
      skipped += 1;
      logLine(`SKIP (duplicate): ${d.full_name}`);
    } else {
      synced += 1;
      if (d.linkedin_url) dedupeProfiles.add(normalizeProfileUrl(d.linkedin_url));
      const scoreStr = typeof apiData.match_score === "number" ? `${apiData.match_score}/100` : "pending";
      const fileNote = extracted.resume?.base64 ? "" : " [no resume]";
      logLine(`OK: ${apiData.full_name} → ${apiData.status} (${scoreStr})${fileNote}`);
    }
  }

  if (retryOnly) {
    const queue = [...failedQueue];
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      $("progressText").textContent = `Retrying ${i + 1}/${queue.length}: ${item.name || "Applicant"}...`;
      $("progressFill").style.width = `${Math.round(((i + 1) / queue.length) * 100)}%`;
      try {
        await processSingleApplicant(item, false);
      } catch (err) {
        nextFailed.push(item);
        logLine(`FAIL: ${item.name || "Applicant"} — ${err.message}`);
      }
      if (stopped) break;
      if (i < queue.length - 1) await humanDelay();
    }
  } else {
    // Auto-paginate through LinkedIn applicant pages until BATCH_LIMIT new synced or no Next Page
    while (!stopped && synced < BATCH_LIMIT && pageNum <= maxPages) {
      const listRes = await sendToTab(activeTab.id, { type: "LIST_APPLICANTS" });
      if (listRes.blocked) {
        setStatus(listRes.blocked, "error");
        logLine(`STOPPED: ${listRes.blocked}`);
        stopped = true;
        break;
      }

      const pageQueue = [];
      for (const a of listRes.applicants || []) {
        const norm = normalizeProfileUrl(a.linkedinUrl);
        if (norm && dedupeProfiles.has(norm)) {
          skipped += 1;
          logLine(`SKIP (already synced): ${a.name}`);
        } else {
          pageQueue.push(a);
        }
      }

      if (pageQueue.length > 0) {
        for (let i = 0; i < pageQueue.length && synced < BATCH_LIMIT; i++) {
          const item = pageQueue[i];
          $("progressText").textContent = `Page ${pageNum} · ${synced}/${BATCH_LIMIT} synced · ${item.name || "Applicant"}...`;
          $("progressFill").style.width = `${Math.min(100, Math.round(((synced + 1) / BATCH_LIMIT) * 100))}%`;
          try {
            await processSingleApplicant(item, synced === 0);
          } catch (err) {
            nextFailed.push(item);
            logLine(`FAIL: ${item.name || "Applicant"} — ${err.message}`);
          }
          if (stopped) break;
          if (i < pageQueue.length - 1 && synced < BATCH_LIMIT) await humanDelay();
        }
      } else {
        logLine(`Page ${pageNum}: all applicants already synced.`);
      }

      if (stopped || synced >= BATCH_LIMIT || !listRes.hasNextPage) break;

      logLine(`Moving to page ${pageNum + 1}...`);
      const nextRes = await sendToTab(activeTab.id, { type: "NEXT_PAGE" });
      if (!nextRes?.ok) break;
      pageNum += 1;
      await humanDelay();
    }
  }

  failedQueue = nextFailed;
  $("progressFill").style.width = "100%";
  $("progressText").textContent = `Done · Synced ${synced} · Skipped ${skipped} · Failed ${failedQueue.length}`;
  setStatus(
    stopped
      ? `Paused. Synced ${synced}, skipped ${skipped}, failed ${failedQueue.length}.`
      : `Finished! Synced ${synced} new, skipped ${skipped} duplicates, ${failedQueue.length} failed.`,
    failedQueue.length === 0 && !stopped ? "ok" : "error"
  );

  $("retryBtn").classList.toggle("hidden", failedQueue.length === 0);
  $("retryBtn").disabled = false;
  $("syncBtn").disabled = false;
}

$("settingsToggle").addEventListener("click", () => {
  $("settingsPanel").classList.toggle("hidden");
});

$("saveSettingsBtn").addEventListener("click", async () => {
  const serverUrl = $("serverUrl").value.trim().replace(/\/$/, "") || DEFAULT_SERVER_URL;
  const syncKey = $("syncKey").value.trim();
  await chrome.storage.local.set({ serverUrl, syncKey });
  $("settingsMsg").textContent = "Saved! Reloading...";
  setTimeout(() => {
    $("settingsPanel").classList.add("hidden");
    $("settingsMsg").textContent = "";
    void init();
  }, 600);
});

$("jobSelect").addEventListener("change", updateLinkCheckboxVisibility);
$("syncBtn").addEventListener("click", () => void runSync(false));
$("retryBtn").addEventListener("click", () => void runSync(true));

void init();

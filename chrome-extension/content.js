/* Pixel Studios HR — LinkedIn Applicants Content Script
 * All LinkedIn DOM selectors are isolated in SELECTORS below so they are easy
 * to update if LinkedIn ever adjusts its page markup.
 *
 * Strictly human-triggered: nothing runs automatically in the background.
 */

(() => {
  if (window.__pixelHrSyncLoaded) return;
  window.__pixelHrSyncLoaded = true;

  const SELECTORS = {
    jobTitle: [
      ".hiring-job-header__title",
      ".job-details-jobs-unified-top-card__job-title",
      "h1.t-24",
      "h1",
    ],
    applicantItems: [
      "li.hiring-applicants__list-item",
      ".hiring-applicants__left-rail li",
      "[data-test-applicant-list-item]",
    ],
    applicantName: [
      ".hiring-people-card__title",
      ".artdeco-entity-lockup__title",
      "h2",
    ],
    applicantSubtitle: [
      ".hiring-people-card__subtitle",
      ".artdeco-entity-lockup__subtitle",
    ],
    applicantLocation: [
      ".hiring-people-card__caption",
      ".artdeco-entity-lockup__caption",
    ],
    detailPane: [
      ".hiring-applicant-header",
      ".hiring-applicants__right-rail",
      ".hiring-detail-panel",
      "main",
    ],
    profileLinks: [
      'a[href*="/in/"]',
    ],
    resumeLinks: [
      'a[href*="resume"]',
      'a[href*=".pdf"]',
      'a[href*=".docx"]',
      'a[href*=".doc"]',
      'a[download]',
      'a[aria-label*="resume" i]',
      'a[aria-label*="download" i]',
    ],
    questionItems: [
      ".hiring-screening-questions__list-item",
      ".hiring-applicant-qualifications__item",
    ],
    nextPageBtn: [
      'button[aria-label="Next"]',
      ".artdeco-pagination__button--next:not([disabled])",
    ],
  };

  function queryFirst(root, selectors) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function queryAllFirst(root, selectors) {
    for (const sel of selectors) {
      const list = Array.from(root.querySelectorAll(sel));
      if (list.length > 0) return list;
    }
    return [];
  }

  function cleanText(el) {
    return el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "";
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function extractJobIdFromUrl(url) {
    const match =
      url.match(/\/hiring\/jobs\/(\d+)/i) ||
      url.match(/\/jobs\/view\/(\d+)/i) ||
      url.match(/currentJobId=(\d+)/i);
    return match ? match[1] : null;
  }

  function isBlockedOrAuthPage() {
    const url = window.location.href.toLowerCase();
    if (
      url.includes("/login") ||
      url.includes("/checkpoint/") ||
      url.includes("/authwall")
    ) {
      return "LinkedIn requires sign-in or verification in this tab. Complete it and try again.";
    }
    const text = (document.body?.innerText || "").slice(0, 1500).toLowerCase();
    if (text.includes("let's do a quick security check") || text.includes("verify you are a human")) {
      return "LinkedIn security verification detected. Complete it manually in Chrome, then click Sync again.";
    }
    return null;
  }

  function getPageInfo() {
    const blocked = isBlockedOrAuthPage();
    if (blocked) {
      return { blocked, jobId: null, jobTitle: "", url: window.location.href, applicantCount: 0 };
    }
    const jobId = extractJobIdFromUrl(window.location.href);
    const titleEl = queryFirst(document, SELECTORS.jobTitle);
    const items = queryAllFirst(document, SELECTORS.applicantItems);
    return {
      blocked: null,
      jobId,
      jobTitle: cleanText(titleEl) || "LinkedIn Job",
      url: window.location.href,
      applicantCount: items.length,
    };
  }

  function extractDetailData(fallbackName, fallbackHeadline, fallbackLocation) {
    const pane = queryFirst(document, SELECTORS.detailPane) || document;
    const text = pane.innerText || "";

    const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = text.match(/(\+?\d[\d\s\-()]{8,16}\d)/);

    const profileLinkEl = queryFirst(pane, SELECTORS.profileLinks);
    const linkedinUrl = profileLinkEl
      ? profileLinkEl.href.split("?")[0]
      : "";

    // Find resume download link
    let resumeUrl = "";
    let resumeName = "";
    for (const sel of SELECTORS.resumeLinks) {
      const candidates = Array.from(pane.querySelectorAll(sel));
      for (const a of candidates) {
        const href = a.href || "";
        const label = `${a.getAttribute("aria-label") || ""} ${a.innerText || ""}`.toLowerCase();
        if (
          href &&
          (href.startsWith("http") || href.startsWith("blob:")) &&
          (label.includes("resume") ||
            label.includes("download") ||
            /\.(pdf|docx?|rtf)(\?|$)/i.test(href) ||
            href.includes("resume"))
        ) {
          resumeUrl = href;
          const attrDownload = a.getAttribute("download");
          if (attrDownload) {
            resumeName = attrDownload;
          } else {
            const pathPart = href.split("?")[0].split("/").pop() || "";
            resumeName = /\.(pdf|docx?)$/i.test(pathPart) ? decodeURIComponent(pathPart) : "";
          }
          break;
        }
      }
      if (resumeUrl) break;
    }

    // Extract screening Q&A into extra_fields
    const extraFields = {};
    if (fallbackHeadline) extraFields["Current Role / Headline"] = fallbackHeadline;
    if (fallbackLocation) extraFields["Location"] = fallbackLocation;

    const qItems = queryAllFirst(pane, SELECTORS.questionItems);
    qItems.forEach((item, idx) => {
      const lines = (item.innerText || "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length >= 2) {
        extraFields[lines[0].slice(0, 120)] = lines.slice(1).join(" ").slice(0, 500);
      } else if (lines.length === 1) {
        extraFields[`Screening Note ${idx + 1}`] = lines[0].slice(0, 500);
      }
    });

    const fullName =
      fallbackName ||
      cleanText(queryFirst(pane, SELECTORS.applicantName)) ||
      "LinkedIn Applicant";

    return {
      full_name: fullName,
      email: emailMatch ? emailMatch[0] : "",
      phone: phoneMatch ? phoneMatch[1].trim() : "",
      linkedin_url: linkedinUrl,
      resume_url: resumeUrl,
      resume_filename: resumeName || `${fullName.replace(/[^a-zA-Z0-9]+/g, "_")}_Resume.pdf`,
      extra_fields: extraFields,
    };
  }

  async function fetchResumeAsBase64(url) {
    if (!url) return null;
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) throw new Error(`Resume download failed (HTTP ${res.status})`);
    const contentType = res.headers.get("content-type") || "application/pdf";
    const disposition = res.headers.get("content-disposition") || "";
    const fnMatch = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
    const detectedName = fnMatch ? decodeURIComponent(fnMatch[1]) : "";
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) return null;

    // Convert ArrayBuffer to base64 safely in chunks
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return {
      base64: btoa(binary),
      contentType,
      detectedName,
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "GET_PAGE_INFO") {
      sendResponse(getPageInfo());
      return true;
    }

    if (msg.type === "LIST_APPLICANTS") {
      const blocked = isBlockedOrAuthPage();
      if (blocked) {
        sendResponse({ blocked, applicants: [], hasNextPage: false });
        return true;
      }
      const items = queryAllFirst(document, SELECTORS.applicantItems);
      const applicants = items.map((el, index) => {
        const name = cleanText(queryFirst(el, SELECTORS.applicantName));
        const subtitle = cleanText(queryFirst(el, SELECTORS.applicantSubtitle));
        const location = cleanText(queryFirst(el, SELECTORS.applicantLocation));
        const profileEl = queryFirst(el, SELECTORS.profileLinks);
        const linkedinUrl = profileEl ? profileEl.href.split("?")[0] : "";
        return { index, name, subtitle, location, linkedinUrl };
      });
      const nextBtn = queryFirst(document, SELECTORS.nextPageBtn);
      sendResponse({ blocked: null, applicants, hasNextPage: Boolean(nextBtn) });
      return true;
    }

    if (msg.type === "EXTRACT_APPLICANT") {
      (async () => {
        try {
          const blocked = isBlockedOrAuthPage();
          if (blocked) {
            sendResponse({ blocked, ok: false });
            return;
          }
          const items = queryAllFirst(document, SELECTORS.applicantItems);
          const item = items[msg.index];
          if (!item) {
            sendResponse({ ok: false, error: "Applicant row not found on page." });
            return;
          }
          item.scrollIntoView({ behavior: "instant", block: "center" });
          item.click();
          await sleep(1000 + Math.floor(Math.random() * 600));

          const detail = extractDetailData(msg.name, msg.subtitle, msg.location);
          let resumePayload = null;
          if (detail.resume_url) {
            try {
              resumePayload = await fetchResumeAsBase64(detail.resume_url);
              if (resumePayload?.detectedName) {
                detail.resume_filename = resumePayload.detectedName;
              }
            } catch (err) {
              // Keep metadata even if resume file download fails; caller reports warning
              detail.resume_error = err.message;
            }
          }

          sendResponse({ ok: true, detail, resume: resumePayload });
        } catch (err) {
          sendResponse({ ok: false, error: err.message || "Extraction failed." });
        }
      })();
      return true;
    }

    if (msg.type === "NEXT_PAGE") {
      const nextBtn = queryFirst(document, SELECTORS.nextPageBtn);
      if (!nextBtn) {
        sendResponse({ ok: false });
        return true;
      }
      nextBtn.click();
      setTimeout(() => sendResponse({ ok: true }), 1800);
      return true;
    }

    return false;
  });
})();

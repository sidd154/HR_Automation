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
      "[data-test-job-title]",
      "h1.t-24",
      "h1",
    ],
    applicantItems: [
      "li.hiring-applicants__list-item",
      ".hiring-applicants__left-rail li",
      "[data-test-applicant-list-item]",
      ".hiring-applicants-list li",
      "ul.artdeco-list > li",
    ],
    applicantName: [
      ".hiring-people-card__title",
      ".artdeco-entity-lockup__title",
      "[data-test-applicant-name]",
      "h2",
      "strong",
    ],
    applicantSubtitle: [
      ".hiring-people-card__subtitle",
      ".artdeco-entity-lockup__subtitle",
      "[data-test-applicant-headline]",
    ],
    applicantLocation: [
      ".hiring-people-card__caption",
      ".artdeco-entity-lockup__caption",
      "[data-test-applicant-location]",
    ],
    detailPane: [
      ".hiring-applicants__right-rail",
      ".hiring-detail-panel",
      ".hiring-applicant-header",
      "[data-test-applicant-detail]",
      "main",
    ],
    profileLinks: [
      'a[href*="/in/"]',
    ],
    revealContactButtons: [
      'button[aria-label*="contact" i]',
      'button[data-control-name*="contact" i]',
      'button',
    ],
    moreButtons: [
      'button[aria-label*="More" i]',
      'button[aria-haspopup="menu"]',
    ],
    resumeLinks: [
      'a[href*="resume" i]',
      'a[href*=".pdf" i]',
      'a[href*=".docx" i]',
      'a[href*=".doc" i]',
      'a[download]',
      'a[aria-label*="resume" i]',
      'a[aria-label*="download" i]',
      'button[aria-label*="download resume" i]',
    ],
    questionItems: [
      ".hiring-screening-questions__list-item",
      ".hiring-applicant-qualifications__item",
      "[data-test-screening-question]",
    ],
    nextPageBtn: [
      'button[aria-label="Next"]:not([disabled])',
      ".artdeco-pagination__button--next:not([disabled])",
      'button[data-test-pagination-page-btn="next"]:not([disabled])',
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

  function findResumeLink(root) {
    for (const sel of SELECTORS.resumeLinks) {
      const candidates = Array.from(root.querySelectorAll(sel));
      for (const el of candidates) {
        if (el.tagName !== "A") continue;
        const href = el.href || "";
        const label = `${el.getAttribute("aria-label") || ""} ${el.innerText || ""}`.toLowerCase();
        if (
          href &&
          (href.startsWith("http") || href.startsWith("blob:")) &&
          (label.includes("resume") ||
            label.includes("download") ||
            /\.(pdf|docx?|rtf)(\?|$)/i.test(href) ||
            href.toLowerCase().includes("resume"))
        ) {
          let resumeName = "";
          const attrDownload = el.getAttribute("download");
          if (attrDownload) {
            resumeName = attrDownload;
          } else {
            const pathPart = href.split("?")[0].split("/").pop() || "";
            resumeName = /\.(pdf|docx?)$/i.test(pathPart) ? decodeURIComponent(pathPart) : "";
          }
          return { resumeUrl: href, resumeName };
        }
      }
    }
    return { resumeUrl: "", resumeName: "" };
  }

  // Click-to-reveal helper for collapsed "Contact info" or "More" menus inside the detail pane
  async function revealHiddenDetails(pane) {
    // 1. Gently click "Show contact info" / "Contact" if email/phone isn't already visible
    const paneText = pane.innerText || "";
    const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(paneText);
    if (!hasEmail) {
      const buttons = Array.from(pane.querySelectorAll("button"));
      for (const btn of buttons) {
        const label = `${btn.getAttribute("aria-label") || ""} ${btn.innerText || ""}`.toLowerCase();
        if (
          (label.includes("show contact") || label.includes("contact info") || label === "contact") &&
          !btn.disabled &&
          btn.getAttribute("aria-expanded") !== "true"
        ) {
          btn.click();
          await sleep(450);
          break;
        }
      }
    }

    // 2. If no resume link is directly visible, check the "More" dropdown menu inside the pane
    const existingResume = findResumeLink(pane);
    if (!existingResume.resumeUrl) {
      const moreBtn = queryFirst(pane, SELECTORS.moreButtons);
      if (moreBtn && !moreBtn.disabled && moreBtn.getAttribute("aria-expanded") !== "true") {
        moreBtn.click();
        await sleep(450);
      }
    }
  }

  function extractDetailData(fallbackName, fallbackHeadline, fallbackLocation) {
    const pane = queryFirst(document, SELECTORS.detailPane) || document;
    const text = pane.innerText || "";
    const fullDocText = document.body?.innerText || "";

    const emailMatch =
      text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/) ||
      fullDocText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = text.match(/(\+?\d[\d\s\-()]{8,16}\d)/);

    const profileLinkEl = queryFirst(pane, SELECTORS.profileLinks);
    const linkedinUrl = profileLinkEl ? profileLinkEl.href.split("?")[0] : "";

    // Check both the detail pane and document (in case "More" menu opened in a portal)
    let { resumeUrl, resumeName } = findResumeLink(pane);
    if (!resumeUrl) {
      ({ resumeUrl, resumeName } = findResumeLink(document));
    }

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
      const applicants = items
        .map((el, index) => {
          const name = cleanText(queryFirst(el, SELECTORS.applicantName));
          const subtitle = cleanText(queryFirst(el, SELECTORS.applicantSubtitle));
          const location = cleanText(queryFirst(el, SELECTORS.applicantLocation));
          const profileEl = queryFirst(el, SELECTORS.profileLinks);
          const linkedinUrl = profileEl ? profileEl.href.split("?")[0] : "";
          return { index, name, subtitle, location, linkedinUrl };
        })
        // Guard against layout changes picking up empty/junk rows
        .filter((a) => a.name && a.name.length >= 2);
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

          const pane = queryFirst(document, SELECTORS.detailPane) || document;
          await revealHiddenDetails(pane);

          const detail = extractDetailData(msg.name, msg.subtitle, msg.location);
          let resumePayload = null;
          if (detail.resume_url) {
            try {
              resumePayload = await fetchResumeAsBase64(detail.resume_url);
              if (resumePayload?.detectedName) {
                detail.resume_filename = resumePayload.detectedName;
              }
            } catch (err) {
              detail.resume_error = err.message;
            }
          }

          // Press Escape to close any opened "More" dropdown menu cleanly
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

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
      nextBtn.scrollIntoView({ behavior: "instant", block: "center" });
      nextBtn.click();
      setTimeout(() => sendResponse({ ok: true }), 2200);
      return true;
    }

    return false;
  });
})();

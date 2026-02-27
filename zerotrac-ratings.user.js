// ==UserScript==
// @name         Zerotrac LeetCode Ratings
// @namespace    zerotrac-leetcode
// @version      1.0.0
// @description  Display zerotrac contest ratings 
// @license      MIT
// @author       inkitori
// @match        *://leetcode.com/*
// @match        *://leetcode.cn/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        window.onurlchange
// @connect      zerotrac.github.io
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const DATA_URL =
    "https://zerotrac.github.io/leetcode_problem_rating/data.json";
  const CACHE_KEY = "zerotrac_ratings_cache";
  const CACHE_TS_KEY = "zerotrac_ratings_cache_ts";
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  const BADGE_MARKER = "zt-injected-badge";
  const CARD_MARKER = "zt-card-injected";

  let ratingsBySlug = {};
  let dataReady = false;
  let problemsetObserver = null;

  // rating colors

  function ratingColorCSS(r) {
    if (r < 1200) return "color: #00b8a3";
    if (r < 1400) return "color: #00af9b";
    if (r < 1600) return "color: #2db55d";
    if (r < 2000) return "color: #ffb800";
    if (r < 2200) return "color: #ff6100";
    if (r < 2500) return "color: #ea3546";
    return "color: #a855f7";
  }

  // api fetches

  function loadRatings() {
    return new Promise((resolve) => {
      const cachedTs = GM_getValue(CACHE_TS_KEY, 0);
      if (Date.now() - cachedTs < CACHE_TTL_MS) {
        try {
          const cached = JSON.parse(GM_getValue(CACHE_KEY, "[]"));
          if (cached.length > 0) {
            buildLookups(cached);
            resolve();
            return;
          }
        } catch (_) {
          // check for corrupt cache and refresh
        }
      }

      GM_xmlhttpRequest({
        method: "GET",
        url: DATA_URL,
        onload(resp) {
          try {
            const data = JSON.parse(resp.responseText);
            GM_setValue(CACHE_KEY, resp.responseText);
            GM_setValue(CACHE_TS_KEY, Date.now());
            buildLookups(data);
          } catch (e) {
            console.error("[Zerotrac] Failed to parse rating data:", e);
          }
          resolve();
        },
        onerror() {
          console.error("[Zerotrac] Failed to fetch rating data");
          resolve();
        },
      });
    });
  }

  function buildLookups(data) {
    ratingsBySlug = {};
    for (const entry of data) {
      ratingsBySlug[entry.TitleSlug] = entry;
    }
    dataReady = true;
  }

  // dom helpers

  function waitForElement(selector, timeout = 5000) {
    return new Promise((resolve) => {
      const existing = document.querySelector(selector);
      if (existing) return resolve(existing);

      let timer;
      const observer = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) {
          observer.disconnect();
          clearTimeout(timer);
          resolve(el);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      timer = setTimeout(() => {
        observer.disconnect();
        resolve(null);
      }, timeout);
    });
  }

  function debounce(fn, ms) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  // add ratings to /problem

  async function injectProblemBadge() {
    if (!dataReady) return;

    const slug = (location.pathname.match(/\/problems\/([^/]+)/) || [])[1];
    if (!slug) return;
    const entry = ratingsBySlug[slug];
    if (!entry) return;
    if (document.querySelector(`.${BADGE_MARKER}`)) return;

    const diffEl = await waitForElement('div[class*="text-difficulty-"]');
    if (!diffEl) return;

    const container = diffEl.parentElement;
    if (!container || container.querySelector(`.${BADGE_MARKER}`)) return;

    const rating = Math.round(entry.Rating);
    const badge = document.createElement("a");
    badge.className = `relative inline-flex items-center justify-center text-caption px-2 py-1 gap-1 rounded-full bg-fill-secondary no-underline ${BADGE_MARKER}`;
    badge.style.cssText = ratingColorCSS(rating) + "; text-decoration: none;";
    badge.href = `https://leetcode.com/contest/${entry.ContestSlug}/`;
    badge.target = "_blank";
    badge.rel = "noopener";
    badge.title = `${entry.ContestID_en} - ${entry.ProblemIndex}`;
    badge.textContent = `Rating: ${rating}`;

    diffEl.insertAdjacentElement("afterend", badge);
  }

  // add ratings to /problemset

  function isProblemsetPage() {
    return /\/(problemset|problem-list)/.test(location.pathname);
  }

  function injectProblemsetRatings() {
    if (!dataReady || !isProblemsetPage()) return;

    if (problemsetObserver) {
      problemsetObserver.disconnect();
      problemsetObserver = null;
    }

    problemsetObserver = new MutationObserver(
      debounce(() => processCards(), 200)
    );
    problemsetObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    processCards();
  }

  function processCards() {
    if (!dataReady || !isProblemsetPage()) return;

    const cards = document.querySelectorAll(
      'a[href*="/problems/"][class*="group"]'
    );
    for (const card of cards) {
      if (card.querySelector(`.${CARD_MARKER}`)) continue;

      const href = card.getAttribute("href") || "";
      const slug = (href.match(/\/problems\/([^/?]+)/) || [])[1];
      const entry = slug ? ratingsBySlug[slug] : null;
      const rating = entry ? Math.round(entry.Rating) : null;

      const diffP = card.querySelector(
        'p[class*="text-sd-easy"], p[class*="text-sd-medium"], p[class*="text-sd-hard"]'
      );
      if (!diffP) continue;

      const el = document.createElement("p");
      el.className = `mx-0 text-[14px] lc-xl:mx-4 ${CARD_MARKER}`;

      if (rating !== null) {
        el.style.cssText =
          ratingColorCSS(rating) +
          "; font-weight: 500; width: 48px; text-align: right; flex-shrink: 0;";
        el.textContent = rating;
      } else {
        el.style.cssText =
          "opacity: 0.35; font-weight: 500; width: 48px; text-align: right; flex-shrink: 0;";
        el.textContent = "N/A";
      }

      diffP.insertAdjacentElement("beforebegin", el);
    }
  }

  let lastUrl = location.href;

  function onUrlChange() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;

    document.querySelectorAll(`.${BADGE_MARKER}`).forEach((el) => el.remove());
    document.querySelectorAll(`.${CARD_MARKER}`).forEach((el) => el.remove());

    if (problemsetObserver) {
      problemsetObserver.disconnect();
      problemsetObserver = null;
    }

    setTimeout(routePage, 500);
  }

  if (typeof window.onurlchange !== "undefined") {
    window.addEventListener("urlchange", onUrlChange);
  }

  const _pushState = history.pushState;
  history.pushState = function (...args) {
    _pushState.apply(this, args);
    onUrlChange();
  };
  const _replaceState = history.replaceState;
  history.replaceState = function (...args) {
    _replaceState.apply(this, args);
    onUrlChange();
  };
  window.addEventListener("popstate", onUrlChange);

  function routePage() {
    const path = location.pathname;
    if (/\/problems\/[^/]+/.test(path) && !/\/problemset/.test(path)) {
      injectProblemBadge();
    } else if (isProblemsetPage()) {
      injectProblemsetRatings();
    }
  }

  async function init() {
    await loadRatings();
    routePage();
  }

  init();
})();

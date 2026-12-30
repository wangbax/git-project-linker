(function () {
  if (window.__larkLinkerGitHubAssigneeFetchPatchInstalled) return;
  window.__larkLinkerGitHubAssigneeFetchPatchInstalled = true;

  const MESSAGE_TYPE = "LARK_LINKER_GITHUB_ASSIGNEE_ALIAS_MAP";
  const ALIAS_MAP_SCRIPT_ID = "lark-linker-github-assignee-alias-map";
  const SYNC_FILTER_INPUT_EVENT = "lark-linker:sync-filter-input";
  const PENDING_FILTER_VALUE_ATTR = "data-lark-pending-filter-value";
  const SYNCED_FILTER_VALUE_ATTR = "data-lark-synced-filter-value";
  const ITEM_PICKER_PATHS = new Set([
    "/_ghui/item-pickers/assignees",
    "/_ghui/item-pickers/reviewers",
    "/_ghui/item-pickers/authors",
  ]);
  const PAGE_DATA_USER_PICKER_SUFFIXES = [
    "/page_data/reviewers",
    "/page_data/assignees",
  ];
  const LEGACY_ASSIGNEE_MENU_PARTIAL = "issues/sidebar/assignees_menu_content";
  const LEGACY_LIST_ASSIGNEE_MENU_PARTIAL = "issues/filters/assigns_content";
  const LEGACY_AUTHOR_MENU_PARTIAL = "issues/filters/authors_content";
  const LEGACY_REVIEWER_MENU_PARTIAL = "pull_requests/sidebar/reviewers_menu_content";
  const LEGACY_REVIEWERS_PATH_SUFFIX = "/review-requests";
  const ASSIGNEE_QUERY_PARAMS = ["query", "q", "filter", "text"];
  let aliasEntries = [];

  function extractEmailPrefix(text) {
    const emailMatch = String(text || "").match(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i);
    if (!emailMatch) return "";

    return emailMatch[1].split("@")[0];
  }

  function normalizeAliasSearchText(text) {
    if (!text) return "";

    let value = String(text).trim().replace(/^@/, "").trim();
    const emailPrefix = extractEmailPrefix(value);
    if (emailPrefix) {
      value = emailPrefix;
    } else if (value.includes("@")) {
      value = value.split("@")[0];
    }

    return value.trim().toLowerCase();
  }

  function getAssigneeAliasCandidateTexts(login, userInfo, includeLogin = true) {
    return [
      ...(includeLogin ? [login] : []),
      userInfo?.name,
      ...(Array.isArray(userInfo?.pinyinCandidates) ? userInfo.pinyinCandidates : []),
      userInfo?.emailPrefix,
    ].map(normalizeAliasSearchText).filter(Boolean);
  }

  function setAliasEntries(entries) {
    aliasEntries = (Array.isArray(entries) ? entries : [])
      .filter(entry => Array.isArray(entry) && entry[0])
      .map(([login, userInfo]) => [String(login), {
        name: String(userInfo?.name || ""),
        emailPrefix: String(userInfo?.emailPrefix || ""),
        pinyinCandidates: Array.isArray(userInfo?.pinyinCandidates)
          ? userInfo.pinyinCandidates.map(candidate => String(candidate || "")).filter(Boolean)
          : [],
      }]);
  }

  function refreshAliasEntriesFromDom() {
    try {
      const script = document.getElementById(ALIAS_MAP_SCRIPT_ID);
      if (!script?.textContent) return;

      const entries = JSON.parse(script.textContent);
      setAliasEntries(entries);
    } catch (error) {
      // Keep the last known map if DOM parsing fails.
    }
  }

  function resolveAssigneeQuery(value) {
    const normalizedValue = normalizeAliasSearchText(value);
    if (!normalizedValue) return "";

    let partialAliasLogin = "";
    let partialAliasCount = 0;
    for (const [login, userInfo] of aliasEntries) {
      const candidates = getAssigneeAliasCandidateTexts(login, userInfo, true);

      if (candidates.includes(normalizedValue)) {
        return login;
      }

      const aliasCandidates = getAssigneeAliasCandidateTexts(login, userInfo, false);
      if (aliasCandidates.some(candidate => candidate.includes(normalizedValue))) {
        partialAliasLogin = login;
        partialAliasCount += 1;
      }
    }

    if (partialAliasCount === 1) {
      return partialAliasLogin;
    }

    return String(value || "").trim().replace(/^@/, "");
  }

  function recordLastRewrittenAssigneeLogin(query, resolvedLogin) {
    try {
      const script = document.getElementById(ALIAS_MAP_SCRIPT_ID);
      if (!script) return;

      script.setAttribute("data-last-rewritten-query", String(query || ""));
      script.setAttribute("data-last-rewritten-login", String(resolvedLogin || ""));
      script.setAttribute("data-last-rewritten-at", String(Date.now()));
    } catch (error) {
      // Best-effort metadata for content script coordination.
    }
  }

  function rewriteAssigneeQueryParam(url, paramName) {
    if (!url.searchParams.has(paramName)) return false;

    const query = url.searchParams.get(paramName) || "";
    const resolvedQuery = resolveAssigneeQuery(query);
    if (!resolvedQuery || normalizeAliasSearchText(resolvedQuery) === normalizeAliasSearchText(query)) {
      return false;
    }

    url.searchParams.set(paramName, resolvedQuery);
    recordLastRewrittenAssigneeLogin(query, resolvedQuery);
    return true;
  }

  function isLegacyAssigneeMenuUrl(url) {
    const partial = (url.searchParams.get("partial") || "").toLowerCase();
    return (
      url.pathname.endsWith("/show_partial") &&
      (
        partial === LEGACY_ASSIGNEE_MENU_PARTIAL ||
        partial === LEGACY_LIST_ASSIGNEE_MENU_PARTIAL ||
        partial === LEGACY_AUTHOR_MENU_PARTIAL ||
        partial === LEGACY_REVIEWER_MENU_PARTIAL
      )
    );
  }

  function isLegacyReviewerMenuUrl(url) {
    return url.pathname.endsWith(LEGACY_REVIEWERS_PATH_SUFFIX);
  }

  function isPageDataUserPickerUrl(url) {
    return PAGE_DATA_USER_PICKER_SUFFIXES.some(suffix => url.pathname.endsWith(suffix));
  }

  function rewriteAssigneePickerUrl(rawUrl) {
    refreshAliasEntriesFromDom();
    if (!rawUrl || aliasEntries.length === 0) return rawUrl;

    try {
      const url = new URL(String(rawUrl), window.location.origin);
      if (url.origin !== window.location.origin) {
        return rawUrl;
      }

      if (
        ITEM_PICKER_PATHS.has(url.pathname) ||
        isPageDataUserPickerUrl(url) ||
        isLegacyAssigneeMenuUrl(url) ||
        isLegacyReviewerMenuUrl(url)
      ) {
        let didRewrite = false;
        ASSIGNEE_QUERY_PARAMS.forEach(paramName => {
          didRewrite = rewriteAssigneeQueryParam(url, paramName) || didRewrite;
        });
        return didRewrite ? url.toString() : rawUrl;
      }
    } catch (error) {
      return rawUrl;
    }

    return rawUrl;
  }

  function patchFetch() {
    const originalFetch = window.fetch;
    if (typeof originalFetch !== "function") return;

    window.fetch = function patchedFetch(input, init) {
      try {
        if (typeof Request !== "undefined" && input instanceof Request) {
          const nextUrl = rewriteAssigneePickerUrl(input.url);
          if (nextUrl !== input.url) {
            return originalFetch.call(this, new Request(nextUrl, input), init);
          }
        } else {
          const rawUrl = typeof URL !== "undefined" && input instanceof URL ? input.toString() : input;
          const nextUrl = rewriteAssigneePickerUrl(rawUrl);
          if (nextUrl !== rawUrl) {
            return originalFetch.call(this, nextUrl, init);
          }
        }
      } catch (error) {
        // Never let the patch break GitHub's native request path.
      }

      return originalFetch.call(this, input, init);
    };
  }

  function patchXMLHttpRequest() {
    const xhrPrototype = window.XMLHttpRequest?.prototype;
    if (!xhrPrototype?.open) return;

    const originalOpen = xhrPrototype.open;
    xhrPrototype.open = function patchedOpen(method, url, ...rest) {
      return originalOpen.call(this, method, rewriteAssigneePickerUrl(url), ...rest);
    };
  }

  function syncReactFilterInputValue(input, nextValue) {
    if (!(input instanceof HTMLInputElement)) return false;

    const previousValue = input.value;
    const prototypeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )?.set;
    if (prototypeSetter) {
      prototypeSetter.call(input, nextValue);
    } else {
      input.value = nextValue;
    }

    if (input._valueTracker?.setValue) {
      input._valueTracker.setValue(previousValue);
    }

    try {
      input.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        cancelable: false,
        composed: true,
        data: nextValue,
        inputType: "insertText",
      }));
    } catch (error) {
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return true;
  }

  window.addEventListener(SYNC_FILTER_INPUT_EVENT, event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (!target.hasAttribute(PENDING_FILTER_VALUE_ATTR)) return;

    const nextValue = target.getAttribute(PENDING_FILTER_VALUE_ATTR) || "";
    if (syncReactFilterInputValue(target, nextValue)) {
      target.setAttribute(SYNCED_FILTER_VALUE_ATTR, "1");
    }
  }, true);

  window.addEventListener("message", event => {
    if (event.source !== window || event.data?.type !== MESSAGE_TYPE) return;

    setAliasEntries(event.data.entries);
  });

  refreshAliasEntriesFromDom();
  patchFetch();
  patchXMLHttpRequest();
})();

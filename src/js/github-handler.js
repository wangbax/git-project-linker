/**
 * GitHub 平台特定处理逻辑
 */

import {
  getLarkConfig,
  loadGitHubUserAliasCache,
  saveGitHubUserAliasCache
} from "./store";
import { pinyin as toPinyin } from "../../node_modules/pinyin-pro/dist/index.mjs";

export function createGitHubHandler(context) {
  const {
    nodeMap,
    tidTypeMap,
    getLarkProjectLink,
    fetchLarkProjectInfo,
    bindPopoverEvent,
    replaceLarkLinks,
    replaceProjectIdToLarkProjectLink,
    getLarkConfigSync,
    enterHandler,
    leaveHandler,
    removeGitLabTooltipAttributes,
    isGitHubPullRequestPage
  } = context;
  const githubUserAliasState = {
    sourceUrl: "",
    promise: null,
    refreshSourceUrl: "",
    refreshPromise: null,
    map: new Map(),
    generation: 0,
    cacheLoaded: false,
    refreshedAt: 0,
    retryAt: 0,
    failures: 0,
    retryTimer: null,
  };
  let githubUserHovercardObserver = null;
  let githubUserHovercardScanTimer = null;
  const pendingGitHubHovercards = new Set();
  const githubHovercardNameRemovals = new WeakMap();
  let githubAssigneePickerObserver = null;
  let githubAssigneePickerScanTimer = null;
  const githubAssigneeFilterInputs = new WeakSet();
  const githubAssigneeAliasPickerEvents = new WeakSet();
  const githubAssigneePendingActivation = new WeakMap();
  const githubAssigneeProgrammaticInputValues = new WeakMap();
  let githubAssigneeActivationSeq = 0;
  const githubLegacyUserPickerMenus = new WeakSet();
  const githubLegacyUserPickerItemCache = new WeakMap();
  const githubLegacyUserPickerFilterTimers = new WeakMap();
  const githubLegacyAssigneeFallbackState = new WeakMap();
  const githubLegacyAssigneeFallbackActivationState = new WeakMap();
  const githubLegacyAssigneeFallbackContainers = new WeakSet();
  const githubLegacyAssigneeFallbackSaveBound = new WeakSet();
  const githubLegacyAssigneeFallbackFormSelections = new WeakMap();
  const githubAssigneeAliasSelectionState = new WeakMap();
  const githubAssigneePickerSessionSelections = new WeakMap();
  const githubAssigneeActorCache = new Map();
  const githubAssigneeAssignableContextCache = new Map();
  let githubFetchNonce = "";
  let githubContentScanTimer = null;
  const githubDebugCounters = new Map();
  const githubDebugEntries = [];
  let githubDebugFlushTimer = null;
  const MAX_GITHUB_TEXT_SCAN_LENGTH = 20000;
  const GITHUB_USER_ALIAS_REQUEST_TIMEOUT = 10000;
  const GITHUB_USER_ALIAS_REFRESH_INTERVAL = 5 * 60 * 1000;
  const GITHUB_USER_ALIAS_RETRY_DELAYS = [1000, 5000, 30000];
  const GITHUB_ASSIGNEE_NATIVE_ITEM_WAIT_TIMEOUT = 10000;
  const GITHUB_USER_HOVERCARD_SELECTOR = ".Popover-message, .js-hovercard-content";
  const GITHUB_ASSIGNEE_FILTER_INPUT_SELECTOR = 'input[aria-label="Filter assignees"], input[placeholder="Filter assignees"]';
  const GITHUB_AUTHOR_FILTER_INPUT_SELECTOR = [
    'input[aria-label="Filter authors"]',
    'input[placeholder="Filter authors"]',
    'input[aria-label="Filter author"]',
    'input[placeholder="Filter author"]',
  ].join(', ');
  const GITHUB_REVIEWER_FILTER_INPUT_SELECTOR = [
    'input[aria-label="Filter reviewers"]',
    'input[placeholder="Filter reviewers"]',
    'input[aria-label="Filter reviewer"]',
    'input[placeholder="Filter reviewer"]',
    '[data-testid="filtered-action-list"] input[placeholder="Type or choose a user"]',
  ].join(', ');
  const GITHUB_USER_FILTER_INPUT_SELECTOR = [
    GITHUB_ASSIGNEE_FILTER_INPUT_SELECTOR,
    GITHUB_AUTHOR_FILTER_INPUT_SELECTOR,
    GITHUB_REVIEWER_FILTER_INPUT_SELECTOR,
  ].join(', ');
  const GITHUB_ASSIGNEE_TRIGGER_SELECTOR = [
    'button[aria-label*="assignee" i]',
    'summary[aria-label*="assignee" i]',
    'button[aria-label*="author" i]',
    'summary[aria-label*="author" i]',
    'button[aria-label*="reviewer" i]',
    'summary[aria-label*="reviewer" i]',
    '[data-testid="sidebar-assignees-section"] button',
    '[data-testid="sidebar-reviewers-section"] button',
    'details#assignees-select-menu > summary',
    'details#author-select-menu > summary',
    'details#reviewers-select-menu > summary',
  ].join(', ');
  const GITHUB_LEGACY_ASSIGNEE_FILTER_INPUT_SELECTOR = [
    'details-menu input#assignee-filter-field',
    'details-menu input#author-filter-field',
    'details-menu input#review-filter-field',
    'details-menu input.js-filterable-field',
    'details-menu input[type="text"][aria-label="Find a user"]',
    'details-menu input[type="text"][aria-label="Filter users"]',
    'details-menu input[type="text"][aria-label="Type or choose a user"]'
  ].join(', ');
  const GITHUB_ASSIGNEE_ALIAS_MAP_MESSAGE_TYPE = "LARK_LINKER_GITHUB_ASSIGNEE_ALIAS_MAP";
  const GITHUB_ASSIGNEE_ALIAS_MAP_SCRIPT_ID = "lark-linker-github-assignee-alias-map";
  const GITHUB_ASSIGNEE_SYNC_FILTER_INPUT_EVENT = "lark-linker:sync-filter-input";
  const GITHUB_ASSIGNEE_PENDING_FILTER_VALUE_ATTR = "data-lark-pending-filter-value";
  const GITHUB_ASSIGNEE_SYNCED_FILTER_VALUE_ATTR = "data-lark-synced-filter-value";
  const GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE = "data-lark-legacy-user-picker-alias-match";
  const GITHUB_LEGACY_ALIAS_HIDDEN_ATTRIBUTE = "data-lark-legacy-user-picker-alias-hidden";
  const GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE = "data-lark-legacy-assignee-fallback";
  const GITHUB_LEGACY_ASSIGNEE_FALLBACK_BOUND_ATTRIBUTE = "data-lark-legacy-assignee-fallback-bound";
  const GITHUB_LEGACY_ASSIGNEE_FALLBACK_DIRTY_ATTRIBUTE = "data-lark-legacy-assignee-fallback-dirty";
  const GITHUB_LEGACY_ASSIGNEE_FALLBACK_SAVE_INPUT_ATTRIBUTE = "data-lark-legacy-assignee-save-input";
  const GITHUB_LEGACY_ASSIGNEE_FALLBACK_SUBMITTING_ATTRIBUTE = "data-lark-legacy-assignee-submitting";
  const ignoredGitHubDynamicSelector = [
    '#partial-pull-merging',
    '.branch-action',
    '.merge-pr',
    '.merge-status-list',
    '.js-merge-box',
    '.js-checks-dropdown',
    '.js-checks-status-button',
    '[data-channel*="check"]',
    '[data-channel*="merge"]',
    'turbo-frame[src*="check"]',
    'turbo-frame[id*="check"]',
    '[id*="checks"]',
    '[class*="Checks"]',
    '[class*="checks"]'
  ].join(', ');

  /**
   * 初始化 GitHub 处理器
   */
  function init() {
    // 隐藏 GitHub 的默认 tooltip
    hideGitHubTooltips();

    // 初始化页面监听
    initPageListener();

    // 监听 GitHub 特定的导航事件
    setupNavigationListeners();

    // GitHub 用户别名只在 hovercard 或 assignees picker 出现时懒加载，避免拖慢 PR 首屏和 Checks 渲染。
    ensureGitHubHovercardObserver();
    ensureGitHubAssigneePickerObserver();
    ensureGitHubAssigneeFetchAliasMap();
  }

  function isLarkEnabled() {
    return getLarkConfigSync()?.lark?.enabled === true;
  }

  function isGitHubDebugEnabled() {
    try {
      return window.localStorage?.getItem("LARK_LINKER_DEBUG") === "1" ||
        new URLSearchParams(window.location.search).has("lark_linker_debug");
    } catch (error) {
      return false;
    }
  }

  function scheduleGitHubDebugFlush() {
    if (githubDebugFlushTimer || typeof chrome === "undefined" || !chrome.storage?.local) return;

    githubDebugFlushTimer = setTimeout(() => {
      githubDebugFlushTimer = null;
      try {
        const result = chrome.storage.local.set({
          LARK_LINKER_DEBUG_LOGS: githubDebugEntries,
        });
        if (result?.catch) {
          result.catch(() => {});
        }
      } catch (error) {
        // Debug logging must never affect the page.
      }
    }, 500);
  }

  function debugGitHubLog(label, data = {}) {
    if (!isGitHubDebugEnabled()) return;

    const count = (githubDebugCounters.get(label) || 0) + 1;
    githubDebugCounters.set(label, count);
    console.debug("[Lark Linker][GitHub]", label, {
      count,
      url: window.location.href,
      ...data,
    });

    githubDebugEntries.push({
      at: new Date().toISOString(),
      label,
      count,
      url: window.location.href,
      ...data,
    });
    if (githubDebugEntries.length > 100) {
      githubDebugEntries.shift();
    }
    scheduleGitHubDebugFlush();
  }

  function measureGitHubDebug(label, callback) {
    if (!isGitHubDebugEnabled()) {
      return callback();
    }

    const startedAt = performance.now();
    const result = callback();
    debugGitHubLog(label, {
      durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
    });
    return result;
  }

  function scanGitHubContent() {
    if (!isLarkEnabled()) return;

    measureGitHubDebug("scanGitHubContent", () => {
      replaceGitHubCommits();
      replaceGitHubPullRequests({
        observeTitle: !isGitHubPullRequestPage,
      });
    });
  }

  function scheduleGitHubContentScan(delay = 100) {
    debugGitHubLog("scheduleGitHubContentScan", { delay });

    if (githubContentScanTimer) {
      clearTimeout(githubContentScanTimer);
    }

    githubContentScanTimer = setTimeout(() => {
      githubContentScanTimer = null;
      scanGitHubContent();
    }, delay);
  }

  /**
   * 隐藏 GitHub 的默认 tooltip
   */
  function hideGitHubTooltips() {
    const style = document.createElement("style");
    style.id = "hide-github-tooltips";
    style.innerHTML = `
      /* 隐藏 GitHub 的 tooltip */
      .lark-project-link[aria-label],
      .lark-project-link tool-tip {
        pointer-events: none;
      }
      .github-user-real-name {
        color: var(--fgColor-muted, #656d76);
        font-weight: 400;
        margin-left: 4px;
      }
      .github-assignee-alias {
        color: var(--fgColor-muted, #656d76);
        font-weight: 400;
      }
      .github-assignee-alias[data-lark-reviewer-standalone-alias="true"] {
        margin-left: 4px;
      }
      .github-assignee-alias-result {
        cursor: pointer;
      }
      .github-assignee-alias-result[aria-selected="true"],
      .github-assignee-alias-result:hover {
        background: var(--control-transparent-bgColor-hover, #f6f8fa);
      }
      .github-assignee-alias-result[aria-busy="true"] {
        opacity: 0.65;
      }
      .github-assignee-alias-result[data-lark-assignee-error="true"] {
        color: var(--fgColor-danger, #cf222e);
      }
      .github-assignee-prefetched-native-result {
        display: none !important;
      }
      .js-issue-title .github-lark-id,
      .js-issue-title .lark-project-link,
      .markdown-title .github-lark-id,
      .markdown-title .lark-project-link,
      a.Link--primary .github-lark-id,
      a.Link--primary .lark-project-link,
      bdi[data-testid="issue-title"] .github-lark-id,
      bdi[data-testid="issue-title"] .lark-project-link,
      div[class*="Title-module__container"] .github-lark-id,
      div[class*="Title-module__container"] .lark-project-link {
        color: inherit;
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * 初始化 GitHub 页面监听
   */
  async function initPageListener() {
    const config = await getLarkConfig();
    if (!config) return;
  }

  /**
   * 设置 GitHub 导航监听
   */
  function setupNavigationListeners() {
    // GitHub 使用 turbo 进行页面导航
    document.addEventListener('turbo:load', () => {
      scheduleGitHubContentScan(500);
      ensureGitHubUserAliasMap();
    });

    // 也监听 pjax（旧版 GitHub）
    document.addEventListener('pjax:end', () => {
      scheduleGitHubContentScan(500);
      ensureGitHubUserAliasMap();
    });
  }

  /**
   * 替换 GitHub commits 列表中的项目 ID
   */
  function replaceGitHubCommits() {
    if (!isLarkEnabled()) return false;

    return measureGitHubDebug("replaceGitHubCommits", () => {
    // GitHub commits 页面 - commit 标题链接（支持 PR commits tab 的新版 commit row）
    const commitTitleLinks = document.querySelectorAll([
      'a[href*="/commit/"]',
      'a[href*="/commits/"]',
      'a[href*="/pull/"][href*="/changes/"]',
      'a.commit-row-message',
      '[data-testid="commit-row-item"] a.Link--primary',
      '[data-testid="commit-row-item"] a[class*="Commit"]',
      '[class*="CommitRow-module__ListItem"] a.Link--primary',
      '[class*="CommitRow-module__ListItem"] a[class*="Commit"]'
    ].join(', '));

    commitTitleLinks.forEach(link => {
      if (nodeMap.has(link)) return;
      if (isIgnoredGitHubDynamicNode(link)) return;

      // 跳过导航用的覆盖层链接（position-absolute 且没有实际文本内容）
      if (link.classList.contains('position-absolute') &&
          (link.textContent.trim() === '' || link.getAttribute('aria-label')?.includes('Link to'))) {
        return;
      }

      const text = link.textContent || "";
      const hasMatch = replaceTaskIdsInTextNodes(link, text, { allowAnchors: true });
      if (hasMatch) {
        nodeMap.add(link);
      }
    });

    // GitHub commits 页面 - commit 组
    const commitGroups = document.querySelectorAll([
      '.commit-group',
      '.commits-list-item',
      '.commit',
      '.commit-content',
      '[data-commit-link]',
      '[data-testid="commit-row-item"]',
      '[class*="CommitRow-module__ListItem"]'
    ].join(', '));

    commitGroups.forEach(group => {
      if (nodeMap.has(group)) return;
      if (isIgnoredGitHubDynamicNode(group)) return;

      // 在整个 commit 容器中查找链接
      let hasReplaced = replaceLarkLinks(group);

      // 如果没有找到链接，尝试旧方法处理纯文本（向后兼容）
      if (!hasReplaced) {
        const commitMessage = group.querySelector([
          '.commit-row-message',
          '.commit-row-description',
          '.commit-title',
          '.commit-message',
          '[class*="CommitMessage"]',
          '[class*="CommitRow-module__Message"]',
          '[class*="CommitRow-module__Title"]'
        ].join(', '));
        if (commitMessage) {
          hasReplaced = replaceTaskIdsInTextNodes(
            commitMessage,
            commitMessage.textContent || group.textContent || "",
            { allowAnchors: commitMessage.tagName === 'A' }
          );
        }
      }

      if (hasReplaced) {
        nodeMap.add(group);
      }
    });

    // GitHub commit 详情页 - commit message 容器（新版 UI，使用 CSS Modules）
    const commitMessageContainers = document.querySelectorAll('[class*="commitMessageContainer"], [class*="CommitHeader"], .commit-desc');

    commitMessageContainers.forEach(container => {
      if (nodeMap.has(container)) return;
      if (isIgnoredGitHubDynamicNode(container)) return;

      const LarkConfig = getLarkConfigSync();
      if (!LarkConfig) return;

      const prefixes = LarkConfig?.prefixes || "m,f";
      const prefixList = prefixes.split(",").map(p => p.trim().toLowerCase()).filter(p => p);

      // 查找所有可能包含 commit message 的元素
      const messageElements = container.querySelectorAll('div, span, p');

      messageElements.forEach(element => {
        if (nodeMap.has(element)) return;
        if (isIgnoredGitHubDynamicNode(element)) return;

        // 跳过已经处理过的元素和链接
        if (element.tagName === 'A' ||
            element.closest('.github-lark-id, .lark-project-link') ||
            element.closest('a.lark-project-link') ||
            element.querySelector('.lark-project-link')) {
          return;
        }

        const text = element.textContent;
        if (!text) return;

        // 检查是否包含项目 ID
        const reg = new RegExp(`#(${prefixList.join("|")})-\\d{7,}`, "i");
        if (!reg.test(text)) return;

        // 只处理直接包含文本的叶子节点（没有其他元素子节点）
        const hasElementChildren = Array.from(element.children).some(
          child => child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR'
        );

        if (hasElementChildren) return;

        const result = replaceProjectIdToLarkProjectLink(element);
        if (result[0]) {
          element.innerHTML = result[1];
          // 为所有创建的链接绑定事件
          const links = element.querySelectorAll(".lark-project-link");
          links.forEach(link => {
            bindPopoverEvent(link);
          });
          nodeMap.add(element);
        }
      });

      nodeMap.add(container);
    });
    });
  }

  /**
   * 替换 GitHub Pull Request / Issue 标题、描述和评论中的项目 ID
   */
  function replaceGitHubPullRequests(options = {}) {
    if (!isLarkEnabled()) return false;

    const {
      includeTitles = true,
      includeComments = true,
      observeTitle = true,
    } = options;

    return measureGitHubDebug("replaceGitHubPullRequests", () => {
    // PR/Issue 标题（支持多种选择器）
    const prTitleSelectors = [
      '.js-issue-title',                          // Conversation 标签页
      '.markdown-title',                          // Commits/Files changed 标签页 & Issue 详情页
      'bdi.js-issue-title',                       // 某些版本的 GitHub
      'div[class*="Title-module__container"]',    // Issue 列表标题
      'bdi[data-testid="issue-title"]',          // Issue 详情页标题
      'a.Link--primary[href*="/pull/"]',         // PR 列表页标题链接
      'a.Link--primary[href*="/issues/"]'        // Issue 列表页标题链接
    ];
    if (includeTitles) {
      prTitleSelectors.forEach(selector => {
        const prTitles = document.querySelectorAll(selector);

        prTitles.forEach(prTitle => {
          if (isIgnoredGitHubDynamicNode(prTitle)) {
            return;
          }

          // GitHub 新版 commit history 也复用了 Title-module 容器，避免误按 PR/Issue 标题处理
          if (isCommitRowElement(prTitle)) {
            return;
          }

          // 检查是否是 PR/Issue 列表中的导航链接
          if (prTitle.tagName === 'A') {
            const isNavigationLink =
              prTitle.classList.contains('js-navigation-open') ||
              prTitle.classList.contains('Link--primary') ||
              prTitle.id?.startsWith('issue_') ||
              prTitle.closest('.js-issue-row') !== null ||
              prTitle.closest('[data-hovercard-type="pull_request"]') !== null ||
              prTitle.closest('[data-hovercard-type="issue"]') !== null ||
              (prTitle.href && (prTitle.href.includes('/pull/') || prTitle.href.includes('/issues/')));

            // 如果是导航链接，检查是否需要重新处理
            if (isNavigationLink) {
              const needsReprocessing =
                prTitle.href.includes('project.feishu.cn') || // href 被错误修改为飞书链接
                prTitle.classList.contains('lark-project-link'); // 被错误地添加了类

              if (needsReprocessing && nodeMap.has(prTitle)) {
                nodeMap.delete(prTitle);
                // 清理错误的类和属性
                if (prTitle.classList.contains('lark-project-link')) {
                  prTitle.classList.remove('lark-project-link');
                }
                // 清理可能存在的 data 属性
                prTitle.removeAttribute('data-tid');
                prTitle.removeAttribute('data-lark-type');
                prTitle.removeAttribute('data-lark-url');
              }
            }
          }

          if (nodeMap.has(prTitle)) {
            return;
          }

          // 检查是否是 PR/Issue 列表中的导航链接
          if (prTitle.tagName === 'A') {
            const isNavigationLink =
              prTitle.classList.contains('js-navigation-open') ||
              prTitle.classList.contains('Link--primary') ||
              prTitle.id?.startsWith('issue_') ||
              prTitle.closest('.js-issue-row') !== null ||
              prTitle.closest('[data-hovercard-type="pull_request"]') !== null ||
              prTitle.closest('[data-hovercard-type="issue"]') !== null ||
              (prTitle.href && (prTitle.href.includes('/pull/') || prTitle.href.includes('/issues/')));

            if (isNavigationLink) {
              // 特殊处理：保留原始 PR 链接，在后面追加独立的飞书链接
              handleNavigationLink(prTitle, { observeHref: observeTitle });
              return;
            }
          }

          // 非导航链接的正常处理（包括 div、bdi 等非链接元素）
          handleNormalElement(prTitle, { observeReact: observeTitle });
        });
      });
    }

    // PR/Issue 评论和描述
    if (!includeComments) {
      return;
    }

    const comments = document.querySelectorAll('.comment-body, .markdown-body');
    comments.forEach(comment => {
      if (nodeMap.has(comment)) return;
      if (isIgnoredGitHubDynamicNode(comment)) return;

      const processedAncestor = comment.parentElement?.closest('.comment-body, .markdown-body');
      if (processedAncestor && nodeMap.has(processedAncestor)) return;

      // 跳过编辑态的 markdown（在 textarea 或 contenteditable 容器中）
      const isEditing =
        comment.closest('textarea') !== null ||
        comment.closest('[contenteditable="true"]') !== null ||
        comment.closest('.js-write-bucket') !== null ||
        comment.closest('.is-comment-editing') !== null;

      if (isEditing) {
        return;
      }

      const commentText = comment.textContent || "";

      // 首先尝试处理已有的链接
      const hasReplacedLinks = replaceLarkLinks(comment);

      // 再处理纯文本中的项目 ID（针对 .markdown-body）
      const hasReplacedText = shouldScanGitHubTextContainer(comment, commentText)
        ? handleMarkdownBody(comment, commentText)
        : false;

      if (hasReplacedLinks || hasReplacedText) {
        nodeMap.add(comment);
      }
    });
    });
  }

  function isCommitRowElement(element) {
    return Boolean(
      element.closest(
        '[data-testid="commit-row-item"], [data-commit-link], [class*="CommitRow-module__ListItem"], .commits-list-item, .commit-group'
      )
    );
  }

  function isIgnoredGitHubDynamicNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }

    return node.matches(ignoredGitHubDynamicSelector) || Boolean(node.closest(ignoredGitHubDynamicSelector));
  }

  function getGitHubPrefixConfig() {
    const LarkConfig = getLarkConfigSync();
    if (!LarkConfig || !isLarkEnabled()) {
      return { LarkConfig: null, prefixList: [] };
    }

    let prefixList = LarkConfig.prefixes;
    if (typeof prefixList === 'string') {
      prefixList = prefixList.split(',').map(p => p.trim()).filter(p => p);
    }

    return {
      LarkConfig,
      prefixList: (prefixList || []).map(prefix => prefix.toLowerCase())
    };
  }

  function inferTidType(tid, contextText = '') {
    let type = tidTypeMap.get(tid);
    if (type) {
      return type;
    }

    const prefix = tid.split('-')[0].toLowerCase();
    const lowerContext = contextText.toLowerCase();

    type = 'story';
    if (prefix === 'f') {
      type = 'issue';
    } else if (prefix !== 'm') {
      if (/^(fix|bugfix|hotfix|bug)[\s:]/i.test(lowerContext)) {
        type = 'issue';
      } else if (/^(feat|feature|chore|refactor|perf|style|test|docs|build|ci)[\s:]/i.test(lowerContext)) {
        type = 'story';
      }
    }

    tidTypeMap.set(tid, type);
    return type;
  }

  function bindGitHubLarkSpan(span) {
    span.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      const tid = span.dataset.tid;
      const projectId = tid.split('-')[1];
      const larkType = tidTypeMap.get(tid) || span.dataset.larkType;
      const url = getLarkProjectLink(projectId, larkType);
      window.open(url, '_blank');
    });

    span.addEventListener('mouseenter', enterHandler);
    span.addEventListener('mouseleave', leaveHandler);
  }

  function createGitHubLarkSpan(tid, type, url) {
    const span = document.createElement('span');
    span.className = 'github-lark-id';
    span.dataset.tid = tid;
    span.dataset.larkType = type;
    span.dataset.larkUrl = url;
    span.style.cursor = 'pointer';
    span.style.fontWeight = '500';
    span.style.textDecoration = 'none';
    span.textContent = `#${tid}`;
    bindGitHubLarkSpan(span);
    return span;
  }

  function replaceTaskIdsInTextNodes(root, contextText, options = {}) {
    const { allowAnchors = false } = options;
    const { LarkConfig, prefixList } = getGitHubPrefixConfig();
    if (!LarkConfig || prefixList.length === 0) {
      return false;
    }

    const reg = new RegExp(`#\\s*(${prefixList.join("|")})-\\d{7,}`, "gi");
    if (!reg.test(contextText || "")) {
      reg.lastIndex = 0;
      return false;
    }
    reg.lastIndex = 0;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.parentElement) {
            return NodeFilter.FILTER_REJECT;
          }

          if (!node.textContent || !reg.test(node.textContent)) {
            reg.lastIndex = 0;
            return NodeFilter.FILTER_REJECT;
          }

          reg.lastIndex = 0;

          const skippedSelector = allowAnchors
            ? 'button, input, select, textarea, [role="button"], .github-lark-id, .lark-project-link, [contenteditable="true"], script, style'
            : 'a, button, input, select, textarea, [role="button"], .github-lark-id, .lark-project-link, [contenteditable="true"], script, style';

          if (node.parentElement.closest(skippedSelector)) {
            return NodeFilter.FILTER_REJECT;
          }

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const textNodes = [];
    while (walker.nextNode()) {
      textNodes.push(walker.currentNode);
    }

    let hasReplaced = false;

    textNodes.forEach(textNode => {
      const text = textNode.textContent || '';
      const matches = Array.from(text.matchAll(reg));
      reg.lastIndex = 0;

      if (matches.length === 0 || !textNode.parentNode) {
        return;
      }

      const fragment = document.createDocumentFragment();
      let lastIndex = 0;

      matches.forEach(match => {
        const startIndex = match.index ?? 0;
        if (startIndex > lastIndex) {
          fragment.appendChild(document.createTextNode(text.slice(lastIndex, startIndex)));
        }

        const tid = match[0].replace(/^#\s*/, '');
        const projectId = tid.split('-')[1];
        const type = inferTidType(tid, contextText);
        const url = getLarkProjectLink(projectId, type);

        fragment.appendChild(createGitHubLarkSpan(tid, type, url));

        fetchLarkProjectInfo({
          tid,
          app: LarkConfig.app,
        });

        lastIndex = startIndex + match[0].length;
        hasReplaced = true;
      });

      if (lastIndex < text.length) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
      }

      textNode.parentNode.replaceChild(fragment, textNode);
    });

    return hasReplaced;
  }

  /**
   * 处理导航链接
   */
  function handleNavigationLink(prTitle, options = {}) {
    const { observeHref = true } = options;
    const originalText = prTitle.textContent;
    const LarkConfig = getLarkConfigSync();
    if (!LarkConfig) return;

    // 确保 prefixList 是数组
    let prefixList = LarkConfig.prefixes;
    if (typeof prefixList === 'string') {
      prefixList = prefixList.split(',').map(p => p.trim()).filter(p => p);
    }

    if (!prefixList || prefixList.length === 0) return;

    const reg = new RegExp(`#\\s*(${prefixList.join("|")})-\\d{7,}`, "gi");
    const matches = originalText.match(reg);

    if (matches && matches.length > 0) {
      // 保存原始的 href（从 DOM 恢复或使用当前值）
      let originalGithubHref = prTitle.href;

      // 如果 href 已被修改为飞书链接，从覆盖层链接恢复
      if (originalGithubHref.includes('project.feishu.cn')) {
        const issueRow = prTitle.closest('.js-issue-row');
        if (issueRow) {
          const overlayLink = issueRow.querySelector('a.position-absolute[href*="/pull/"], a.position-absolute[href*="/issues/"]');
          if (overlayLink) {
            originalGithubHref = overlayLink.href;
          }
        }
      }

      // 清理导航链接上可能存在的错误属性
      prTitle.removeAttribute('data-tid');
      prTitle.removeAttribute('data-lark-type');
      prTitle.removeAttribute('data-lark-url');
      prTitle.removeAttribute('target');  // 移除 target="_blank"

      // 使用 innerHTML 在文本中插入飞书链接，保持原始链接的所有属性和行为
      let newHTML = originalText;

      // 为每个匹配的项目 ID 创建替换
      matches.forEach(match => {
        const tid = match.replace(/^#\s*/, '');
        const projectId = tid.split("-")[1];
        const cachedType = tidTypeMap.get(tid);
        let larkType = cachedType || 'story';
        let larkUrl = getLarkProjectLink(projectId, larkType);

        // 创建内嵌飞书链接（使用 span 模拟链接，避免 a 嵌套问题）
        const larkSpan = `<span class="github-lark-id" data-tid="${tid}" data-lark-type="${larkType}" data-lark-url="${larkUrl}" style="cursor: pointer; font-weight: 500; text-decoration: none;">#${tid}</span>`;

        // 替换文本中的项目 ID
        newHTML = newHTML.replace(match, larkSpan);

        // 触发后台验证
        fetchLarkProjectInfo({
          app: LarkConfig.app,
          tid: tid
        });
      });

      // 更新 innerHTML
      prTitle.innerHTML = newHTML;

      // 强制恢复原始的 href（防止被其他代码修改）
      prTitle.href = originalGithubHref;
      prTitle.removeAttribute('target');  // 确保不是新窗口打开

      // 为所有 span.github-lark-id 绑定点击事件
      const larkSpans = prTitle.querySelectorAll('.github-lark-id');
      larkSpans.forEach(span => {
        // 点击事件：阻止冒泡，打开飞书链接
        span.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const tid = span.dataset.tid;
          const larkType = tidTypeMap.get(tid) || span.dataset.larkType;
          const larkUrl = span.dataset.larkUrl;
          window.open(larkUrl, '_blank');
        });

        // hover 事件：显示 tooltip（使用已有的 enterHandler 和 leaveHandler）
        span.addEventListener('mouseenter', enterHandler);
        span.addEventListener('mouseleave', leaveHandler);
      });

      if (observeHref) {
        // 使用 MutationObserver 监控 href 变化，防止被其他代码修改
        const observer = new MutationObserver((mutations) => {
          mutations.forEach((mutation) => {
            if (mutation.type === 'attributes' && mutation.attributeName === 'href') {
              const currentHref = prTitle.href;
              if (currentHref.includes('project.feishu.cn')) {
                prTitle.href = originalGithubHref;
                prTitle.removeAttribute('target');
              }
            }
          });
        });

        observer.observe(prTitle, {
          attributes: true,
          attributeFilter: ['href', 'target']
        });
      }

      nodeMap.add(prTitle);
    } else {
      nodeMap.add(prTitle);
    }
  }

  /**
   * 处理普通元素（非导航链接）
   */
  function handleNormalElement(prTitle, options = {}) {
    const { observeReact = true } = options;
    let hasReplaced = false;

    // 对于非 <a> 标签，使用内联 span 方式替换项目 ID
    if (prTitle.tagName !== 'A') {
      const originalText = prTitle.textContent || '';
      hasReplaced = replaceTaskIdsInTextNodes(prTitle, originalText);

      if (hasReplaced && observeReact) {
        // 使用 MutationObserver 监控 React 元素的重新渲染
        setupReactObserver(prTitle, () => replaceTaskIdsInTextNodes(prTitle, prTitle.textContent || originalText));
      }
    } else {
      // 对于 <a> 标签，使用原有逻辑
      hasReplaced = replaceLarkLinks(prTitle);

      if (!hasReplaced) {
        const result = replaceProjectIdToLarkProjectLink(prTitle);
        if (result[0]) {
          prTitle.innerHTML = result[1];
          // 为所有创建的链接绑定事件（可能有多个项目 ID）
          const links = prTitle.querySelectorAll(".lark-project-link");
          links.forEach(link => {
            bindPopoverEvent(link);
          });
          hasReplaced = true;
        }
      }
    }

    if (hasReplaced) {
      nodeMap.add(prTitle);
    }
  }

  /**
   * 设置 React 元素观察器
   */
  function setupReactObserver(prTitle, reapplyHandler) {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList' || mutation.type === 'characterData') {
          // 检查是否还有我们的 span 元素
          const currentSpans = prTitle.querySelectorAll('.github-lark-id');
          if (currentSpans.length === 0 && prTitle.textContent.includes('#')) {
            // 元素被 React 重置了，重新应用修改

            // 临时断开观察，避免无限循环
            observer.disconnect();

            reapplyHandler();

            // 重新连接观察
            observer.observe(prTitle, {
              childList: true,
              characterData: true,
              subtree: true
            });
          }
        }
      }
    });

    // 开始观察
    observer.observe(prTitle, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }

  /**
   * 处理 markdown body 中的项目 ID
   */
  function handleMarkdownBody(comment, commentText) {
    return replaceTaskIdsInTextNodes(comment, commentText || "");
  }

  function shouldScanGitHubTextContainer(element, text) {
    if (!element) return false;

    if (element.closest('.blob-wrapper, .blob-code, .file, .js-file, .js-diff-progressive-container')) {
      return false;
    }

    return (text || "").length <= MAX_GITHUB_TEXT_SCAN_LENGTH;
  }

  function normalizeGitHubDirectoryUrl(rawUrl) {
    if (!rawUrl) return "";

    try {
      const url = new URL(rawUrl.trim());
      if (url.hostname !== "github.com") return "";

      const pathSegments = url.pathname.split("/").filter(Boolean);
      if (pathSegments.length < 2) return "";

      return `${url.origin}/${pathSegments[0]}/${pathSegments[1]}`;
    } catch (error) {
      return "";
    }
  }

  function getGitHubOrganizationFromDirectoryUrl(directoryUrl) {
    try {
      const url = new URL(directoryUrl);
      const pathSegments = url.pathname.split("/").filter(Boolean);
      return pathSegments[0] || "";
    } catch (error) {
      return "";
    }
  }

  function normalizeTableHeader(text) {
    return text.replace(/\s+/g, "").trim().toLowerCase();
  }

  function extractGitHubLoginFromLink(link) {
    if (!link) return "";

    const href = link.getAttribute("href") || "";
    const rawText = (link.textContent || "").trim();
    const textLogin = rawText.replace(/^@/, "").trim();

    try {
      const url = new URL(href, window.location.origin);
      if (url.hostname !== "github.com") {
        return textLogin;
      }

      const pathSegments = url.pathname.split("/").filter(Boolean);
      if (pathSegments.length === 1) {
        return pathSegments[0];
      }
    } catch (error) {
      return textLogin;
    }

    return textLogin;
  }

  function extractEmailPrefix(text) {
    const emailMatch = text.match(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i);
    if (!emailMatch) return "";

    return emailMatch[1].split("@")[0];
  }

  function buildGitHubUserDisplayName(userInfo) {
    if (!userInfo) return "";

    return (userInfo.name || userInfo.emailPrefix || "").trim();
  }

  function normalizeGitHubAliasSearchText(text) {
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

  function getGitHubNamePinyinCandidates(text) {
    const value = String(text || "").trim();
    if (!value || !/[\u3400-\u9fff]/.test(value)) return [];

    try {
      const syllables = toPinyin(value, {
        mode: "surname",
        nonZh: "removed",
        surname: "head",
        toneType: "none",
        type: "array",
      }).map(normalizeGitHubAliasSearchText).filter(Boolean);
      if (syllables.length === 0) return [];

      const full = syllables.join("");
      const initials = syllables.map(syllable => syllable[0]).join("");
      return Array.from(new Set([full, initials].filter(Boolean)));
    } catch (error) {
      return [];
    }
  }

  function getGitHubAssigneeAliasCandidateTexts(login, userInfo, includeLogin = true) {
    return [
      ...(includeLogin ? [login] : []),
      userInfo?.name,
      ...getGitHubNamePinyinCandidates(userInfo?.name),
      userInfo?.emailPrefix,
    ].map(normalizeGitHubAliasSearchText).filter(Boolean);
  }

  function getGitHubUserInfoByLogin(login) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!normalizedLogin) return null;

    const directUserInfo = githubUserAliasState.map.get(login);
    if (directUserInfo) return directUserInfo;

    for (const [entryLogin, userInfo] of githubUserAliasState.map.entries()) {
      if (normalizeGitHubAliasSearchText(entryLogin) === normalizedLogin) {
        return userInfo;
      }
    }

    return null;
  }

  function resolveGitHubAssigneeLogin(value) {
    const normalizedValue = normalizeGitHubAliasSearchText(value);
    if (!normalizedValue) return "";

    let partialAliasLogin = "";
    let partialAliasCount = 0;
    for (const [login, userInfo] of githubUserAliasState.map.entries()) {
      const candidates = getGitHubAssigneeAliasCandidateTexts(login, userInfo, true);

      if (candidates.includes(normalizedValue)) {
        return login;
      }

      const aliasCandidates = getGitHubAssigneeAliasCandidateTexts(login, userInfo, false);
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

  function serializeGitHubUserAliasMap(aliasMap = githubUserAliasState.map) {
    return Array.from(aliasMap.entries()).map(([login, userInfo]) => [
      login,
      {
        name: userInfo?.name || "",
        emailPrefix: userInfo?.emailPrefix || "",
        pinyinCandidates: getGitHubNamePinyinCandidates(userInfo?.name),
      },
    ]);
  }

  function updateGitHubAssigneeAliasMapScript(entries) {
    try {
      let script = document.getElementById(GITHUB_ASSIGNEE_ALIAS_MAP_SCRIPT_ID);
      if (!script) {
        script = document.createElement("script");
        script.id = GITHUB_ASSIGNEE_ALIAS_MAP_SCRIPT_ID;
        script.type = "application/json";
        script.setAttribute("data-lark-linker", "github-assignee-alias-map");
        (document.head || document.documentElement).appendChild(script);
      }

      script.textContent = JSON.stringify(entries);
    } catch (error) {
      // DOM bridge is best-effort; postMessage below is the other delivery path.
    }
  }

  function syncGitHubAssigneeFetchAliasMap(aliasMap = githubUserAliasState.map) {
    const entries = serializeGitHubUserAliasMap(aliasMap);
    updateGitHubAssigneeAliasMapScript(entries);

    try {
      window.postMessage({
        type: GITHUB_ASSIGNEE_ALIAS_MAP_MESSAGE_TYPE,
        entries,
      }, window.location.origin);
    } catch (error) {
      // Main-world fetch patch is best-effort only.
    }
  }

  function ensureGitHubAssigneeFetchAliasMap() {
    if (!getGitHubIssuePageInfo()) {
      syncGitHubAssigneeFetchAliasMap();
      return;
    }

    ensureGitHubUserAliasMap().then(syncGitHubAssigneeFetchAliasMap);
  }

  function buildGitHubAssigneeAliasDisplayText(userInfo) {
    if (!userInfo) return "";

    return (userInfo.name || userInfo.emailPrefix || "").trim();
  }

  function isValidGitHubAliasSearchQuery(normalizedQuery) {
    if (!normalizedQuery) return false;

    return normalizedQuery.length >= 2 || /[\u3400-\u9fff]/.test(normalizedQuery);
  }

  function getGitHubAliasMatchRank(candidates, normalizedQuery) {
    if (candidates.some(candidate => candidate === normalizedQuery)) {
      return 0;
    }
    if (candidates.some(candidate => candidate.startsWith(normalizedQuery))) {
      return 1;
    }
    if (candidates.some(candidate => candidate.includes(normalizedQuery))) {
      return 2;
    }
    return -1;
  }

  function findGitHubAssigneeAliasMatches(query) {
    const normalizedQuery = normalizeGitHubAliasSearchText(query);
    if (!isValidGitHubAliasSearchQuery(normalizedQuery)) return [];

    const matches = [];
    let index = 0;
    githubUserAliasState.map.forEach((userInfo, login) => {
      const order = index++;
      const candidates = getGitHubAssigneeAliasCandidateTexts(login, userInfo, false);

      const normalizedLogin = normalizeGitHubAliasSearchText(login);
      if (normalizedLogin === normalizedQuery) {
        return;
      }

      const rank = getGitHubAliasMatchRank(candidates, normalizedQuery);
      if (rank >= 0) {
        matches.push({ login, userInfo, rank, order });
      }
    });

    matches.sort((a, b) => (a.rank - b.rank) || (a.order - b.order));

    const seenLogins = new Set();
    return matches
      .filter(match => {
        const normalizedLogin = normalizeGitHubAliasSearchText(match.login);
        if (!normalizedLogin || seenLogins.has(normalizedLogin)) return false;

        seenLogins.add(normalizedLogin);
        return true;
      })
      .slice(0, 8)
      .map(({ login, userInfo }) => ({ login, userInfo }));
  }

  function safeParseJSON(text) {
    try {
      return JSON.parse(text);
    } catch (error) {
      return null;
    }
  }

  function getGitHubIssuePageInfo() {
    const pathSegments = window.location.pathname.split("/").filter(Boolean);
    if (pathSegments.length < 4) return null;

    const [owner, repo, type, numberText] = pathSegments;
    if (type !== "issues" && type !== "pull") return null;

    const number = Number.parseInt(numberText, 10);
    if (!owner || !repo || !Number.isFinite(number)) return null;

    return { owner, repo, type, number };
  }

  function walkGitHubData(value, visitor, seen = new WeakSet()) {
    if (!value || typeof value !== "object") return;
    if (seen.has(value)) return;

    seen.add(value);
    visitor(value);

    if (Array.isArray(value)) {
      value.forEach(item => walkGitHubData(item, visitor, seen));
      return;
    }

    Object.values(value).forEach(item => walkGitHubData(item, visitor, seen));
  }

  function getGitHubEmbeddedData(root = document) {
    const scripts = new Set();
    root.querySelectorAll([
      'script[type="application/json"]',
      'script[data-target*="embeddedData"]',
      'script[data-target*="embedded-data"]',
    ].join(", ")).forEach(script => {
      scripts.add(script);
    });

    return Array.from(scripts)
      .map(script => safeParseJSON(script.textContent || ""))
      .filter(Boolean);
  }

  function getGitHubActorField(actor, fieldNames) {
    if (!actor || typeof actor !== "object") return "";

    for (const fieldName of fieldNames) {
      const value = actor[fieldName];
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    }

    return "";
  }

  function normalizeGitHubAssigneeActor(rawActor, fallbackLogin = "") {
    if (!rawActor || typeof rawActor !== "object") return null;

    const login = getGitHubActorField(rawActor, ["login", "userLogin", "username"]) || fallbackLogin;
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!normalizedLogin) return null;

    const id = getGitHubActorField(rawActor, ["id", "nodeId", "node_id"]);
    const name = getGitHubActorField(rawActor, ["name", "displayName"]);
    const avatarUrl = getGitHubActorField(rawActor, ["avatarUrl", "avatar_url"]);
    const profileResourcePath = getGitHubActorField(rawActor, ["profileResourcePath", "profileUrl"]);

    return {
      __typename: rawActor.__typename || "User",
      id,
      login,
      name,
      avatarUrl: avatarUrl || `https://github.com/${encodeURIComponent(login)}.png?size=40`,
      profileResourcePath: profileResourcePath || `/${login}`,
    };
  }

  function cacheGitHubAssigneeActor(actor) {
    if (!actor?.id || !actor?.login) return null;

    const normalizedLogin = normalizeGitHubAliasSearchText(actor.login);
    if (!normalizedLogin) return null;

    const cachedActor = {
      __typename: actor.__typename || "User",
      id: actor.id,
      login: actor.login,
      name: actor.name || null,
      avatarUrl: actor.avatarUrl || `https://github.com/${encodeURIComponent(actor.login)}.png?size=40`,
      profileResourcePath: actor.profileResourcePath || `/${actor.login}`,
    };
    githubAssigneeActorCache.set(normalizedLogin, cachedActor);
    return cachedActor;
  }

  function getCachedGitHubAssigneeActor(login) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    return normalizedLogin ? githubAssigneeActorCache.get(normalizedLogin) || null : null;
  }

  function extractGitHubAssigneeActorsFromConnection(connection) {
    if (!connection || typeof connection !== "object") return [];

    const nodes = Array.isArray(connection.nodes)
      ? connection.nodes
      : Array.isArray(connection.edges)
        ? connection.edges.map(edge => edge?.node).filter(Boolean)
        : [];

    return nodes
      .map(node => normalizeGitHubAssigneeActor(node))
      .filter(actor => actor?.id && actor?.login)
      .map(cacheGitHubAssigneeActor)
      .filter(Boolean);
  }

  function getGitHubAssigneeConnection(assignable) {
    return assignable?.assignedActors || assignable?.assignees || null;
  }

  function getGitHubAssignableTypeScore(typeName, pageInfo) {
    if (
      (pageInfo.type === "pull" && typeName === "PullRequest") ||
      (pageInfo.type === "issues" && typeName === "Issue")
    ) {
      return 3;
    }

    if (typeName === "Issue" || typeName === "PullRequest") {
      return 1;
    }

    return 0;
  }

  function getGitHubAssignableContextCacheKey(pageInfo) {
    if (!pageInfo) return "";

    return `${pageInfo.owner}/${pageInfo.repo}/${pageInfo.type}/${pageInfo.number}`;
  }

  function getGitHubAssignableObjectScore(value, pageInfo) {
    if (!value || typeof value !== "object") return -1;
    if (!value.id || Number(value.number) !== pageInfo.number) return -1;

    const repository = value.repository || {};
    const ownerLogin = repository.owner?.login || "";
    const repoName = repository.name || "";
    const repoMatches =
      !repoName ||
      (
        repoName.toLowerCase() === pageInfo.repo.toLowerCase() &&
        (!ownerLogin || ownerLogin.toLowerCase() === pageInfo.owner.toLowerCase())
      );
    if (!repoMatches) return -1;

    const typeName = value.__typename || value.__isIssueOrPullRequest || value.__isNode || "";
    const typeScore = getGitHubAssignableTypeScore(typeName, pageInfo);
    const hasAssignees = getGitHubAssigneeConnection(value) ? 3 : 0;
    const repoScore = ownerLogin && repoName ? 2 : 0;
    const permissionScore = value.viewerCanAssign || value.viewerCanUpdateMetadata ? 1 : 0;

    return typeScore + hasAssignees + repoScore + permissionScore;
  }

  function buildGitHubAssignableContextFromObject(pageInfo, assignable) {
    return {
      ...pageInfo,
      issueId: assignable?.id || "",
      assignedActors: extractGitHubAssigneeActorsFromConnection(getGitHubAssigneeConnection(assignable)),
    };
  }

  function cacheGitHubAssignableContext(context) {
    const cacheKey = getGitHubAssignableContextCacheKey(context);
    if (cacheKey && context?.issueId) {
      githubAssigneeAssignableContextCache.set(cacheKey, context);
    }

    return context;
  }

  function getGitHubEmbeddedTextParts(root = document) {
    return Array.from(root.querySelectorAll([
      'script[type="application/json"]',
      'script[data-target*="embeddedData"]',
      'script[data-target*="embedded-data"]',
    ].join(", ")))
      .map(script => script.textContent || "")
      .filter(Boolean);
  }

  function extractGitHubAssignableIdFromText(text, pageInfo) {
    if (!text) return "";

    const numberTokens = [
      `"number":${pageInfo.number}`,
      `"number": ${pageInfo.number}`,
    ];
    for (const token of numberTokens) {
      let index = text.indexOf(token);
      while (index !== -1) {
        const before = text.slice(Math.max(0, index - 1200), index);
        const after = text.slice(index, Math.min(text.length, index + 12000));
        const windowText = `${before}${after}`;
        const typeMatches =
          windowText.includes('"__typename":"Issue"') ||
          windowText.includes('"__typename":"PullRequest"') ||
          windowText.includes('"__isIssueOrPullRequest":"Issue"') ||
          windowText.includes('"__isIssueOrPullRequest":"PullRequest"');
        const repoMatches =
          windowText.includes(`"name":"${pageInfo.repo}"`) ||
          windowText.includes(`"nameWithOwner":"${pageInfo.owner}/${pageInfo.repo}"`) ||
          windowText.includes(`"owner":{"__typename"`);

        if (typeMatches || repoMatches) {
          const idMatches = Array.from(before.matchAll(/"id":"([^"]+)"/g));
          const id = idMatches[idMatches.length - 1]?.[1] || "";
          if (id) return id;
        }

        index = text.indexOf(token, index + token.length);
      }
    }

    return "";
  }

  function getGitHubAssignableContextFromText(pageInfo, root = document) {
    for (const text of getGitHubEmbeddedTextParts(root)) {
      const issueId = extractGitHubAssignableIdFromText(text, pageInfo);
      if (issueId) {
        return cacheGitHubAssignableContext({
          ...pageInfo,
          issueId,
          assignedActors: [],
        });
      }
    }

    return null;
  }

  function findGitHubAssignableContextInData(pageInfo, embeddedData) {
    const candidates = [];
    embeddedData.forEach(data => {
      walkGitHubData(data, value => {
        const score = getGitHubAssignableObjectScore(value, pageInfo);
        if (score < 0) return;
        candidates.push({
          assignable: value,
          score,
        });
      });
    });

    candidates.sort((a, b) => b.score - a.score);
    const assignable = candidates[0]?.assignable;
    return assignable
      ? cacheGitHubAssignableContext(buildGitHubAssignableContextFromObject(pageInfo, assignable))
      : null;
  }

  function getGitHubAssignableContext() {
    const pageInfo = getGitHubIssuePageInfo();
    if (!pageInfo) return null;

    const cacheKey = getGitHubAssignableContextCacheKey(pageInfo);
    const cachedContext = githubAssigneeAssignableContextCache.get(cacheKey);
    if (cachedContext?.issueId) return cachedContext;

    return findGitHubAssignableContextInData(pageInfo, getGitHubEmbeddedData()) ||
      getGitHubAssignableContextFromText(pageInfo) ||
      {
        ...pageInfo,
        issueId: "",
        assignedActors: [],
      };
  }

  async function fetchGitHubAssignableContext() {
    const pageInfo = getGitHubIssuePageInfo();
    if (!pageInfo) return null;

    const cacheKey = getGitHubAssignableContextCacheKey(pageInfo);
    const cachedContext = githubAssigneeAssignableContextCache.get(cacheKey);
    if (cachedContext?.issueId) return cachedContext;

    const response = await fetch(window.location.href, {
      credentials: "include",
      headers: {
        ...getGitHubGraphQLHeaders(),
        accept: "text/html",
      },
    });
    updateGitHubFetchNonce(response);
    if (!response.ok) return null;

    const htmlText = await response.text();
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    return findGitHubAssignableContextInData(pageInfo, getGitHubEmbeddedData(doc)) ||
      getGitHubAssignableContextFromText(pageInfo, doc);
  }

  function buildGitHubAssigneeIssueKey(context) {
    if (!context) return "";

    return [
      context.owner,
      context.repo,
      context.type,
      context.number,
      context.issueId,
    ].join("/");
  }

  function createGitHubAssigneeActorMap(actors) {
    const actorMap = new Map();
    (actors || []).forEach(actor => {
      const cachedActor = cacheGitHubAssigneeActor(actor);
      const normalizedLogin = normalizeGitHubAliasSearchText(cachedActor?.login);
      if (normalizedLogin) {
        actorMap.set(normalizedLogin, cachedActor);
      }
    });

    return actorMap;
  }

  function parseGitHubUserAliasMap(htmlText) {
    const aliasMap = new Map();
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const tables = Array.from(doc.querySelectorAll(".markdown-body table"));

    tables.forEach(table => {
      const headerCells = Array.from(table.querySelectorAll("tr:first-child th"));
      if (headerCells.length === 0) return;

      const headers = headerCells.map(cell => normalizeTableHeader(cell.textContent || ""));
      const githubIndex = headers.indexOf("github");
      const nameIndex = headers.indexOf("name");
      const emailIndex = headers.indexOf("email");

      if (githubIndex === -1 || (nameIndex === -1 && emailIndex === -1)) return;

      const rows = Array.from(table.querySelectorAll("tr")).slice(1);
      rows.forEach(row => {
        const cells = Array.from(row.querySelectorAll("td"));
        if (cells.length <= Math.max(githubIndex, emailIndex, nameIndex)) return;

        const githubLink = cells[githubIndex].querySelector("a[href]");
        const login = extractGitHubLoginFromLink(githubLink || cells[githubIndex]);
        const name = nameIndex >= 0 ? (cells[nameIndex].textContent || "").trim() : "";
        const emailPrefix = emailIndex >= 0 ? extractEmailPrefix(cells[emailIndex].textContent || "") : "";

        if (login && (name || emailPrefix)) {
          aliasMap.set(login, {
            name,
            emailPrefix,
          });
        }
      });
    });

    return aliasMap;
  }

  async function ensureGitHubUserAliasMap() {
    const LarkConfig = getLarkConfigSync();
    const currentOwner = window.location.pathname.split("/").filter(Boolean)[0] || "";
    const organizations = Array.isArray(LarkConfig?.github?.organizations)
      ? LarkConfig.github.organizations
      : [];
    const activeOrganization = organizations.find(organization => {
      const organizationLogin = getGitHubOrganizationFromDirectoryUrl(organization.directoryUrl);
      return organization.enabled !== false &&
        organizationLogin.toLowerCase() === currentOwner.toLowerCase();
    });
    const legacySourceUrl = organizations.length === 0
      ? LarkConfig?.githubUserDirectoryUrl
      : "";
    const sourceUrl = normalizeGitHubDirectoryUrl(
      activeOrganization?.directoryUrl || legacySourceUrl
    );

    if (githubUserAliasState.sourceUrl !== sourceUrl) {
      clearTimeout(githubUserAliasState.retryTimer);
      githubUserAliasState.sourceUrl = sourceUrl;
      githubUserAliasState.generation++;
      githubUserAliasState.promise = null;
      githubUserAliasState.refreshSourceUrl = "";
      githubUserAliasState.refreshPromise = null;
      githubUserAliasState.map = new Map();
      githubUserAliasState.cacheLoaded = false;
      githubUserAliasState.refreshedAt = 0;
      githubUserAliasState.retryAt = 0;
      githubUserAliasState.failures = 0;
      githubUserAliasState.retryTimer = null;
      syncGitHubAssigneeFetchAliasMap(githubUserAliasState.map);
    }

    if (!sourceUrl) {
      return githubUserAliasState.map;
    }

    if (githubUserAliasState.promise) {
      return githubUserAliasState.promise;
    }

    const generation = githubUserAliasState.generation;
    if (githubUserAliasState.cacheLoaded) {
      if (Date.now() < githubUserAliasState.retryAt) {
        return githubUserAliasState.map;
      }
      if (githubUserAliasState.map.size > 0) {
        if (Date.now() - githubUserAliasState.refreshedAt >= GITHUB_USER_ALIAS_REFRESH_INTERVAL) {
          refreshGitHubUserAliasMap(sourceUrl, generation);
        }
        return githubUserAliasState.map;
      }
      return refreshGitHubUserAliasMap(sourceUrl, generation);
    }

    const promise = loadGitHubUserAliasCache(sourceUrl, { allowExpired: true })
      .then(cachedMap => {
        if (!isCurrentGitHubUserAliasRequest(sourceUrl, generation)) {
          return githubUserAliasState.map;
        }

        githubUserAliasState.cacheLoaded = true;
        debugGitHubLog("userAliases:cacheLoaded", { sourceUrl, count: cachedMap?.size || 0 });
        if (cachedMap?.size > 0) {
          githubUserAliasState.map = cachedMap;
          syncGitHubAssigneeFetchAliasMap(cachedMap);
          refreshGitHubUserAliasMap(sourceUrl, generation);
          return cachedMap;
        }

        return refreshGitHubUserAliasMap(sourceUrl, generation);
      })
      .catch(error => {
        console.error("[GitHub Handler] 加载 GitHub 用户映射失败:", error);
        return githubUserAliasState.map;
      })
      .finally(() => {
        // Only pending work is shared; a failed load must not lock the page until reload.
        if (githubUserAliasState.promise === promise) {
          githubUserAliasState.promise = null;
        }
      });

    githubUserAliasState.promise = promise;
    return promise;
  }

  function isCurrentGitHubUserAliasRequest(sourceUrl, generation) {
    return githubUserAliasState.sourceUrl === sourceUrl &&
      githubUserAliasState.generation === generation;
  }

  async function fetchAndCacheGitHubUserAliasMap(sourceUrl, generation) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error("GitHub user directory request timed out");
        error.name = "TimeoutError";
        reject(error);
        controller.abort();
      }, GITHUB_USER_ALIAS_REQUEST_TIMEOUT);
    });
    let aliasMap;

    try {
      aliasMap = await Promise.race([timeout, (async () => {
        const response = await fetch(sourceUrl, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          const error = new Error(`GitHub user directory request failed: ${response.status}`);
          error.status = response.status;
          error.retryable = response.status === 408 || response.status === 429 || response.status >= 500;
          throw error;
        }

        const htmlText = await response.text();
        const parsedMap = parseGitHubUserAliasMap(htmlText);
        if (parsedMap.size === 0) {
          const error = new Error("GitHub user directory contains no readable user mapping; keeping the previous cache");
          error.retryable = false;
          throw error;
        }
        return parsedMap;
      })()]);
    } finally {
      clearTimeout(timer);
    }

    if (isCurrentGitHubUserAliasRequest(sourceUrl, generation)) {
      await saveGitHubUserAliasCache(sourceUrl, aliasMap);
    }
    return aliasMap;
  }

  function refreshGitHubUserAliasMap(sourceUrl, generation) {
    if (!isCurrentGitHubUserAliasRequest(sourceUrl, generation) || Date.now() < githubUserAliasState.retryAt) {
      return Promise.resolve(githubUserAliasState.map);
    }
    if (githubUserAliasState.refreshPromise && githubUserAliasState.refreshSourceUrl === sourceUrl) {
      return githubUserAliasState.refreshPromise;
    }

    clearTimeout(githubUserAliasState.retryTimer);
    githubUserAliasState.retryTimer = null;
    githubUserAliasState.refreshSourceUrl = sourceUrl;
    debugGitHubLog("userAliases:fetchStarted", { sourceUrl });
    const promise = fetchAndCacheGitHubUserAliasMap(sourceUrl, generation)
      .then(aliasMap => {
        if (!isCurrentGitHubUserAliasRequest(sourceUrl, generation)) return githubUserAliasState.map;
        githubUserAliasState.map = aliasMap;
        githubUserAliasState.refreshedAt = Date.now();
        githubUserAliasState.failures = 0;
        githubUserAliasState.retryAt = 0;
        syncGitHubAssigneeFetchAliasMap(aliasMap);
        debugGitHubLog("userAliases:fetchSucceeded", { sourceUrl, count: aliasMap.size });
        collectGitHubHovercardContainers(document.body).forEach(enhanceGitHubHovercard);
        scanGitHubAssigneePickers(document.body);
        return aliasMap;
      })
      .catch(error => {
        console.error("[GitHub Handler] 刷新 GitHub 用户映射缓存失败:", error);
        if (!isCurrentGitHubUserAliasRequest(sourceUrl, generation)) return githubUserAliasState.map;

        const failures = ++githubUserAliasState.failures;
        const delay = GITHUB_USER_ALIAS_RETRY_DELAYS[Math.min(failures - 1, GITHUB_USER_ALIAS_RETRY_DELAYS.length - 1)];
        const automaticRetry = error.retryable !== false && failures <= GITHUB_USER_ALIAS_RETRY_DELAYS.length;
        githubUserAliasState.retryAt = Date.now() + (error.retryable === false ? 30000 : delay);
        debugGitHubLog("userAliases:fetchFailed", {
          sourceUrl, message: error.message, status: error.status,
          retainedCount: githubUserAliasState.map.size, automaticRetry,
        });
        if (automaticRetry) {
          githubUserAliasState.retryTimer = setTimeout(() => {
            githubUserAliasState.retryTimer = null;
            if (isCurrentGitHubUserAliasRequest(sourceUrl, generation) && !document.hidden) {
              refreshGitHubUserAliasMap(sourceUrl, generation);
            }
          }, delay);
        }
        return githubUserAliasState.map;
      })
      .finally(() => {
        if (githubUserAliasState.refreshPromise === promise) {
          githubUserAliasState.refreshPromise = null;
        }
      });

    githubUserAliasState.refreshPromise = promise;
    return promise;
  }

  function getGitHubHovercardNameSection(container) {
    const section = container.querySelector('section[aria-label="User login and name"]');
    if (section) return section;

    // Legacy cards use a heading row rather than the newer labelled section.
    const profileLink = Array.from(container.querySelectorAll(".f4 a[href], .f5 a[href], h3 a[href], h4 a[href]"))
      .find(link => {
        if (link.querySelector("img, svg")) return false;
        try {
          const url = new URL(link.getAttribute("href"), window.location.origin);
          const login = url.pathname.split("/").filter(Boolean);
          return url.origin === window.location.origin && login.length === 1 &&
            (link.textContent || "").trim().replace(/^@/, "").toLowerCase() === login[0].toLowerCase();
        } catch (error) {
          return false;
        }
      });
    return profileLink?.parentElement || null;
  }

  function extractLoginFromHovercard(container) {
    if (!container) return "";

    // Reused cards can retain the previous user's analytics payload briefly.
    const loginLink = getGitHubHovercardNameSection(container)?.querySelector('a[href]');
    if (loginLink) {
      return extractGitHubLoginFromLink(loginLink);
    }

    const hydroNode = container.matches("[data-hydro-view]") ? container : container.querySelector("[data-hydro-view]");
    const hydroPayload = hydroNode?.getAttribute("data-hydro-view");
    if (hydroPayload) {
      try {
        const parsed = JSON.parse(hydroPayload);
        const loginFromPayload = parsed?.payload?.card_user_login;
        if (typeof loginFromPayload === "string" && loginFromPayload.trim()) {
          return loginFromPayload.trim();
        }
      } catch (error) {
        // ignore malformed payloads and fall through to DOM-based extraction
      }
    }

    return "";
  }

  function appendDisplayNameToHovercard(container, displayName) {
    if (!container || !displayName) return false;

    const nameSection = getGitHubHovercardNameSection(container);
    if (!nameSection) return false;

    const loginLink = nameSection.querySelector('a[href]');
    if (!loginLink) return false;

    const displayNameTarget = nameSection.querySelector(".Truncate") || loginLink;
    const displayNameText = `(${displayName})`;
    const existing = nameSection.querySelector(".github-user-real-name");
    if (existing) {
      const isAlreadyPlaced = existing.previousElementSibling === displayNameTarget;
      if (existing.textContent !== displayNameText) {
        existing.textContent = displayNameText;
      }
      if (!isAlreadyPlaced) {
        displayNameTarget.insertAdjacentElement("afterend", existing);
      }
      return true;
    }

    const nameSpan = document.createElement("span");
    nameSpan.className = "github-user-real-name";
    nameSpan.textContent = displayNameText;
    displayNameTarget.insertAdjacentElement("afterend", nameSpan);

    return true;
  }

  function collectGitHubHovercardContainers(root = document.body) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return [];

    const containerSet = new Set();
    if (root.matches?.(GITHUB_USER_HOVERCARD_SELECTOR)) {
      containerSet.add(root);
    }

    const ancestorPopover = root.closest?.(GITHUB_USER_HOVERCARD_SELECTOR);
    if (ancestorPopover) {
      containerSet.add(ancestorPopover);
    }

    root.querySelectorAll(GITHUB_USER_HOVERCARD_SELECTOR).forEach(container => {
      containerSet.add(container);
    });

    return Array.from(containerSet);
  }

  function enhanceGitHubHovercard(container) {
    if (!container?.isConnected) return;

    const login = extractLoginFromHovercard(container);
    if (!login) {
      debugGitHubLog("userAliases:unsupportedHovercard", { reason: "missingLogin" });
      return;
    }

    const userInfo = getGitHubUserInfoByLogin(login);
    const displayName = buildGitHubUserDisplayName(userInfo);
    if (!displayName) {
      container.querySelectorAll(".github-user-real-name").forEach(element => element.remove());
      debugGitHubLog("userAliases:unmappedLogin", { login });
      return;
    }

    if (!appendDisplayNameToHovercard(container, displayName)) {
      debugGitHubLog("userAliases:unsupportedHovercard", { login });
    }
  }

  function isGitHubAssigneeFilterInput(element) {
    return Boolean(
      element?.matches?.(GITHUB_USER_FILTER_INPUT_SELECTOR) ||
      isGitHubLegacyAssigneeFilterInput(element)
    );
  }

  function isGitHubAuthorPicker(picker) {
    return Boolean(picker?.querySelector?.(GITHUB_AUTHOR_FILTER_INPUT_SELECTOR));
  }

  function isGitHubReviewerPicker(picker) {
    return Boolean(picker?.querySelector?.(GITHUB_REVIEWER_FILTER_INPUT_SELECTOR));
  }

  function isGitHubMultiSelectUserPicker(picker) {
    if (isGitHubAuthorPicker(picker)) return false;
    const nativeRoot = getGitHubAssigneePickerRoot(picker);
    return nativeRoot?.getAttribute("aria-multiselectable") !== "false";
  }

  function getGitHubLegacyAssigneeMenu(element) {
    const menu = element?.closest?.("details-menu.select-menu-modal, details-menu.js-discussion-sidebar-menu");
    return isGitHubLegacyAssigneeMenu(menu) ? menu : null;
  }

  function getGitHubLegacyUserPickerMenuType(menu) {
    if (!menu) return false;

    const title = (menu.querySelector(".select-menu-title")?.textContent || "").toLowerCase();
    const filterSources = Array.from(menu.querySelectorAll("[data-filterable-src]"))
      .map(element => (element.getAttribute("data-filterable-src") || "").toLowerCase());
    const inputIds = Array.from(menu.querySelectorAll("input.js-filterable-field"))
      .map(input => (input.id || "").toLowerCase());
    const inputNames = Array.from(menu.querySelectorAll('input[type="checkbox"][name]'))
      .map(input => (input.name || "").toLowerCase());

    const hasReviewerEvidence =
      title.includes("reviewer") ||
      title.includes("review request") ||
      filterSources.some(source => source.includes("review-requests")) ||
      inputIds.some(id => id.includes("review-filter")) ||
      inputNames.some(name => name.includes("reviewer_user_ids") || name.includes("reviewer"));

    if (hasReviewerEvidence) {
      return "reviewer";
    }

    const hasAuthorEvidence =
      title.includes("filter by author") ||
      title.includes("author") ||
      filterSources.some(source => source.includes("authors_content") || source.includes("/authors")) ||
      inputIds.some(id => id.includes("author-filter"));

    if (hasAuthorEvidence) {
      return "author";
    }

    const hasAssigneeEvidence =
      title.includes("assign up to") ||
      title.includes("assignee") ||
      title.includes("assignees") ||
      filterSources.some(source => source.includes("assignees_menu_content") || source.includes("assigns_content") || source.includes("/assignees")) ||
      inputIds.some(id => id.includes("assignee-filter")) ||
      inputNames.some(name => name.includes("user_assignee_ids") || name.includes("assignee"));

    return hasAssigneeEvidence ? "assignee" : "";
  }

  function isGitHubLegacyAssigneeMenu(menu) {
    return Boolean(getGitHubLegacyUserPickerMenuType(menu));
  }

  function isGitHubLegacyReviewerMenu(menu) {
    return getGitHubLegacyUserPickerMenuType(menu) === "reviewer";
  }

  function isGitHubLegacyAuthorMenu(menu) {
    return getGitHubLegacyUserPickerMenuType(menu) === "author";
  }

  function isGitHubLegacyLocalFilterMenu(menu) {
    const menuType = getGitHubLegacyUserPickerMenuType(menu);
    return menuType === "reviewer" || menuType === "author";
  }

  function isGitHubLegacyIssueAssigneeMenu(menu) {
    return getGitHubLegacyUserPickerMenuType(menu) === "assignee";
  }

  function isGitHubLegacyAssigneeFilterInput(element) {
    return Boolean(
      element?.matches?.(GITHUB_LEGACY_ASSIGNEE_FILTER_INPUT_SELECTOR) &&
      getGitHubLegacyAssigneeMenu(element)
    );
  }

  function collectGitHubAssigneeFilterInputs(root = document.body) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return [];

    const inputs = new Set();
    if (isGitHubAssigneeFilterInput(root)) {
      inputs.add(root);
    }

    root.querySelectorAll?.(GITHUB_USER_FILTER_INPUT_SELECTOR).forEach(input => {
      inputs.add(input);
    });
    root.querySelectorAll?.(GITHUB_LEGACY_ASSIGNEE_FILTER_INPUT_SELECTOR).forEach(input => {
      if (isGitHubLegacyAssigneeFilterInput(input)) {
        inputs.add(input);
      }
    });

    return Array.from(inputs);
  }

  function isInsideGitHubAssigneePicker(element) {
    const picker = element.closest?.('[data-testid="filtered-action-list"]');
    return Boolean(picker?.querySelector?.(GITHUB_USER_FILTER_INPUT_SELECTOR));
  }

  function collectGitHubAssigneePickerItems(root = document.body) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return [];

    const itemSelector = '[data-component="ActionList.Item"][role="option"]';
    const itemSet = new Set();
    if (root.matches?.(itemSelector)) {
      itemSet.add(root);
    }

    root.querySelectorAll?.(itemSelector).forEach(item => {
      itemSet.add(item);
    });

    return Array.from(itemSet).filter(item => {
      return (
        isInsideGitHubAssigneePicker(item) &&
        !item.classList?.contains("github-assignee-alias-result") &&
        !item.classList?.contains("github-assignee-prefetched-native-result")
      );
    });
  }

  function collectGitHubLegacyAssigneeItems(root = document.body) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return [];

    const legacyItemSelector = ".select-menu-item[role='menuitemcheckbox'], .select-menu-item[role='menuitemradio']";
    const itemSet = new Set();
    if (root.matches?.(legacyItemSelector)) {
      itemSet.add(root);
    }

    root.querySelectorAll?.(legacyItemSelector).forEach(item => {
      itemSet.add(item);
    });

    return Array.from(itemSet).filter(item => {
      const menu = getGitHubLegacyAssigneeMenu(item);
      if (!menu || item.closest("template")) return false;
      if (item.getAttribute("role") === "menuitemradio" && !isGitHubLegacyAuthorMenu(menu)) {
        return false;
      }
      return true;
    });
  }

  function getGitHubAssigneeItemText(element, { excludeSelector = "" } = {}) {
    if (!element) return "";

    return Array.from(element.childNodes)
      .map(node => {
        if (node.nodeType === Node.TEXT_NODE) {
          return node.textContent || "";
        }

        if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.classList?.contains("github-assignee-alias")) {
            return "";
          }
          if (excludeSelector && node.matches?.(excludeSelector)) {
            return "";
          }
          return getGitHubAssigneeItemText(node, { excludeSelector });
        }

        return "";
      })
      .join("")
      .trim();
  }

  function getGitHubLegacyAssigneeElementText(element) {
    if (!element) return "";

    return Array.from(element.childNodes)
      .map(node => {
        if (node.nodeType === Node.TEXT_NODE) {
          return node.textContent || "";
        }

        if (
          node.nodeType === Node.ELEMENT_NODE &&
          !node.classList?.contains("github-assignee-alias") &&
          !node.classList?.contains("github-assignee-legacy-search-tokens")
        ) {
          return node.textContent || "";
        }

        return "";
      })
      .join("")
      .trim();
  }

  function getGitHubAssigneeItemLogin(item) {
    const reviewerLogin = item?.querySelector?.('[class*="reviewerOptionLogin"]');
    if (reviewerLogin) {
      return getGitHubAssigneeItemText(reviewerLogin).replace(/^@/, "");
    }

    const label = item?.querySelector?.('[data-component="ActionList.Item.Label"]');
    if (!label) return "";

    return getGitHubAssigneeItemText(label, {
      excludeSelector: '[class*="inlineSubtleName"], [class*="reviewerOptionName"]',
    }).replace(/^@/, "");
  }

  function getGitHubAssigneeItemNativeName(item) {
    const nameNode = item?.querySelector?.('[class*="reviewerOptionName"], [class*="inlineSubtleName"]');
    return getGitHubAssigneeItemText(nameNode);
  }

  function getGitHubAssigneeItemDescription(item) {
    const description = item?.querySelector?.('[data-component="ActionList.Description"]:not(.github-assignee-alias)');
    return getGitHubAssigneeItemText(description);
  }

  function getGitHubLegacyAssigneeItemLogin(item) {
    const usernameNode = item?.querySelector?.(".js-username") ||
      item?.querySelector?.(".select-menu-item-heading strong");
    if (usernameNode) {
      return getGitHubLegacyAssigneeElementText(usernameNode).replace(/^@/, "");
    }

    const heading = item?.querySelector?.(".select-menu-item-heading");
    if (!heading) return "";

    const firstText = Array.from(heading.childNodes)
      .filter(node => node.nodeType === Node.TEXT_NODE)
      .map(node => node.textContent || "")
      .join("")
      .trim();
    return firstText.replace(/^@/, "");
  }

  function getGitHubLegacyAssigneeItemDescription(item) {
    return getGitHubLegacyAssigneeElementText(
      item?.querySelector?.(".js-description, .select-menu-item-heading .description")
    );
  }

  function getGitHubLegacyUserPickerFilterContainer(input) {
    const menu = getGitHubLegacyAssigneeMenu(input);
    if (!menu) return null;

    const inputId = input?.id || "";
    return Array.from(menu.querySelectorAll("[data-filterable-for]")).find(container => {
      return container.getAttribute("data-filterable-for") === inputId;
    }) || menu.querySelector("[data-filterable-src]") || null;
  }

  function getGitHubLegacyUserPickerCache(menu) {
    if (!menu) return null;

    let cache = githubLegacyUserPickerItemCache.get(menu);
    if (!cache) {
      cache = {
        items: new Map(),
      };
      githubLegacyUserPickerItemCache.set(menu, cache);
    }
    return cache;
  }

  function cacheGitHubLegacyUserPickerItem(item) {
    const menu = getGitHubLegacyAssigneeMenu(item);
    if (!isGitHubLegacyLocalFilterMenu(menu)) return;

    const login = getGitHubLegacyAssigneeItemLogin(item);
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!menu || !normalizedLogin) return;

    const cache = getGitHubLegacyUserPickerCache(menu);
    if (cache) {
      cache.items.set(normalizedLogin, item);
    }
  }

  function getGitHubLegacyUserPickerCachedItems(menu) {
    const cache = githubLegacyUserPickerItemCache.get(menu);
    return cache ? Array.from(cache.items.values()) : [];
  }

  function getGitHubLegacyUserPickerInsertAnchor(container) {
    const template = container?.querySelector?.("template");
    if (!template) return container?.firstChild || null;

    let anchor = template.nextSibling;
    while (
      anchor &&
      (
        (anchor.nodeType === Node.TEXT_NODE && !anchor.textContent.trim()) ||
        (
          anchor.nodeType === Node.ELEMENT_NODE &&
          anchor.hasAttribute?.(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE)
        )
      )
    ) {
      anchor = anchor.nextSibling;
    }
    return anchor || null;
  }

  function getGitHubLegacySafeInsertAnchor(container, anchor, movingNodes = []) {
    if (!container || !anchor) return null;

    const movingNodeSet = new Set(movingNodes.filter(Boolean));
    let safeAnchor = anchor;
    while (safeAnchor && movingNodeSet.has(safeAnchor)) {
      safeAnchor = safeAnchor.nextSibling;
    }

    return safeAnchor?.parentNode === container ? safeAnchor : null;
  }

  function insertGitHubLegacyFragment(container, fragment, anchor, movingNodes = []) {
    if (!container || !fragment?.childNodes?.length) return false;

    const safeAnchor = getGitHubLegacySafeInsertAnchor(container, anchor, movingNodes);
    container.insertBefore(fragment, safeAnchor);
    return true;
  }

  function getGitHubLegacyUserPickerTopAliasLogins(container) {
    const template = container?.querySelector?.("template");
    let node = template ? template.nextSibling : container?.firstChild;
    const logins = [];

    while (node) {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent.trim()) {
        node = node.nextSibling;
        continue;
      }

      if (
        node.nodeType !== Node.ELEMENT_NODE ||
        !node.hasAttribute?.(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE)
      ) {
        break;
      }

      logins.push(normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(node)));
      node = node.nextSibling;
    }

    return logins.filter(Boolean);
  }

  function isGitHubLegacyUserPickerAliasOrderCurrent(container, items) {
    const expectedLogins = items
      .map(item => normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item)))
      .filter(Boolean);
    const currentLogins = getGitHubLegacyUserPickerTopAliasLogins(container);

    return (
      expectedLogins.length === currentLogins.length &&
      expectedLogins.every((login, index) => currentLogins[index] === login) &&
      items.every(item => item.parentElement === container)
    );
  }

  function hideGitHubLegacyUserPickerAliasItem(item) {
    item.removeAttribute(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE);
    item.setAttribute(GITHUB_LEGACY_ALIAS_HIDDEN_ATTRIBUTE, "true");
    item.hidden = true;
    item.setAttribute("aria-hidden", "true");
    item.style.display = "none";
  }

  function showGitHubLegacyAssigneeItemsAtTop(input, items) {
    const container = getGitHubLegacyUserPickerFilterContainer(input);
    const uniqueItems = [];
    const seenLogins = new Set();
    (items || []).forEach(item => {
      const normalizedLogin = normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item));
      if (!item || !normalizedLogin || seenLogins.has(normalizedLogin)) return;

      seenLogins.add(normalizedLogin);
      uniqueItems.push(item);
    });

    if (!container || uniqueItems.length === 0) return false;

    if (isGitHubLegacyUserPickerAliasOrderCurrent(container, uniqueItems)) {
      uniqueItems.forEach(item => {
        showGitHubLegacyAssigneeItem(item);
        cacheGitHubLegacyUserPickerItem(item);
      });
      return true;
    }

    container.querySelectorAll?.(`[${GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE}="true"]`).forEach(item => {
      item.removeAttribute(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE);
      if (!seenLogins.has(normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item)))) {
        hideGitHubLegacyUserPickerAliasItem(item);
      }
    });

    const anchor = getGitHubLegacySafeInsertAnchor(
      container,
      getGitHubLegacyUserPickerInsertAnchor(container),
      uniqueItems
    );
    const fragment = document.createDocumentFragment();
    uniqueItems.forEach(item => {
      item.setAttribute(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE, "true");
      item.removeAttribute(GITHUB_LEGACY_ALIAS_HIDDEN_ATTRIBUTE);
      showGitHubLegacyAssigneeItem(item);
      cacheGitHubLegacyUserPickerItem(item);
      fragment.appendChild(item);
    });
    return insertGitHubLegacyFragment(container, fragment, anchor);
  }

  function clearGitHubLegacyUserPickerAliasMatches(input, { restore = false } = {}) {
    const container = getGitHubLegacyUserPickerFilterContainer(input);
    container?.querySelectorAll?.([
      `[${GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE}="true"]`,
      `[${GITHUB_LEGACY_ALIAS_HIDDEN_ATTRIBUTE}="true"]`,
    ].join(", ")).forEach(item => {
      item.removeAttribute(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE);
      item.removeAttribute(GITHUB_LEGACY_ALIAS_HIDDEN_ATTRIBUTE);
      if (restore) {
        showGitHubLegacyAssigneeItem(item);
      } else {
        hideGitHubLegacyUserPickerAliasItem(item);
      }
    });
  }

  function isGitHubLegacyAssigneeAliasItemMatch(item, normalizedQuery) {
    const login = getGitHubLegacyAssigneeItemLogin(item);
    const userInfo = getGitHubUserInfoByLogin(login);
    if (!userInfo || !normalizedQuery) return false;

    const candidates = getGitHubAssigneeAliasCandidateTexts(login, userInfo, false);
    return candidates.some(candidate => candidate.includes(normalizedQuery));
  }

  function isGitHubLegacyAssigneeLocalItemMatch(item, normalizedQuery) {
    if (!item || !normalizedQuery) return false;

    const login = getGitHubLegacyAssigneeItemLogin(item);
    const description = getGitHubLegacyAssigneeItemDescription(item);
    const userInfo = getGitHubUserInfoByLogin(login);
    const candidates = [
      login,
      description,
      ...(userInfo ? getGitHubAssigneeAliasCandidateTexts(login, userInfo, false) : []),
    ].map(normalizeGitHubAliasSearchText).filter(Boolean);

    return candidates.some(candidate => candidate.includes(normalizedQuery));
  }

  function getGitHubLegacyIssueAssigneeLocalMatches(input, normalizedQuery) {
    const menu = getGitHubLegacyAssigneeMenu(input);
    if (!isGitHubLegacyIssueAssigneeMenu(menu) || !normalizedQuery) return [];

    const itemsByLogin = new Map();
    collectGitHubLegacyAssigneeItems(menu).forEach(item => {
      if (item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true") return;

      const normalizedLogin = normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item));
      if (normalizedLogin && !itemsByLogin.has(normalizedLogin)) {
        itemsByLogin.set(normalizedLogin, item);
      }
    });

    return Array.from(itemsByLogin.values()).filter(item => {
      return isGitHubLegacyAssigneeLocalItemMatch(item, normalizedQuery);
    });
  }

  function getGitHubLegacyAssigneeFallbackLogins(input) {
    const query = input?.value || "";
    const normalizedQuery = normalizeGitHubAliasSearchText(query);
    if (!isValidGitHubAliasSearchQuery(normalizedQuery)) return [];

    const logins = [];
    const seenLogins = new Set();
    const addLogin = login => {
      const normalizedLogin = normalizeGitHubAliasSearchText(login);
      if (!normalizedLogin || seenLogins.has(normalizedLogin)) return;

      seenLogins.add(normalizedLogin);
      logins.push(String(login || "").trim().replace(/^@/, ""));
    };

    findGitHubAssigneeAliasMatches(query).forEach(match => addLogin(match.login));
    addLogin(resolveGitHubAssigneeLogin(query));
    return logins.slice(0, 6);
  }

  function findGitHubLegacyAssigneeItemByLogin(menu, login, { includeFallback = true } = {}) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!menu || !normalizedLogin) return null;

    return collectGitHubLegacyAssigneeItems(menu).find(item => {
      if (!includeFallback && item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true") {
        return false;
      }

      return normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item)) === normalizedLogin;
    }) || null;
  }

  function removeGitHubLegacyAssigneeFallbackItems(input) {
    const container = getGitHubLegacyUserPickerFilterContainer(input);
    container?.querySelectorAll?.(`[${GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE}="true"]`).forEach(item => {
      item.remove();
    });
  }

  function removeDuplicateGitHubLegacyAssigneeFallbackItems(menu, login, keepItem) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!menu || !normalizedLogin) return;

    collectGitHubLegacyAssigneeItems(menu).forEach(item => {
      if (
        item !== keepItem &&
        item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true" &&
        normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item)) === normalizedLogin
      ) {
        item.remove();
      }
    });
  }

  function buildGitHubLegacyAssigneeFallbackFetchUrl(input, query) {
    const container = getGitHubLegacyUserPickerFilterContainer(input);
    const source = container?.getAttribute?.("data-filterable-src") || "";
    if (!source || !query) return "";

    try {
      const url = new URL(source, window.location.origin);
      if (url.origin !== window.location.origin) return "";

      url.searchParams.set("q", query);
      if (container.hasAttribute("data-filterable-type-ahead") || input?.hasAttribute?.("type-ahead")) {
        url.searchParams.set("typeAhead", "true");
      }
      return url.toString();
    } catch (error) {
      return "";
    }
  }

  function normalizeGitHubLegacyAssigneeUser(user) {
    const login = String(user?.login || "").trim().replace(/^@/, "");
    if (!login) return null;

    return {
      id: String(user?.id || ""),
      login,
      name: String(user?.name || "").trim(),
      selected: Boolean(user?.selected),
      avatar: String(user?.avatar || user?.avatarUrl || ""),
      className: String(user?.class || "").trim(),
    };
  }

  async function fetchGitHubLegacyAssigneeUsers(input, query) {
    const url = buildGitHubLegacyAssigneeFallbackFetchUrl(input, query);
    if (!url) return [];

    const headers = {
      accept: "application/json",
      "GitHub-Verified-Fetch": "true",
      "X-Requested-With": "XMLHttpRequest",
    };
    const fetchNonce = getGitHubFetchNonce();
    if (fetchNonce) {
      headers["X-Fetch-Nonce"] = fetchNonce;
    }

    const clientVersion = getGitHubClientVersion();
    if (clientVersion) {
      headers["X-GitHub-Client-Version"] = clientVersion;
    }

    const response = await fetch(url, {
      credentials: "include",
      headers,
    });
    updateGitHubFetchNonce(response);
    if (!response.ok) return [];

    const responseData = await response.json().catch(() => null);
    return (Array.isArray(responseData?.users) ? responseData.users : [])
      .map(normalizeGitHubLegacyAssigneeUser)
      .filter(Boolean);
  }

  function createGitHubLegacyAssigneeFallbackItem(container) {
    const templateItem = container?.querySelector?.("template")?.content?.querySelector?.(".select-menu-item[role='menuitemcheckbox']");
    if (templateItem) {
      return templateItem.cloneNode(true);
    }

    const item = document.createElement("label");
    item.className = "select-menu-item text-normal";
    item.setAttribute("role", "menuitemcheckbox");
    item.setAttribute("tabindex", "0");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.name = "issue[user_assignee_ids][]";
    checkbox.style.display = "none";
    item.appendChild(checkbox);

    const avatarWrap = document.createElement("div");
    avatarWrap.className = "select-menu-item-gravatar";
    const avatar = document.createElement("img");
    avatar.className = "avatar-small mr-1 js-avatar";
    avatarWrap.appendChild(avatar);
    item.appendChild(avatarWrap);

    const text = document.createElement("div");
    text.className = "select-menu-item-text lh-condensed";
    const heading = document.createElement("span");
    heading.className = "select-menu-item-heading";
    const username = document.createElement("span");
    username.className = "js-username";
    const description = document.createElement("span");
    description.className = "description js-description";
    heading.appendChild(username);
    heading.appendChild(description);
    text.appendChild(heading);
    item.appendChild(text);

    return item;
  }

  function getGitHubLegacyAssigneeItemCheckbox(item) {
    return item?.querySelector?.('input[type="checkbox"][name*="assignee"]') ||
      item?.querySelector?.('input[type="checkbox"]') ||
      null;
  }

  function getGitHubLegacyAssigneeFallbackInput(item) {
    const container = item?.closest?.("[data-filterable-for]");
    const inputId = container?.getAttribute?.("data-filterable-for") || "";
    if (inputId) {
      const input = document.getElementById(inputId);
      if (input) return input;
    }

    return getGitHubLegacyAssigneeMenu(item)?.querySelector?.(GITHUB_LEGACY_ASSIGNEE_FILTER_INPUT_SELECTOR) || null;
  }

  function getGitHubLegacyAssigneeFallbackForm(inputOrItem) {
    const menu = getGitHubLegacyAssigneeMenu(inputOrItem);
    return menu?.closest?.("form.js-issue-sidebar-form, form") || null;
  }

  function getGitHubLegacyAssigneeFallbackState(inputOrItem) {
    const input = isGitHubLegacyAssigneeFilterInput(inputOrItem)
      ? inputOrItem
      : getGitHubLegacyAssigneeFallbackInput(inputOrItem);
    return input ? githubLegacyAssigneeFallbackState.get(input) : null;
  }

  function markGitHubLegacyAssigneeFallbackDirty(item) {
    const form = getGitHubLegacyAssigneeFallbackForm(item);
    if (!form) return;

    form.setAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_DIRTY_ATTRIBUTE, "true");
  }

  function getGitHubLegacyAssigneeFallbackItemUser(item) {
    const checkbox = getGitHubLegacyAssigneeItemCheckbox(item);
    const login = getGitHubLegacyAssigneeItemLogin(item);
    const id = checkbox?.value || item?.getAttribute?.("data-lark-assignee-user-id") || "";
    if (!login || !id) return null;

    return {
      id: String(id),
      login,
    };
  }

  function updateGitHubLegacyAssigneeFallbackFormSelection(item, selected) {
    const form = getGitHubLegacyAssigneeFallbackForm(item);
    const user = getGitHubLegacyAssigneeFallbackItemUser(item);
    if (!form || !user) return;

    let selections = githubLegacyAssigneeFallbackFormSelections.get(form);
    if (!selections) {
      selections = new Map();
      githubLegacyAssigneeFallbackFormSelections.set(form, selections);
    }

    if (selected) {
      selections.set(user.id, {
        ...user,
        selected: true,
      });
    } else {
      selections.delete(user.id);
    }
    syncGitHubLegacyAssigneeFallbackSaveInputs(form);
  }

  function updateGitHubLegacyAssigneeFallbackStateSelection(item, selected) {
    const input = getGitHubLegacyAssigneeFallbackInput(item);
    const state = input ? githubLegacyAssigneeFallbackState.get(input) : null;
    const normalizedLogin = normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item));
    if (!state?.users || !normalizedLogin) return;

    state.users = state.users.map(user => (
      normalizeGitHubAliasSearchText(user.login) === normalizedLogin
        ? { ...user, selected }
        : user
    ));
  }

  function dispatchGitHubLegacyAssigneeSelectionEvents(item) {
    const checkbox = getGitHubLegacyAssigneeItemCheckbox(item);
    if (checkbox) {
      checkbox.dispatchEvent(new Event("input", { bubbles: true }));
      checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const menu = getGitHubLegacyAssigneeMenu(item);
    menu?.dispatchEvent?.(new Event("change", { bubbles: true }));
    item.closest?.("form")?.dispatchEvent?.(new Event("change", { bubbles: true }));
  }

  function setGitHubLegacyAssigneeItemSelected(item, selected, { dispatch = false } = {}) {
    const checkbox = getGitHubLegacyAssigneeItemCheckbox(item);
    if (checkbox) {
      checkbox.checked = selected;
      if (selected) {
        checkbox.setAttribute("checked", "checked");
      } else {
        checkbox.removeAttribute("checked");
      }
    }

    item.setAttribute("aria-checked", selected ? "true" : "false");
    item.classList.toggle("selected", selected);
    if (item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true") {
      updateGitHubLegacyAssigneeFallbackStateSelection(item, selected);
      if (dispatch) {
        updateGitHubLegacyAssigneeFallbackFormSelection(item, selected);
        markGitHubLegacyAssigneeFallbackDirty(item);
      }
    }
    if (dispatch) {
      dispatchGitHubLegacyAssigneeSelectionEvents(item);
    }
  }

  function getGitHubLegacyAssigneeFallbackSelectedUsers(form, state = null) {
    const usersById = new Map();
    (state?.users || []).forEach(user => {
      if (user?.selected && user?.id) {
        usersById.set(String(user.id), user);
      }
    });

    const formSelections = githubLegacyAssigneeFallbackFormSelections.get(form);
    formSelections?.forEach(user => {
      if (user?.selected && user?.id) {
        usersById.set(String(user.id), user);
      }
    });

    return Array.from(usersById.values());
  }

  function syncGitHubLegacyAssigneeFallbackSaveInputs(form, state = null) {
    if (!form) return [];

    form.querySelectorAll?.(`[${GITHUB_LEGACY_ASSIGNEE_FALLBACK_SAVE_INPUT_ATTRIBUTE}="true"]`).forEach(input => {
      input.remove();
    });

    const selectedUsers = getGitHubLegacyAssigneeFallbackSelectedUsers(form, state);
    const selectedIds = [];
    selectedUsers.forEach(user => {
      const value = String(user.id || "");
      if (!value || selectedIds.includes(value)) return;

      selectedIds.push(value);
      const existingCheckedInput = Array.from(form.querySelectorAll('input[name="issue[user_assignee_ids][]"]')).find(input => {
        return input.value === value && input.checked;
      });
      if (existingCheckedInput) return;

      const hiddenInput = document.createElement("input");
      hiddenInput.type = "hidden";
      hiddenInput.name = "issue[user_assignee_ids][]";
      hiddenInput.value = value;
      hiddenInput.setAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_SAVE_INPUT_ATTRIBUTE, "true");
      form.appendChild(hiddenInput);
    });

    return selectedIds;
  }

  function submitGitHubLegacyAssigneeFallbackForm(input, reason = "close") {
    const form = getGitHubLegacyAssigneeFallbackForm(input);
    if (
      !form ||
      form.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_DIRTY_ATTRIBUTE) !== "true" ||
      form.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_SUBMITTING_ATTRIBUTE) === "true"
    ) {
      return false;
    }

    const state = getGitHubLegacyAssigneeFallbackState(input);
    syncGitHubLegacyAssigneeFallbackSaveInputs(form, state);

    form.removeAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_DIRTY_ATTRIBUTE);
    form.setAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_SUBMITTING_ATTRIBUTE, "true");

    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.hidden = true;
    submitButton.style.display = "none";
    form.appendChild(submitButton);

    try {
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit(submitButton);
      } else {
        submitButton.click();
      }
    } catch (error) {
      form.setAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_DIRTY_ATTRIBUTE, "true");
      form.removeAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_SUBMITTING_ATTRIBUTE);
      return false;
    } finally {
      window.setTimeout(() => {
        submitButton.remove();
        form.removeAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_SUBMITTING_ATTRIBUTE);
      }, 1000);
    }

    return true;
  }

  function bindGitHubLegacyAssigneeFallbackSaveOnClose(inputOrItem) {
    const input = isGitHubLegacyAssigneeFilterInput(inputOrItem)
      ? inputOrItem
      : getGitHubLegacyAssigneeFallbackInput(inputOrItem);
    const menu = getGitHubLegacyAssigneeMenu(input || inputOrItem);
    const details = menu?.closest?.("details");
    if (!input || !details || githubLegacyAssigneeFallbackSaveBound.has(details)) return;

    githubLegacyAssigneeFallbackSaveBound.add(details);
    details.addEventListener("toggle", () => {
      if (details.open) return;

      submitGitHubLegacyAssigneeFallbackForm(input, "details close");
    });
  }

  function getGitHubLegacyAssigneeFallbackItemFromEvent(event) {
    return event.target?.closest?.(`[${GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE}="true"]`);
  }

  function activateGitHubLegacyAssigneeFallbackItem(item, event, reason = "click") {
    if (!item) return;

    event?.preventDefault?.();
    event?.stopPropagation?.();
    event?.stopImmediatePropagation?.();

    const now = Date.now();
    const lastActivation = githubLegacyAssigneeFallbackActivationState.get(item);
    if (
      lastActivation &&
      now - lastActivation.time < 350 &&
      (
        reason === "click" ||
        lastActivation.reason === reason
      )
    ) {
      return;
    }
    githubLegacyAssigneeFallbackActivationState.set(item, {
      time: now,
      reason,
    });

    const selected = item.getAttribute("aria-checked") !== "true";
    setGitHubLegacyAssigneeItemSelected(item, selected, { dispatch: true });
  }

  function bindGitHubLegacyAssigneeFallbackContainerEvents(container) {
    if (!container || githubLegacyAssigneeFallbackContainers.has(container)) return;

    githubLegacyAssigneeFallbackContainers.add(container);
    const handlePointerEvent = event => {
      const item = getGitHubLegacyAssigneeFallbackItemFromEvent(event);
      if (!item || !container.contains(item)) return;

      activateGitHubLegacyAssigneeFallbackItem(item, event, event.type);
    };

    container.addEventListener("mousedown", handlePointerEvent, true);
    container.addEventListener("click", handlePointerEvent, true);
    container.addEventListener("keydown", event => {
      if (event.key !== " " && event.key !== "Enter") return;

      const item = getGitHubLegacyAssigneeFallbackItemFromEvent(event);
      if (!item || !container.contains(item)) return;

      activateGitHubLegacyAssigneeFallbackItem(item, event, "keydown");
    }, true);
  }

  function bindGitHubLegacyAssigneeFallbackItemEvents(item) {
    if (!item || item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_BOUND_ATTRIBUTE) === "true") return;

    item.setAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_BOUND_ATTRIBUTE, "true");

    item.addEventListener("mousedown", event => activateGitHubLegacyAssigneeFallbackItem(item, event, "mousedown"), true);
    item.addEventListener("click", event => activateGitHubLegacyAssigneeFallbackItem(item, event, "click"), true);
    item.addEventListener("keydown", event => {
      if (event.key === " " || event.key === "Enter") {
        activateGitHubLegacyAssigneeFallbackItem(item, event, "keydown");
      }
    }, true);
  }

  function fillGitHubLegacyAssigneeFallbackItem(item, user) {
    const selected = item.isConnected &&
      item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true"
      ? getGitHubLegacyAssigneeItemCheckbox(item)?.checked ||
        item.getAttribute("aria-checked") === "true"
      : user.selected;

    item.setAttribute("role", "menuitemcheckbox");
    item.setAttribute("aria-checked", selected ? "true" : "false");
    if (!item.hasAttribute("tabindex")) {
      item.setAttribute("tabindex", "0");
    }

    let checkbox = item.querySelector('input[type="checkbox"][name*="assignee"]') ||
      item.querySelector('input[type="checkbox"]');
    if (!checkbox) {
      checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.style.display = "none";
      item.insertBefore(checkbox, item.firstChild);
    }
    checkbox.name = "issue[user_assignee_ids][]";
    checkbox.value = user.id;

    const username = item.querySelector(".js-username");
    if (username) {
      username.textContent = user.login;
    }

    const description = item.querySelector(".js-description");
    if (description) {
      description.textContent = user.name;
    }

    const avatar = item.querySelector(".js-avatar, img");
    if (avatar) {
      if (user.avatar) {
        avatar.src = user.avatar;
      }
      avatar.alt = `@${user.login}`;
      avatar.width = avatar.width || 20;
      avatar.height = avatar.height || 20;
      const classNames = new Set([
        "avatar-small",
        "mr-1",
        "js-avatar",
        ...user.className.split(/\s+/).filter(Boolean),
      ]);
      avatar.className = Array.from(classNames).join(" ");
    }

    item.setAttribute("data-lark-assignee-login", user.login);
    item.setAttribute("data-lark-assignee-user-id", user.id);
    setGitHubLegacyAssigneeItemSelected(item, selected);
    if (item.getAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true") {
      bindGitHubLegacyAssigneeFallbackSaveOnClose(item);
      bindGitHubLegacyAssigneeFallbackContainerEvents(item.closest("[data-filterable-for]"));
      bindGitHubLegacyAssigneeFallbackItemEvents(item);
    }
    enhanceGitHubLegacyAssigneeItem(item);
    return item;
  }

  function getGitHubLegacyAssigneeFallbackInsertAnchor(container) {
    const template = container?.querySelector?.("template");
    let anchor = template ? template.nextSibling : container?.firstChild;

    while (
      anchor &&
      (
        (anchor.nodeType === Node.TEXT_NODE && !anchor.textContent.trim()) ||
        (
          anchor.nodeType === Node.ELEMENT_NODE &&
          (
            anchor.getAttribute?.(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE) === "true" ||
            anchor.getAttribute?.(GITHUB_LEGACY_ALIAS_MATCH_ATTRIBUTE) === "true"
          )
        )
      )
    ) {
      anchor = anchor.nextSibling;
    }

    return anchor || null;
  }

  function insertGitHubLegacyAssigneeFallbackUsers(input, users) {
    const menu = getGitHubLegacyAssigneeMenu(input);
    const container = getGitHubLegacyUserPickerFilterContainer(input);
    if (!isGitHubLegacyIssueAssigneeMenu(menu) || !container || !users?.length) return false;

    const fragment = document.createDocumentFragment();
    const seenLogins = new Set();
    users.forEach(user => {
      const normalizedLogin = normalizeGitHubAliasSearchText(user.login);
      if (!normalizedLogin || seenLogins.has(normalizedLogin)) return;

      seenLogins.add(normalizedLogin);
      let item = findGitHubLegacyAssigneeItemByLogin(menu, user.login, { includeFallback: false }) ||
        findGitHubLegacyAssigneeItemByLogin(menu, user.login);
      if (!item) {
        item = createGitHubLegacyAssigneeFallbackItem(container);
        item.setAttribute(GITHUB_LEGACY_ASSIGNEE_FALLBACK_ATTRIBUTE, "true");
      }

      removeDuplicateGitHubLegacyAssigneeFallbackItems(menu, user.login, item);
      fillGitHubLegacyAssigneeFallbackItem(item, user);
      showGitHubLegacyAssigneeItem(item);
      fragment.appendChild(item);
    });

    if (fragment.childNodes.length === 0) return false;

    const anchor = getGitHubLegacyAssigneeFallbackInsertAnchor(container);
    if (!insertGitHubLegacyFragment(container, fragment, anchor)) return false;
    container.classList.remove("filterable-empty");
    setGitHubLegacyAssigneeNoResultsHidden(menu, true);
    return true;
  }

  function applyGitHubLegacyIssueAssigneeFallback(input) {
    const menu = getGitHubLegacyAssigneeMenu(input);
    if (!isGitHubLegacyIssueAssigneeMenu(menu)) return;

    const normalizedQuery = normalizeGitHubAliasSearchText(input.value || "");
    if (!normalizedQuery) {
      githubLegacyAssigneeFallbackState.delete(input);
      removeGitHubLegacyAssigneeFallbackItems(input);
      clearGitHubLegacyUserPickerAliasMatches(input, { restore: true });
      setGitHubLegacyAssigneeNoResultsHidden(menu, false);
      return;
    }

    const localMatchedItems = getGitHubLegacyIssueAssigneeLocalMatches(input, normalizedQuery);
    const hasLocalMatches = localMatchedItems.length > 0;
    if (hasLocalMatches) {
      if (!showGitHubLegacyAssigneeItemsAtTop(input, localMatchedItems)) {
        localMatchedItems.forEach(showGitHubLegacyAssigneeItem);
      }
      setGitHubLegacyAssigneeNoResultsHidden(menu, true);
    } else {
      clearGitHubLegacyUserPickerAliasMatches(input);
    }

    const logins = getGitHubLegacyAssigneeFallbackLogins(input);
    if (logins.length === 0) {
      githubLegacyAssigneeFallbackState.delete(input);
      removeGitHubLegacyAssigneeFallbackItems(input);
      setGitHubLegacyAssigneeNoResultsHidden(menu, hasLocalMatches);
      return;
    }

    const key = `${input.value || ""}\n${logins.join("\n")}`;
    const currentState = githubLegacyAssigneeFallbackState.get(input);
    if (currentState?.key === key) {
      if (currentState.users?.length) {
        insertGitHubLegacyAssigneeFallbackUsers(input, currentState.users);
      }
      if (hasLocalMatches || currentState.users?.length) {
        setGitHubLegacyAssigneeNoResultsHidden(menu, true);
      }
      return;
    }

    removeGitHubLegacyAssigneeFallbackItems(input);
    const nextState = {
      key,
      users: [],
      promise: null,
    };
    githubLegacyAssigneeFallbackState.set(input, nextState);

    nextState.promise = Promise.all(
      logins.map(login => fetchGitHubLegacyAssigneeUsers(input, login).catch(() => []))
    ).then(results => {
      if (!input.isConnected || githubLegacyAssigneeFallbackState.get(input) !== nextState) return;

      const usersByLogin = new Map();
      results.flat().forEach(user => {
        const normalizedLogin = normalizeGitHubAliasSearchText(user.login);
        if (normalizedLogin && !usersByLogin.has(normalizedLogin)) {
          usersByLogin.set(normalizedLogin, user);
        }
      });

      nextState.users = Array.from(usersByLogin.values());
      if (nextState.users.length > 0) {
        insertGitHubLegacyAssigneeFallbackUsers(input, nextState.users);
      }
    });
  }

  function getGitHubAssigneeItemAttribute(item, attributeNames) {
    if (!item) return "";

    const elements = [item, ...Array.from(item.querySelectorAll?.("*") || [])];
    for (const element of elements) {
      for (const attributeName of attributeNames) {
        const value = element.getAttribute?.(attributeName);
        if (value) return value;
      }
    }

    return "";
  }

  function getGitHubAssigneeActorFromItem(item, fallbackLogin = "") {
    if (!item) return null;

    const login = getGitHubAssigneeItemLogin(item) || fallbackLogin;
    const id = getGitHubAssigneeItemAttribute(item, [
      "data-lark-assignee-actor-id",
      "data-node-id",
      "data-assignee-id",
      "data-user-id",
    ]);
    const avatarUrl = item.querySelector?.('img[data-testid="github-avatar"], img')?.src || "";
    const name = getGitHubAssigneeItemNativeName(item) || getGitHubAssigneeItemDescription(item);
    const actor = normalizeGitHubAssigneeActor({
      id,
      login,
      name,
      avatarUrl,
      profileResourcePath: login ? `/${login}` : "",
    }, fallbackLogin);

    return actor?.id ? cacheGitHubAssigneeActor(actor) : actor;
  }

  function getGitHubAssigneePickerRoot(picker) {
    return picker?.querySelector?.(
      '[data-testid="item-picker-root"]:not(.github-assignee-alias-list), [data-component="ActionList"][role="listbox"]:not(.github-assignee-alias-list)'
    ) || null;
  }

  function getGitHubAssigneePickerContainer(picker) {
    return (
      picker?.querySelector?.('[class*="FilteredActionList-Container"], [class*="FilteredActionList-module__Container"]') ||
      getGitHubAssigneePickerRoot(picker)?.parentElement ||
      null
    );
  }

  function getOrCreateGitHubAssigneeAliasListRoot(picker) {
    if (!picker) return null;

    const nativeRoot = getGitHubAssigneePickerRoot(picker);
    const host = nativeRoot?.parentElement || getGitHubAssigneePickerContainer(picker);
    if (!host) return null;

    let listRoot = picker.querySelector(".github-assignee-alias-list");
    if (!listRoot) {
      listRoot = document.createElement("ul");
      listRoot.setAttribute("role", "listbox");
      listRoot.setAttribute("data-component", "ActionList");
      listRoot.setAttribute("aria-label", "User results");
    }
    listRoot.setAttribute("aria-multiselectable", isGitHubMultiSelectUserPicker(picker) ? "true" : "false");

    const nativeClassName = (nativeRoot?.className || "").trim();
    const nextClassName = nativeClassName
      ? `github-assignee-alias-list ${nativeClassName}`
      : "github-assignee-alias-list prc-ActionList-ActionList-rPFF2 prc-FilteredActionList-ActionList-3-Bxb";
    if (listRoot.className !== nextClassName) {
      listRoot.className = nextClassName;
    }

    const anchor = nativeRoot && nativeRoot.parentElement === host
      ? nativeRoot
      : host.firstElementChild;
    if (listRoot.parentElement !== host || (anchor && listRoot !== anchor && listRoot.nextSibling !== anchor)) {
      host.insertBefore(listRoot, anchor);
    }

    return listRoot;
  }

  function removeGitHubAssigneeAliasResults(picker) {
    picker?.querySelectorAll?.(".github-assignee-alias-result").forEach(item => {
      item.remove();
    });
    picker?.querySelectorAll?.(".github-assignee-alias-list").forEach(listRoot => {
      if (listRoot.children.length === 0) {
        listRoot.remove();
      }
    });
  }

  function resetGitHubAssigneeDuplicateItems(picker) {
    picker?.querySelectorAll?.('[data-lark-assignee-alias-duplicate="true"]').forEach(item => {
      item.removeAttribute("data-lark-assignee-alias-duplicate");
      item.style.display = "";
    });
  }

  function resetGitHubAssigneeEmptyState(picker) {
    picker?.querySelectorAll?.('[data-lark-assignee-empty-hidden="true"]').forEach(node => {
      node.removeAttribute("data-lark-assignee-empty-hidden");
      node.style.display = "";
    });
  }

  function isGitHubPickerEmptyStateElement(element) {
    if (!element || element.matches?.('[data-component="ActionList"], .github-assignee-alias-list')) {
      return false;
    }

    const text = (element.textContent || "").trim();
    return (
      /\bno\s+(?:assignees|authors|reviewers|users|items|results)\b/i.test(text) ||
      text.includes("match your search") ||
      text.includes("Try searching for a different name for results")
    );
  }

  function hideGitHubAssigneeEmptyState(picker) {
    const container = getGitHubAssigneePickerContainer(picker);
    if (!container) return;

    Array.from(container.children).forEach(child => {
      if (isGitHubPickerEmptyStateElement(child)) {
        child.setAttribute("data-lark-assignee-empty-hidden", "true");
        child.style.display = "none";
      }
    });
  }

  function parseGitHubSyntheticFilterByUserLogin(item) {
    if (!item) return "";

    const rawLabel = getGitHubAssigneeItemLogin(item);
    const prefixMatch = rawLabel.match(/^(?:author|assignee|review-requested|reviewed-by):(.+)$/i);
    if (!prefixMatch) return "";

    const description = getGitHubAssigneeItemDescription(item).toLowerCase();
    if (description && description !== "filter by user") return "";

    return prefixMatch[1].trim().replace(/^@/, "");
  }

  function isGitHubSyntheticFilterByUserOption(item) {
    if (Boolean(parseGitHubSyntheticFilterByUserLogin(item))) {
      return true;
    }

    return getGitHubAssigneeItemDescription(item).toLowerCase() === "filter by user";
  }

  function findSyntheticGitHubFilterByUserItemByLogin(picker, login) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!normalizedLogin) return null;

    return collectGitHubAssigneePickerItems(picker).find(item => {
      return normalizeGitHubAliasSearchText(parseGitHubSyntheticFilterByUserLogin(item)) === normalizedLogin;
    }) || null;
  }

  function findNativeGitHubAssigneeItemByLogin(picker, login) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!normalizedLogin) return null;

    return collectGitHubAssigneePickerItems(picker).find(item => {
      if (isGitHubSyntheticFilterByUserOption(item)) return false;
      return normalizeGitHubAliasSearchText(getGitHubAssigneeItemLogin(item)) === normalizedLogin;
    }) || null;
  }

  function getGitHubAssigneeAliasResultFromEvent(event) {
    return event.target?.closest?.(".github-assignee-alias-result") || null;
  }

  function bindGitHubAssigneeAliasPickerEvents(picker) {
    if (!picker || githubAssigneeAliasPickerEvents.has(picker)) return;

    githubAssigneeAliasPickerEvents.add(picker);
    picker.addEventListener("mousedown", event => {
      const item = getGitHubAssigneeAliasResultFromEvent(event);
      if (!item) return;

      event.preventDefault();
      event.stopPropagation();
    }, true);
    picker.addEventListener("click", event => {
      const item = getGitHubAssigneeAliasResultFromEvent(event);
      if (!item) return;

      event.preventDefault();
      event.stopPropagation();
      activateGitHubAssigneeAliasResult(item);
    }, true);
  }

  function getGitHubAssigneeAliasSelectionState(picker) {
    if (!picker) return null;

    const context = getGitHubAssignableContext();
    const issueKey = buildGitHubAssigneeIssueKey(context);
    let state = githubAssigneeAliasSelectionState.get(picker);
    if (!state || state.issueKey !== issueKey) {
      const baseActors = createGitHubAssigneeActorMap(context?.assignedActors || []);
      state = {
        issueKey,
        issueId: context?.issueId || "",
        baseActors,
        selectedActors: new Map(baseActors),
        resolvingActors: new Map(),
        dirty: false,
        saving: null,
      };
      githubAssigneeAliasSelectionState.set(picker, state);
    }

    return state;
  }

  function getGitHubUrlQueryAssigneeLogins() {
    try {
      const searchQuery = new URLSearchParams(window.location.search).get("q") || "";
      if (!searchQuery) return [];

      return Array.from(searchQuery.matchAll(/(?:^|\s)assignee:([^\s]+)/gi))
        .flatMap(match => String(match[1] || "").split(","))
        .map(token => normalizeGitHubAliasSearchText(token.replace(/^["']|["']$/g, "")))
        .filter(Boolean);
    } catch (error) {
      return [];
    }
  }

  function getGitHubUrlQueryAuthorLogins() {
    const logins = [];
    try {
      const searchQuery = new URLSearchParams(window.location.search).get("q") || "";
      if (searchQuery) {
        Array.from(searchQuery.matchAll(/(?:^|\s)author:([^\s]+)/gi)).forEach(match => {
          String(match[1] || "").split(",").forEach(token => {
            const normalized = normalizeGitHubAliasSearchText(token.replace(/^["']|["']$/g, ""));
            if (normalized) {
              logins.push(normalized);
            }
          });
        });
      }

      const pathSegments = window.location.pathname.split("/").filter(Boolean);
      if (pathSegments.length === 4 && pathSegments[2] === "pulls") {
        const normalizedPathAuthor = normalizeGitHubAliasSearchText(decodeURIComponent(pathSegments[3] || ""));
        if (normalizedPathAuthor) {
          logins.push(normalizedPathAuthor);
        }
      }
    } catch (error) {
      return logins;
    }

    return logins;
  }

  function getGitHubSidebarAssigneeLogins() {
    const sections = new Set();
    const issueSection = document.querySelector('[data-testid="sidebar-assignees-section"]');
    if (issueSection) {
      sections.add(issueSection);
    }
    document.querySelectorAll('button[aria-label="Manage assignees"], button[aria-label="Edit Assignees"]').forEach(button => {
      const container = button.closest('section, [class*="SidebarSection"], [data-testid*="assignees" i]') || button.parentElement?.parentElement;
      if (container) {
        sections.add(container);
      }
    });
    if (sections.size === 0) return [];

    const logins = [];
    sections.forEach(section => {
      Array.from(section.querySelectorAll('a[href^="https://github.com/"], a[href^="/"]')).forEach(link => {
        try {
          const url = new URL(link.getAttribute("href") || "", window.location.origin);
          if (url.hostname !== "github.com") return;
          const parts = url.pathname.split("/").filter(Boolean);
          if (parts.length !== 1) return;
          const normalized = normalizeGitHubAliasSearchText(parts[0]);
          if (normalized) {
            logins.push(normalized);
          }
        } catch (error) {
          // ignore malformed href
        }
      });
    });

    return logins;
  }

  function recordGitHubPickerNativeItemSelection(item) {
    if (!item || isGitHubSyntheticFilterByUserOption(item)) return;

    const picker = item.closest?.('[data-testid="filtered-action-list"]');
    if (!picker) return;

    const normalizedLogin = normalizeGitHubAliasSearchText(getGitHubAssigneeItemLogin(item));
    if (!normalizedLogin) return;

    let sessionSelections = githubAssigneePickerSessionSelections.get(picker);
    if (!sessionSelections) {
      sessionSelections = new Map();
      githubAssigneePickerSessionSelections.set(picker, sessionSelections);
    }
    sessionSelections.set(
      normalizedLogin,
      item.getAttribute("aria-selected") === "true" || item.getAttribute("aria-checked") === "true"
    );
  }

  function getGitHubSidebarPendingReviewerLogins() {
    const sections = new Set();
    document.querySelectorAll('section[aria-label="Reviewers"], [data-testid="sidebar-reviewers-section"]').forEach(section => {
      sections.add(section);
    });
    document.querySelectorAll('button[aria-label="Manage reviewers"], button[aria-label="Edit Reviewers"]').forEach(button => {
      const container = button.closest('section, [class*="SidebarSection"], [data-testid*="reviewers" i]') || button.parentElement?.parentElement;
      if (container) {
        sections.add(container);
      }
    });
    if (sections.size === 0) return [];

    const logins = [];
    sections.forEach(section => {
      Array.from(section.querySelectorAll('a[href^="https://github.com/"], a[href^="/"]')).forEach(link => {
        const row = link.closest('[class*="reviewerRow"]');
        if (row && (row.matches('[class*="requestRow"]') || !row.querySelector(".octicon-dot-fill"))) {
          return;
        }
        try {
          const url = new URL(link.getAttribute("href") || "", window.location.origin);
          if (url.hostname !== "github.com") return;
          const parts = url.pathname.split("/").filter(Boolean);
          if (parts.length !== 1) return;
          const normalized = normalizeGitHubAliasSearchText(parts[0]);
          if (normalized) {
            logins.push(normalized);
          }
        } catch (error) {
          // ignore malformed href
        }
      });
    });

    return logins;
  }

  function isGitHubAssigneeAliasSelected(picker, login) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!normalizedLogin) return false;

    const nativeItem = findNativeGitHubAssigneeItemByLogin(picker, login);
    if (nativeItem) {
      return nativeItem.getAttribute("aria-selected") === "true" || nativeItem.getAttribute("aria-checked") === "true";
    }

    const sessionSelections = picker ? githubAssigneePickerSessionSelections.get(picker) : null;
    if (sessionSelections?.has(normalizedLogin)) {
      return sessionSelections.get(normalizedLogin) === true;
    }

    if (isGitHubAuthorPicker(picker)) {
      return getGitHubUrlQueryAuthorLogins().includes(normalizedLogin);
    }

    if (isGitHubReviewerPicker(picker)) {
      return getGitHubSidebarPendingReviewerLogins().includes(normalizedLogin);
    }

    const state = getGitHubAssigneeAliasSelectionState(picker);
    if (state?.selectedActors.has(normalizedLogin)) {
      return true;
    }

    if (getGitHubSidebarAssigneeLogins().includes(normalizedLogin)) {
      return true;
    }

    return getGitHubUrlQueryAssigneeLogins().includes(normalizedLogin);
  }

  function createGitHubSingleSelectCheckmarkSvg() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "octicon octicon-check prc-ActionList-SingleSelectCheckmark-zMd8d");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "currentColor");
    svg.style.display = "inline-block";
    svg.style.overflow = "visible";
    svg.style.verticalAlign = "text-bottom";

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute(
      "d",
      "M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"
    );
    svg.appendChild(path);
    return svg;
  }

  function syncGitHubAliasItemSelectionVisual(item, picker, isSelected) {
    const selection = item?.querySelector?.('[data-component="ActionList.Selection"]');
    if (!selection) return;

    if (isGitHubMultiSelectUserPicker(picker)) {
      if (!selection.querySelector(".prc-ActionList-MultiSelectCheckbox-2OqxZ")) {
        selection.replaceChildren();
        const checkbox = document.createElement("div");
        checkbox.className = "prc-ActionList-MultiSelectCheckbox-2OqxZ";
        selection.appendChild(checkbox);
      }
      return;
    }

    const existingCheckmark = selection.querySelector(".prc-ActionList-SingleSelectCheckmark-zMd8d");
    const existingCheckbox = selection.querySelector(".prc-ActionList-MultiSelectCheckbox-2OqxZ");
    if (existingCheckbox) {
      existingCheckbox.remove();
    }

    if (isSelected) {
      if (!existingCheckmark) {
        selection.replaceChildren(createGitHubSingleSelectCheckmarkSvg());
      }
    } else if (selection.childNodes.length > 0) {
      selection.replaceChildren();
    }
  }

  function syncGitHubAssigneeAliasResultSelection(picker) {
    if (!picker) return;

    picker.querySelectorAll?.(".github-assignee-alias-result").forEach(item => {
      const login = item.getAttribute("data-lark-assignee-login") || "";
      const isSelected = isGitHubAssigneeAliasSelected(picker, login);
      const nextSelected = isSelected ? "true" : "false";
      if (item.getAttribute("aria-selected") !== nextSelected) {
        item.setAttribute("aria-selected", nextSelected);
      }
      syncGitHubAliasItemSelectionVisual(item, picker, isSelected);
    });
  }

  function getGitHubGraphQLHeaders() {
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "GitHub-Verified-Fetch": "true",
      "X-Requested-With": "XMLHttpRequest",
    };

    const fetchNonce = getGitHubFetchNonce();
    if (fetchNonce) {
      headers["X-Fetch-Nonce"] = fetchNonce;
    }

    const clientVersion = getGitHubClientVersion();
    if (clientVersion) {
      headers["X-GitHub-Client-Version"] = clientVersion;
    }

    return headers;
  }

  function setGitHubFilterInputValue(input, nextValue) {
    if (!input) return false;

    if (document.activeElement !== input) {
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus?.();
      }
    }

    githubAssigneeProgrammaticInputValues.set(input, nextValue);
    input.setAttribute(GITHUB_ASSIGNEE_PENDING_FILTER_VALUE_ATTR, nextValue);
    input.removeAttribute(GITHUB_ASSIGNEE_SYNCED_FILTER_VALUE_ATTR);

    try {
      input.dispatchEvent(new Event(GITHUB_ASSIGNEE_SYNC_FILTER_INPUT_EVENT, {
        bubbles: true,
      }));
    } catch (error) {
      // Fall back to direct value assignment below.
    }

    const syncedByMainWorld = input.getAttribute(GITHUB_ASSIGNEE_SYNCED_FILTER_VALUE_ATTR) === "1";
    input.removeAttribute(GITHUB_ASSIGNEE_PENDING_FILTER_VALUE_ATTR);
    input.removeAttribute(GITHUB_ASSIGNEE_SYNCED_FILTER_VALUE_ATTR);

    if (syncedByMainWorld) {
      githubAssigneeProgrammaticInputValues.delete(input);
      return true;
    }

    const previousValue = input.value;
    const prototype = Object.getPrototypeOf(input);
    const prototypeSetter =
      Object.getOwnPropertyDescriptor(prototype, "value")?.set ||
      Object.getOwnPropertyDescriptor(window.HTMLInputElement?.prototype || {}, "value")?.set;

    if (prototypeSetter) {
      prototypeSetter.call(input, nextValue);
    } else {
      input.value = nextValue;
    }

    input._valueTracker?.setValue?.(previousValue);

    try {
      const InputEventCtor = window.InputEvent || InputEvent;
      input.dispatchEvent(new InputEventCtor("input", {
        bubbles: true,
        cancelable: false,
        composed: true,
        data: nextValue,
        inputType: "insertText",
      }));
    } catch (error) {
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    githubAssigneeProgrammaticInputValues.delete(input);
    return true;
  }

  function isGitHubAssigneePickerLoading(picker) {
    if (!picker) return false;
    if (picker.querySelector('[aria-busy="true"]:not(.github-assignee-alias-result), [data-component="Spinner"], [class*="SpinnerVisible"], svg[class*="Spinner"], [data-testid*="loading" i]')) {
      return true;
    }

    return /\bLoading\b/i.test(picker.textContent || "");
  }

  function isGitHubAssigneeLoginFetchAlreadyInFlight(picker, input, login) {
    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    if (!normalizedLogin || !input) return false;

    const currentQuery = input.value || "";
    if (normalizeGitHubAliasSearchText(resolveGitHubAssigneeLogin(currentQuery)) !== normalizedLogin) {
      return false;
    }

    const script = document.getElementById(GITHUB_ASSIGNEE_ALIAS_MAP_SCRIPT_ID);
    const lastRewrittenLogin = normalizeGitHubAliasSearchText(script?.getAttribute("data-last-rewritten-login") || "");
    const lastRewrittenAt = Number(script?.getAttribute("data-last-rewritten-at") || 0);
    if (!lastRewrittenLogin || lastRewrittenLogin !== normalizedLogin || !Number.isFinite(lastRewrittenAt)) {
      return false;
    }

    const ageMs = Date.now() - lastRewrittenAt;
    if (ageMs < 0 || ageMs > 8000) {
      return false;
    }

    return ageMs < 1500 || isGitHubAssigneePickerLoading(picker);
  }

  function dispatchGitHubNativeAssigneeClick(nativeItem) {
    if (!nativeItem) return false;

    if (nativeItem.getAttribute("data-lark-assignee-alias-duplicate") === "true") {
      nativeItem.removeAttribute("data-lark-assignee-alias-duplicate");
      nativeItem.style.display = "";
    }

    const MouseEventCtor = window.MouseEvent || MouseEvent;
    ["mousedown", "mouseup", "click"].forEach(eventName => {
      nativeItem.dispatchEvent(new MouseEventCtor(eventName, {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
      }));
    });

    return true;
  }

  function waitForNativeGitHubAssigneeItemByLogin(picker, login, options = {}) {
    const {
      timeout = GITHUB_ASSIGNEE_NATIVE_ITEM_WAIT_TIMEOUT,
      isCancelled = () => false,
    } = typeof options === "number" ? { timeout: options } : options;

    const nativeItem = findNativeGitHubAssigneeItemByLogin(picker, login);
    if (nativeItem) return Promise.resolve(nativeItem);
    if (!picker || isCancelled()) return Promise.resolve(null);

    return new Promise(resolve => {
      let settled = false;
      let sawLoading = isGitHubAssigneePickerLoading(picker);
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(syntheticFallbackTimer);
        observer.disconnect();
        resolve(result);
      };

      const timer = setTimeout(() => {
        if (isCancelled()) {
          finish(null);
          return;
        }
        finish(
          findNativeGitHubAssigneeItemByLogin(picker, login) ||
          findSyntheticGitHubFilterByUserItemByLogin(picker, login)
        );
      }, timeout);

      const syntheticFallbackTimer = setTimeout(() => {
        if (isCancelled()) {
          finish(null);
          return;
        }
        if (isGitHubAssigneePickerLoading(picker)) {
          sawLoading = true;
          return;
        }
        const realItem = findNativeGitHubAssigneeItemByLogin(picker, login);
        if (realItem) {
          finish(realItem);
          return;
        }
        const syntheticItem = findSyntheticGitHubFilterByUserItemByLogin(picker, login);
        if (syntheticItem) {
          finish(syntheticItem);
        }
      }, 1200);

      const observer = new MutationObserver(() => {
        if (isCancelled()) {
          finish(null);
          return;
        }

        const nextItem = findNativeGitHubAssigneeItemByLogin(picker, login);
        if (nextItem) {
          finish(nextItem);
          return;
        }

        const currentlyLoading = isGitHubAssigneePickerLoading(picker);
        if (currentlyLoading) {
          sawLoading = true;
          return;
        }

        if (sawLoading) {
          const syntheticItem = findSyntheticGitHubFilterByUserItemByLogin(picker, login);
          if (syntheticItem) {
            finish(syntheticItem);
          }
        }
      });

      observer.observe(picker, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
  }

  async function activateNativeGitHubAssigneeAliasResult(item, picker, login) {
    if (!picker || !login) return "failed";

    const immediateNativeItem = findNativeGitHubAssigneeItemByLogin(picker, login);
    if (immediateNativeItem) {
      githubAssigneePendingActivation.delete(picker);
      item?.removeAttribute?.("aria-busy");
      const activated = dispatchGitHubNativeAssigneeClick(immediateNativeItem);
      if (activated) {
        setTimeout(() => {
          syncGitHubAssigneeAliasResultSelection(picker);
        }, 50);
      }
      return activated ? "activated" : "failed";
    }

    const normalizedLogin = normalizeGitHubAliasSearchText(login);
    const currentActivation = githubAssigneePendingActivation.get(picker);
    if (currentActivation && currentActivation.normalizedLogin === normalizedLogin) {
      return "pending";
    }

    const activation = {
      id: ++githubAssigneeActivationSeq,
      login,
      normalizedLogin,
    };
    githubAssigneePendingActivation.set(picker, activation);
    item?.setAttribute?.("aria-busy", "true");
    item?.removeAttribute?.("data-lark-assignee-error");
    item?.removeAttribute?.("title");

    const input = picker.querySelector(GITHUB_USER_FILTER_INPUT_SELECTOR);
    let fallbackInputTimer = null;
    if (input) {
      if (!isGitHubAssigneeLoginFetchAlreadyInFlight(picker, input, login)) {
        setGitHubFilterInputValue(input, login);
      } else if (normalizeGitHubAliasSearchText(input.value) !== normalizedLogin) {
        fallbackInputTimer = setTimeout(() => {
          fallbackInputTimer = null;
          if (
            picker.isConnected &&
            githubAssigneePendingActivation.get(picker)?.id === activation.id &&
            !findNativeGitHubAssigneeItemByLogin(picker, login) &&
            !isGitHubAssigneePickerLoading(picker)
          ) {
            setGitHubFilterInputValue(input, login);
          }
        }, 2500);
      }
    }

    const isCancelled = () => (
      !picker.isConnected ||
      githubAssigneePendingActivation.get(picker)?.id !== activation.id
    );

    const nativeItem = await waitForNativeGitHubAssigneeItemByLogin(picker, login, {
      timeout: GITHUB_ASSIGNEE_NATIVE_ITEM_WAIT_TIMEOUT,
      isCancelled,
    });
    if (fallbackInputTimer) {
      clearTimeout(fallbackInputTimer);
    }

    if (isCancelled()) {
      item?.removeAttribute?.("aria-busy");
      return "cancelled";
    }

    githubAssigneePendingActivation.delete(picker);
    item?.removeAttribute?.("aria-busy");
    if (!nativeItem) {
      return "failed";
    }

    resetGitHubAssigneeDuplicateItems(picker);
    removeGitHubAssigneeAliasResults(picker);
    resetGitHubAssigneeEmptyState(picker);
    enhanceGitHubAssigneePickerItem(nativeItem);

    const activated = dispatchGitHubNativeAssigneeClick(nativeItem);
    if (activated) {
      setTimeout(() => {
        syncGitHubAssigneeAliasResultSelection(picker);
      }, 50);
    }

    return activated ? "activated" : "failed";
  }

  async function activateGitHubAssigneeAliasResult(item) {
    const login = item?.getAttribute?.("data-lark-assignee-login") || "";
    if (!login) return;

    const picker = item.closest('[data-testid="filtered-action-list"]');
    const status = await activateNativeGitHubAssigneeAliasResult(item, picker, login);
    if (status === "activated" || status === "pending" || status === "cancelled") {
      item.removeAttribute("data-lark-assignee-error");
      item.removeAttribute("title");
      return;
    }

    const pickerLabel = isGitHubAuthorPicker(picker)
      ? "author"
      : isGitHubReviewerPicker(picker)
        ? "reviewer"
        : "assignee";
    item.setAttribute("data-lark-assignee-error", "true");
    item.setAttribute("title", `未找到 GitHub 原生 ${pickerLabel} 结果，无法复用原生选择`);
    console.warn(`[GitHub Handler] 未找到 GitHub 原生 ${pickerLabel} 结果，无法复用原生选择:`, login);
  }

  function buildGitHubAssigneeAliasDescription(userInfo, fallbackDescription = "") {
    const displayName = buildGitHubAssigneeAliasDisplayText(userInfo);
    const description = (fallbackDescription || "").trim();

    if (!displayName) return description;
    if (!description) return displayName;
    if (normalizeGitHubAliasSearchText(description) === normalizeGitHubAliasSearchText(displayName)) {
      return description;
    }

    return `${description} (${displayName})`;
  }

  function getGitHubAliasResultItemClassName(picker, nativeItem = null) {
    const sampleNativeItem = nativeItem ||
      collectGitHubAssigneePickerItems(picker).find(item => !isGitHubSyntheticFilterByUserOption(item)) ||
      collectGitHubAssigneePickerItems(picker)[0] ||
      null;
    const liveNativeClassName = (sampleNativeItem?.className || "").trim();
    if (liveNativeClassName && picker) {
      picker.setAttribute("data-lark-native-item-class", liveNativeClassName);
    }

    const cachedNativeClassName = liveNativeClassName ||
      (picker?.getAttribute?.("data-lark-native-item-class") || "").trim();

    return cachedNativeClassName
      ? `github-assignee-alias-result ${cachedNativeClassName}`
      : "github-assignee-alias-result prc-ActionList-ActionListItem-So4vC AssigneePickerBase-module__Item__krJon";
  }

  function getGitHubAliasResultFallbackDescription(match, nativeItem = null, picker = null) {
    const nativeName = getGitHubAssigneeItemNativeName(nativeItem);
    if (nativeName) return nativeName;

    if (!isGitHubReviewerPicker(picker)) {
      const nativeDescription = getGitHubAssigneeItemDescription(nativeItem);
      if (nativeDescription) return nativeDescription;
    }

    return match?.login || "";
  }

  function createGitHubAssigneeAliasResult(match, nativeItem = null, picker = null) {
    const item = document.createElement("li");
    const isSelected = nativeItem?.getAttribute("aria-selected") === "true";
    item.tabIndex = -1;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", isSelected ? "true" : "false");
    item.setAttribute("data-component", "ActionList.Item");
    item.setAttribute("data-lark-assignee-login", match.login);
    if (match.actor?.id) {
      item.setAttribute("data-lark-assignee-actor-id", match.actor.id);
    }
    item.className = getGitHubAliasResultItemClassName(picker, nativeItem);

    const content = document.createElement("div");
    content.className = "prc-ActionList-ActionListContent-KBb8-";
    content.setAttribute("data-size", "medium");

    const spacer = document.createElement("span");
    spacer.className = "prc-ActionList-Spacer-4tR2m";
    content.appendChild(spacer);

    const selection = document.createElement("span");
    selection.className = "prc-ActionList-LeadingAction-hbWbh prc-ActionList-VisualWrap-bdCsS";
    selection.setAttribute("data-component", "ActionList.Selection");
    content.appendChild(selection);

    const avatarWrap = document.createElement("span");
    avatarWrap.className = "prc-ActionList-LeadingVisual-NBr28 prc-ActionList-VisualWrap-bdCsS";
    avatarWrap.setAttribute("data-component", "ActionList.LeadingVisual");
    const avatar = document.createElement("img");
    avatar.className = "prc-Avatar-Avatar-0xaUi";
    avatar.setAttribute("data-component", "Avatar");
    avatar.setAttribute("data-testid", "github-avatar");
    avatar.alt = "";
    avatar.width = 20;
    avatar.height = 20;
    avatar.src = `https://github.com/${encodeURIComponent(match.login)}.png?size=40`;
    avatar.style.setProperty("--avatarSize-regular", "20px");
    avatarWrap.appendChild(avatar);
    content.appendChild(avatarWrap);

    const subContent = document.createElement("span");
    subContent.className = "prc-ActionList-ActionListSubContent-gKsFp";
    subContent.setAttribute("data-component", "ActionList.Item--DividerContainer");

    const descriptionWrap = document.createElement("div");
    descriptionWrap.className = "prc-ActionList-ItemDescriptionWrap-ujC8S";
    descriptionWrap.setAttribute("data-description-variant", "inline");

    const label = document.createElement("span");
    label.className = "prc-ActionList-ItemLabel-81ohH";
    label.setAttribute("data-component", "ActionList.Item.Label");
    label.textContent = match.login;
    descriptionWrap.appendChild(label);

    const descriptionText = buildGitHubAssigneeAliasDescription(
      match.userInfo,
      getGitHubAliasResultFallbackDescription(match, nativeItem, picker)
    );
    if (descriptionText) {
      const description = document.createElement("span");
      description.className = "prc-ActionList-Description-Z-EZJ";
      description.setAttribute("data-component", "ActionList.Description");
      description.textContent = descriptionText;
      descriptionWrap.appendChild(description);
    }

    subContent.appendChild(descriptionWrap);
    content.appendChild(subContent);
    item.appendChild(content);
    syncGitHubAliasItemSelectionVisual(item, picker, isSelected);

    item.addEventListener("mousedown", event => {
      event.preventDefault();
    });
    item.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      activateGitHubAssigneeAliasResult(item);
    });

    return item;
  }

  function updateGitHubAssigneeAliasResult(item, match, nativeItem = null, picker = null) {
    if (!item || !match) return item;

    const nextClassName = getGitHubAliasResultItemClassName(picker, nativeItem);
    if (item.className !== nextClassName) {
      item.className = nextClassName;
    }

    if (match.actor?.id) {
      item.setAttribute("data-lark-assignee-actor-id", match.actor.id);
    }

    const isSelected = isGitHubAssigneeAliasSelected(picker, match.login);
    const nextSelected = isSelected ? "true" : "false";
    if (item.getAttribute("aria-selected") !== nextSelected) {
      item.setAttribute("aria-selected", nextSelected);
    }
    syncGitHubAliasItemSelectionVisual(item, picker, isSelected);

    const descriptionText = buildGitHubAssigneeAliasDescription(
      match.userInfo,
      getGitHubAliasResultFallbackDescription(match, nativeItem, picker)
    );
    const descriptionWrap = item.querySelector('[data-description-variant="inline"]') || item;
    let descriptionNode = item.querySelector('[data-component="ActionList.Description"]');
    if (descriptionText) {
      if (!descriptionNode) {
        descriptionNode = document.createElement("span");
        descriptionNode.className = "prc-ActionList-Description-Z-EZJ";
        descriptionNode.setAttribute("data-component", "ActionList.Description");
        descriptionWrap.appendChild(descriptionNode);
      }
      if (descriptionNode.textContent !== descriptionText) {
        descriptionNode.textContent = descriptionText;
      }
    } else if (descriptionNode) {
      descriptionNode.remove();
    }

    return item;
  }

  function getGitHubFetchNonce() {
    if (githubFetchNonce) return githubFetchNonce;

    const meta = document.querySelector('meta[name="fetch-nonce"], meta[name="x-fetch-nonce"]');
    return meta?.getAttribute("content") || "";
  }

  function updateGitHubFetchNonce(response) {
    const nextNonce = response?.headers?.get?.("X-Fetch-Nonce");
    if (nextNonce) {
      githubFetchNonce = nextNonce;
    }
  }

  function getGitHubClientVersion() {
    return document.querySelector('meta[name="release"]')?.getAttribute("content") || "";
  }

  function getGitHubAssigneeActorForMatch(match, nativeItem = null) {
    const cachedActor = getCachedGitHubAssigneeActor(match.login);
    if (cachedActor?.id) return cachedActor;

    const nativeActor = getGitHubAssigneeActorFromItem(nativeItem, match.login);
    if (nativeActor?.id) return nativeActor;

    return normalizeGitHubAssigneeActor({
      login: match.login,
      name: buildGitHubAssigneeAliasDisplayText(match.userInfo),
      avatarUrl: `https://github.com/${encodeURIComponent(match.login)}.png?size=40`,
      profileResourcePath: `/${match.login}`,
    }, match.login);
  }

  function prepareGitHubAssigneeAliasMatch(match, nativeItem = null) {
    const actor = getGitHubAssigneeActorForMatch(match, nativeItem);
    if (actor?.id) {
      cacheGitHubAssigneeActor(actor);
    }

    return {
      ...match,
      actor,
    };
  }

  function renderGitHubAssigneeAliasResults(input) {
    const picker = input?.closest?.('[data-testid="filtered-action-list"]');
    if (!picker) return;

    bindGitHubAssigneeAliasPickerEvents(picker);
    resetGitHubAssigneeDuplicateItems(picker);

    const pendingActivation = githubAssigneePendingActivation.get(picker);
    let matches = findGitHubAssigneeAliasMatches(input.value || "");
    if (
      pendingActivation &&
      !findNativeGitHubAssigneeItemByLogin(picker, pendingActivation.login) &&
      !matches.some(match => normalizeGitHubAliasSearchText(match.login) === pendingActivation.normalizedLogin)
    ) {
      matches = [
        {
          login: pendingActivation.login,
          userInfo: getGitHubUserInfoByLogin(pendingActivation.login),
        },
        ...matches,
      ];
    }

    const nativeItems = collectGitHubAssigneePickerItems(picker);
    if (
      !pendingActivation &&
      matches.length === 1 &&
      nativeItems.length === 1 &&
      normalizeGitHubAliasSearchText(getGitHubAssigneeItemLogin(nativeItems[0])) ===
        normalizeGitHubAliasSearchText(matches[0].login)
    ) {
      removeGitHubAssigneeAliasResults(picker);
      resetGitHubAssigneeEmptyState(picker);
      enhanceGitHubAssigneePickerItem(nativeItems[0]);
      return;
    }

    if (matches.length === 0) {
      removeGitHubAssigneeAliasResults(picker);
      resetGitHubAssigneeEmptyState(picker);
      return;
    }

    const listRoot = getOrCreateGitHubAssigneeAliasListRoot(picker);
    if (!listRoot) return;

    const existingItemsByLogin = new Map();
    Array.from(listRoot.querySelectorAll(".github-assignee-alias-result")).forEach(existingItem => {
      const normalizedLogin = normalizeGitHubAliasSearchText(
        existingItem.getAttribute("data-lark-assignee-login") || ""
      );
      if (normalizedLogin && !existingItemsByLogin.has(normalizedLogin)) {
        existingItemsByLogin.set(normalizedLogin, existingItem);
      } else {
        existingItem.remove();
      }
    });

    const desiredItems = [];
    const desiredLogins = new Set();
    matches.forEach(match => {
      const normalizedLogin = normalizeGitHubAliasSearchText(match.login);
      if (!normalizedLogin || desiredLogins.has(normalizedLogin)) return;
      desiredLogins.add(normalizedLogin);

      const duplicateItem = findNativeGitHubAssigneeItemByLogin(picker, match.login);
      if (duplicateItem) {
        duplicateItem.setAttribute("data-lark-assignee-alias-duplicate", "true");
        duplicateItem.style.display = "none";
      }

      const preparedMatch = prepareGitHubAssigneeAliasMatch(match, duplicateItem);
      const existingItem = existingItemsByLogin.get(normalizedLogin);
      const resultItem = existingItem
        ? updateGitHubAssigneeAliasResult(existingItem, preparedMatch, duplicateItem, picker)
        : updateGitHubAssigneeAliasResult(
            createGitHubAssigneeAliasResult(preparedMatch, duplicateItem, picker),
            preparedMatch,
            duplicateItem,
            picker
          );
      if (pendingActivation && pendingActivation.normalizedLogin === normalizedLogin) {
        resultItem.setAttribute("aria-busy", "true");
      }
      desiredItems.push(resultItem);
    });

    existingItemsByLogin.forEach((existingItem, normalizedLogin) => {
      if (!desiredLogins.has(normalizedLogin)) {
        existingItem.remove();
      }
    });

    desiredItems.forEach((resultItem, index) => {
      const currentAtIndex = listRoot.children[index];
      if (currentAtIndex !== resultItem) {
        listRoot.insertBefore(resultItem, currentAtIndex || null);
      }
    });

    if (desiredItems.length > 0) {
      resetGitHubAssigneeEmptyState(picker);
      hideGitHubAssigneeEmptyState(picker);
    } else {
      removeGitHubAssigneeAliasResults(picker);
      resetGitHubAssigneeEmptyState(picker);
    }
  }

  function enhanceGitHubAssigneePickerItem(item) {
    const label = item.querySelector('[data-component="ActionList.Item.Label"]');
    if (!label) return false;

    recordGitHubPickerNativeItemSelection(item);

    const picker = item.closest?.('[data-testid="filtered-action-list"]');
    if (picker && !isGitHubSyntheticFilterByUserOption(item)) {
      const nativeClassName = (item.className || "").trim();
      if (nativeClassName) {
        picker.setAttribute("data-lark-native-item-class", nativeClassName);
      }
    }

    const existingAlias = item.querySelector(".github-assignee-alias");
    const login = getGitHubAssigneeItemLogin(item);
    const userInfo = getGitHubUserInfoByLogin(login);
    const aliasText = buildGitHubAssigneeAliasDisplayText(userInfo);
    if (!aliasText) {
      existingAlias?.remove();
      return false;
    }

    const reviewerOption = item.querySelector('[class*="reviewerOption"]:not([class*="reviewerOptionLogin"]):not([class*="reviewerOptionName"])');
    const reviewerOptionName = item.querySelector('[class*="reviewerOptionName"]');
    const inlineSubtleName = item.querySelector('[class*="inlineSubtleName"]');
    const description = item.querySelector('[data-component="ActionList.Description"]:not(.github-assignee-alias)');
    const nativeNameText = getGitHubAssigneeItemNativeName(item);
    const descriptionText = getGitHubAssigneeItemDescription(item);
    const normalizedAliasText = normalizeGitHubAliasSearchText(aliasText);
    if (
      normalizedAliasText &&
      [login, nativeNameText, descriptionText].some(text => normalizeGitHubAliasSearchText(text) === normalizedAliasText)
    ) {
      existingAlias?.remove();
      return false;
    }

    const isReviewerSuggestionItem = Boolean(
      description && (inlineSubtleName || isGitHubReviewerPicker(picker))
    );
    const aliasTarget =
      reviewerOptionName ||
      reviewerOption ||
      inlineSubtleName ||
      (isReviewerSuggestionItem ? label : (description || label));
    const isStandaloneReviewerAlias = Boolean(reviewerOption && aliasTarget === reviewerOption);
    const aliasDisplayText = ` (${aliasText})`;

    if (existingAlias) {
      if (existingAlias.parentElement !== aliasTarget) {
        aliasTarget.appendChild(existingAlias);
      }
      existingAlias.toggleAttribute("data-lark-reviewer-standalone-alias", isStandaloneReviewerAlias);
      if (existingAlias.textContent !== aliasDisplayText) {
        existingAlias.textContent = aliasDisplayText;
      }
      return true;
    }

    const aliasSpan = document.createElement("span");
    aliasSpan.className = "github-assignee-alias";
    aliasSpan.setAttribute("data-lark-assignee-alias", "true");
    aliasSpan.toggleAttribute("data-lark-reviewer-standalone-alias", isStandaloneReviewerAlias);
    aliasSpan.textContent = aliasDisplayText;
    aliasTarget.appendChild(aliasSpan);

    return true;
  }

  function updateGitHubLegacyAssigneeSearchTokens(item, login, userInfo) {
    let tokenSpan = item.querySelector(".github-assignee-legacy-search-tokens");
    if (!tokenSpan) {
      tokenSpan = document.createElement("span");
      tokenSpan.className = "github-assignee-legacy-search-tokens sr-only";
      item.appendChild(tokenSpan);
    }

    const candidates = getGitHubAssigneeAliasCandidateTexts(login, userInfo, false);
    tokenSpan.textContent = candidates.length > 0 ? ` ${candidates.join(" ")} ` : "";
  }

  function enhanceGitHubLegacyAssigneeItem(item) {
    const login = getGitHubLegacyAssigneeItemLogin(item);
    if (!login) return false;

    cacheGitHubLegacyUserPickerItem(item);

    const userInfo = getGitHubUserInfoByLogin(login);
    if (!userInfo) return false;

    updateGitHubLegacyAssigneeSearchTokens(item, login, userInfo);

    const aliasText = buildGitHubAssigneeAliasDisplayText(userInfo);
    if (!aliasText) return false;

    const description = item.querySelector(".js-description, .select-menu-item-heading .description");
    const username = item.querySelector(".js-username, .select-menu-item-heading strong, .select-menu-item-heading");
    const descriptionText = getGitHubLegacyAssigneeItemDescription(item);
    const normalizedAliasText = normalizeGitHubAliasSearchText(aliasText);
    if (
      normalizedAliasText &&
      [login, descriptionText].some(text => normalizeGitHubAliasSearchText(text) === normalizedAliasText)
    ) {
      item.querySelector(".github-assignee-alias")?.remove();
      return true;
    }

    const existingAlias = item.querySelector(".github-assignee-alias");
    const aliasDisplayText = descriptionText ? ` (${aliasText})` : aliasText;
    const aliasParent = description || username;
    if (!aliasParent) return false;

    if (existingAlias) {
      if (existingAlias.parentElement !== aliasParent) {
        aliasParent.appendChild(existingAlias);
      }
      if (existingAlias.textContent !== aliasDisplayText) {
        existingAlias.textContent = aliasDisplayText;
      }
      return true;
    }

    const aliasSpan = document.createElement("span");
    aliasSpan.className = "github-assignee-alias";
    aliasSpan.setAttribute("data-lark-assignee-alias", "true");
    aliasSpan.textContent = aliasDisplayText;
    aliasParent.appendChild(aliasSpan);
    return true;
  }

  function showGitHubLegacyAssigneeItem(item) {
    item.removeAttribute(GITHUB_LEGACY_ALIAS_HIDDEN_ATTRIBUTE);
    item.hidden = false;
    item.removeAttribute("aria-hidden");
    item.classList.remove("d-none", "js-hidden");
    item.style.display = "";

    let previous = item.previousElementSibling;
    while (previous) {
      if (previous.matches?.(".select-menu-item[role='menuitemcheckbox'], .select-menu-item[role='menuitemradio']")) return;
      if (previous.matches?.(".select-menu-divider")) {
        previous.hidden = false;
        previous.removeAttribute("aria-hidden");
        previous.classList.remove("d-none", "js-hidden");
        previous.style.display = "";
        return;
      }
      previous = previous.previousElementSibling;
    }
  }

  function setGitHubLegacyAssigneeNoResultsHidden(menu, hidden) {
    const noResults = menu?.querySelector?.(".select-menu-no-results");
    if (!noResults) return;

    noResults.toggleAttribute("data-lark-assignee-empty-hidden", hidden);
    noResults.style.display = hidden ? "none" : "";
  }

  function applyGitHubLegacyAssigneeAliasFilter(input) {
    const menu = getGitHubLegacyAssigneeMenu(input);
    if (!menu) return;
    if (isGitHubLegacyIssueAssigneeMenu(menu)) {
      applyGitHubLegacyIssueAssigneeFallback(input);
      return;
    }
    if (!isGitHubLegacyLocalFilterMenu(menu)) return;

    const normalizedQuery = normalizeGitHubAliasSearchText(input.value || "");
    if (!normalizedQuery) {
      clearGitHubLegacyUserPickerAliasMatches(input, { restore: true });
      setGitHubLegacyAssigneeNoResultsHidden(menu, false);
      return;
    }

    const itemsByLogin = new Map();
    [
      ...getGitHubLegacyUserPickerCachedItems(menu),
      ...collectGitHubLegacyAssigneeItems(menu),
    ].forEach(item => {
      const normalizedLogin = normalizeGitHubAliasSearchText(getGitHubLegacyAssigneeItemLogin(item));
      if (normalizedLogin && !itemsByLogin.has(normalizedLogin)) {
        itemsByLogin.set(normalizedLogin, item);
      }
    });

    const matchedItems = [];
    itemsByLogin.forEach(item => {
      if (isGitHubLegacyAssigneeAliasItemMatch(item, normalizedQuery)) {
        matchedItems.push(item);
      }
    });

    if (matchedItems.length > 0) {
      if (!showGitHubLegacyAssigneeItemsAtTop(input, matchedItems)) {
        matchedItems.forEach(showGitHubLegacyAssigneeItem);
      }
      setGitHubLegacyAssigneeNoResultsHidden(menu, true);
    } else {
      clearGitHubLegacyUserPickerAliasMatches(input);
      setGitHubLegacyAssigneeNoResultsHidden(menu, false);
    }
  }

  function refreshGitHubLegacyAssigneeAliasFilter(input) {
    const menu = getGitHubLegacyAssigneeMenu(input);
    if (!menu) return;

    enhanceGitHubLegacyAssigneeItems(menu);
    applyGitHubLegacyAssigneeAliasFilter(input);
  }

  function scheduleGitHubLegacyAssigneeAliasFilter(input) {
    const existingTimers = githubLegacyUserPickerFilterTimers.get(input) || [];
    existingTimers.forEach(timer => window.clearTimeout(timer));

    refreshGitHubLegacyAssigneeAliasFilter(input);
    const timers = [
      window.setTimeout(() => refreshGitHubLegacyAssigneeAliasFilter(input), 0),
      window.setTimeout(() => refreshGitHubLegacyAssigneeAliasFilter(input), 120),
      window.setTimeout(() => {
        refreshGitHubLegacyAssigneeAliasFilter(input);
        githubLegacyUserPickerFilterTimers.delete(input);
      }, 500),
    ];
    githubLegacyUserPickerFilterTimers.set(input, timers);
  }

  function handleGitHubAssigneeFilterInput(input) {
    if (!input) return;

    ensureGitHubUserAliasMap().then(aliasMap => {
      if (!aliasMap || aliasMap.size === 0) {
        return;
      }

      renderGitHubAssigneeAliasResults(input);
      scheduleGitHubLegacyAssigneeAliasFilter(input);
      debugGitHubLog("githubAssigneePicker:renderAliasResults", {
        query: input.value || "",
      });
    });
  }

  function bindGitHubAssigneeFilterInput(input) {
    if (!input || githubAssigneeFilterInputs.has(input)) return;

    githubAssigneeFilterInputs.add(input);
    const legacyMenu = getGitHubLegacyAssigneeMenu(input);
    if (legacyMenu && !githubLegacyUserPickerMenus.has(legacyMenu)) {
      githubLegacyUserPickerMenus.add(legacyMenu);
      legacyMenu.addEventListener("filterable:change", event => {
        const filterableFor = event.target?.getAttribute?.("data-filterable-for") || "";
        const filterInput = filterableFor ? document.getElementById(filterableFor) : null;
        if (isGitHubLegacyAssigneeFilterInput(filterInput)) {
          scheduleGitHubLegacyAssigneeAliasFilter(filterInput);
        }
      }, true);
    }

    input.addEventListener("focus", () => {
      ensureGitHubUserAliasMap().then(aliasMap => {
        syncGitHubAssigneeFetchAliasMap(aliasMap);
        renderGitHubAssigneeAliasResults(input);
        scheduleGitHubLegacyAssigneeAliasFilter(input);
        enhanceGitHubAssigneePickerItems(document.body);
      });
    });
    input.addEventListener("input", () => {
      if (githubAssigneeProgrammaticInputValues.get(input) === input.value) {
        githubAssigneeProgrammaticInputValues.delete(input);
      } else {
        const picker = input.closest?.('[data-testid="filtered-action-list"]');
        if (picker) {
          githubAssigneePendingActivation.delete(picker);
        }
      }
      handleGitHubAssigneeFilterInput(input);
    });
    input.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing) return;

      const picker = input.closest?.('[data-testid="filtered-action-list"]');
      if (!picker) return;

      const visibleNativeItems = collectGitHubAssigneePickerItems(picker).filter(item => {
        return (
          item.getAttribute("data-lark-assignee-alias-duplicate") !== "true" &&
          item.style.display !== "none" &&
          !isGitHubSyntheticFilterByUserOption(item)
        );
      });
      if (visibleNativeItems.length > 0) return;

      const firstAliasItem = picker.querySelector(".github-assignee-alias-result");
      if (!firstAliasItem) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      activateGitHubAssigneeAliasResult(firstAliasItem);
    }, true);
  }

  function enhanceGitHubAssigneePickerItems(root = document.body) {
    const items = collectGitHubAssigneePickerItems(root);
    items.forEach(enhanceGitHubAssigneePickerItem);
    return items.length;
  }

  function enhanceGitHubLegacyAssigneeItems(root = document.body) {
    const items = collectGitHubLegacyAssigneeItems(root);
    items.forEach(enhanceGitHubLegacyAssigneeItem);
    return items.length;
  }

  function scanGitHubAssigneePickers(root = document.body) {
    const inputs = collectGitHubAssigneeFilterInputs(root);
    const items = [
      ...collectGitHubAssigneePickerItems(root),
      ...collectGitHubLegacyAssigneeItems(root),
    ];
    if (inputs.length === 0 && items.length === 0) return;

    inputs.forEach(bindGitHubAssigneeFilterInput);

    if (githubUserAliasState.map.size > 0) {
      inputs.forEach(renderGitHubAssigneeAliasResults);
      inputs.forEach(scheduleGitHubLegacyAssigneeAliasFilter);
      enhanceGitHubAssigneePickerItems(root);
      enhanceGitHubLegacyAssigneeItems(root);
      return;
    }

    ensureGitHubUserAliasMap().then(() => {
      inputs.forEach(renderGitHubAssigneeAliasResults);
      inputs.forEach(scheduleGitHubLegacyAssigneeAliasFilter);
      enhanceGitHubAssigneePickerItems(document.body);
      enhanceGitHubLegacyAssigneeItems(document.body);
    });
  }

  function scheduleGitHubAssigneePickerScan(delay = 50) {
    if (githubAssigneePickerScanTimer) {
      clearTimeout(githubAssigneePickerScanTimer);
    }

    githubAssigneePickerScanTimer = setTimeout(() => {
      githubAssigneePickerScanTimer = null;
      scanGitHubAssigneePickers(document.body);
    }, delay);
  }

  function isOwnGitHubAssigneeExtensionNode(node) {
    const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    if (!element) return false;

    return Boolean(
      element.matches?.(".github-assignee-alias, .github-assignee-alias-list, .github-assignee-alias-result, .github-assignee-legacy-search-tokens") ||
      element.closest?.(".github-assignee-alias, .github-assignee-alias-list, .github-assignee-alias-result, .github-assignee-legacy-search-tokens")
    );
  }

  function hasGitHubAssigneePickerNode(node) {
    if (!node || isOwnGitHubAssigneeExtensionNode(node)) return false;

    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element) return false;

    if (isGitHubAssigneeFilterInput(element)) return true;
    if (element.querySelector?.(GITHUB_USER_FILTER_INPUT_SELECTOR)) return true;
    if (element.querySelector?.(GITHUB_LEGACY_ASSIGNEE_FILTER_INPUT_SELECTOR)) return true;
    if (getGitHubLegacyAssigneeMenu(element)) return true;
    if (element.closest?.('[data-testid="filtered-action-list"]')) return true;

    return Boolean(element.matches?.(
      '[data-testid="filtered-action-list"], [data-testid="item-picker-root"], [data-component="ActionList.Item"][role="option"], details-menu.select-menu-modal, .select-menu-item[role="menuitemcheckbox"]'
    ));
  }

  function isRelevantGitHubAssigneeMutation(mutation) {
    if (!mutation || isOwnGitHubAssigneeExtensionNode(mutation.target)) {
      return false;
    }

    if (mutation.type === "attributes") {
      return Boolean(
        mutation.target?.nodeType === Node.ELEMENT_NODE &&
        mutation.target.closest?.('[data-testid="filtered-action-list"]') &&
        !isOwnGitHubAssigneeExtensionNode(mutation.target)
      );
    }

    if (mutation.type === "characterData") {
      return Boolean(mutation.target?.parentElement?.closest?.('[data-testid="filtered-action-list"]'));
    }

    const changedNodes = [
      ...Array.from(mutation.addedNodes || []),
      ...Array.from(mutation.removedNodes || []),
    ];
    if (changedNodes.length > 0 && changedNodes.every(isOwnGitHubAssigneeExtensionNode)) {
      return false;
    }

    return (
      Array.from(mutation.addedNodes || []).some(hasGitHubAssigneePickerNode) ||
      Boolean(
        mutation.removedNodes?.length &&
        mutation.target?.nodeType === Node.ELEMENT_NODE &&
        mutation.target.closest?.('[data-testid="filtered-action-list"]')
      )
    );
  }

  function collectRemovedGitHubAssigneePickers(node, pickerSet) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return;

    if (node.matches?.('[data-testid="filtered-action-list"]')) {
      pickerSet.add(node);
    }

    node.querySelectorAll?.('[data-testid="filtered-action-list"]').forEach(picker => {
      pickerSet.add(picker);
    });
  }

  function ensureGitHubAssigneePickerObserver() {
    if (githubAssigneePickerObserver) {
      return;
    }

    githubAssigneePickerObserver = new MutationObserver((mutations) => {
      const removedPickers = new Set();
      mutations.forEach(mutation => {
        mutation.removedNodes.forEach(node => {
          collectRemovedGitHubAssigneePickers(node, removedPickers);
        });
      });
      removedPickers.forEach(picker => {
        githubAssigneePendingActivation.delete(picker);
        githubAssigneePickerSessionSelections.delete(picker);
      });

      const shouldScan = mutations.some(isRelevantGitHubAssigneeMutation);

      if (shouldScan) {
        scheduleGitHubAssigneePickerScan();
      }
    });

    githubAssigneePickerObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-selected"],
    });

    const onAssigneeTriggerInteraction = event => {
      const trigger = event.target?.closest?.(GITHUB_ASSIGNEE_TRIGGER_SELECTOR);
      if (!trigger) return;

      ensureGitHubUserAliasMap().then(syncGitHubAssigneeFetchAliasMap);
    };
    document.addEventListener("mousedown", onAssigneeTriggerInteraction, true);
    document.addEventListener("focusin", onAssigneeTriggerInteraction, true);

    scanGitHubAssigneePickers(document.body);
  }

  function scheduleGitHubHovercardEnhancement(containers) {
    containers.forEach(container => {
      if (container.isConnected) pendingGitHubHovercards.add(container);
    });
    if (pendingGitHubHovercards.size === 0 || githubUserHovercardScanTimer) return;

    githubUserHovercardScanTimer = setTimeout(() => {
      githubUserHovercardScanTimer = null;
      const cards = Array.from(pendingGitHubHovercards);
      pendingGitHubHovercards.clear();
      ensureGitHubUserAliasMap().then(() => {
        cards.forEach(enhanceGitHubHovercard);
      });
    }, 50);
  }

  function recoverGitHubUserAliases() {
    if (!githubUserAliasState.sourceUrl || document.hidden) return;
    ensureGitHubUserAliasMap().then(() => {
      scheduleGitHubHovercardEnhancement(collectGitHubHovercardContainers(document.body));
    });
  }

  function ensureGitHubHovercardObserver() {
    if (githubUserHovercardObserver) {
      return;
    }

    githubUserHovercardObserver = new MutationObserver((mutations) => {
      const containers = new Set();
      mutations.forEach(mutation => {
        const target = mutation.target.nodeType === Node.ELEMENT_NODE
          ? mutation.target : mutation.target.parentElement;
        if (target?.closest(".github-user-real-name")) return;
        if (mutation.addedNodes.length > 0 && mutation.removedNodes.length === 0 &&
          Array.from(mutation.addedNodes).every(node => node.nodeType === Node.ELEMENT_NODE &&
            node.matches(".github-user-real-name"))) return;

        const parentCard = target?.closest(GITHUB_USER_HOVERCARD_SELECTOR);
        if (parentCard && Array.from(mutation.removedNodes).some(node =>
          node.nodeType === Node.ELEMENT_NODE && node.matches(".github-user-real-name"))) {
          const previous = githubHovercardNameRemovals.get(parentCard);
          const removals = previous && Date.now() - previous.since < 1000
            ? { since: previous.since, count: previous.count + 1 }
            : { since: Date.now(), count: 1 };
          githubHovercardNameRemovals.set(parentCard, removals);
          if (removals.count > 3) {
            debugGitHubLog("userAliases:repeatedNameRemoval", { count: removals.count });
            return;
          }
        }
        if (parentCard) containers.add(parentCard);
        mutation.addedNodes.forEach(node => {
          if (node.nodeType !== Node.ELEMENT_NODE || node.matches(".github-user-real-name")) return;
          // GitHub and other extensions can insert the entire wrapper in one mutation.
          collectGitHubHovercardContainers(node).forEach(card => containers.add(card));
        });
      });
      scheduleGitHubHovercardEnhancement(Array.from(containers));
    });

    githubUserHovercardObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["href", "aria-label", "data-hydro-view"],
    });

    const onUserLinkInteraction = event => {
      const link = event.target?.closest?.('a[data-hovercard-type="user"][data-hovercard-url]');
      if (!link || (event.relatedTarget?.nodeType && link.contains(event.relatedTarget))) return;
      debugGitHubLog("userAliases:userLinkInteraction", { trigger: event.type });
      // Capture phase warms the map even if another plugin stops the event later.
      ensureGitHubUserAliasMap().then(() => {
        scheduleGitHubHovercardEnhancement(collectGitHubHovercardContainers(document.body));
      });
    };
    document.addEventListener("mouseover", onUserLinkInteraction, true);
    document.addEventListener("focusin", onUserLinkInteraction, true);
    window.addEventListener("online", () => {
      githubUserAliasState.retryAt = 0;
      recoverGitHubUserAliases();
    });
    document.addEventListener("visibilitychange", recoverGitHubUserAliases);
    window.addEventListener("pageshow", recoverGitHubUserAliases);
    window.addEventListener("pagehide", () => {
      clearTimeout(githubUserAliasState.retryTimer);
      githubUserAliasState.retryTimer = null;
      clearTimeout(githubUserHovercardScanTimer);
      githubUserHovercardScanTimer = null;
      pendingGitHubHovercards.clear();
    });

    scheduleGitHubHovercardEnhancement(collectGitHubHovercardContainers(document.body));
  }

  async function replaceGitHubUserAliases() {
    debugGitHubLog("replaceGitHubUserAliases:start");
    const aliasMap = await ensureGitHubUserAliasMap();
    if (!aliasMap || aliasMap.size === 0) {
      debugGitHubLog("replaceGitHubUserAliases:empty");
      return;
    }

    ensureGitHubHovercardObserver();
    const containers = collectGitHubHovercardContainers(document.body);
    containers.forEach(enhanceGitHubHovercard);
    debugGitHubLog("replaceGitHubUserAliases:done", {
      aliasCount: aliasMap.size,
      hovercardCount: containers.length,
    });
  }

  return {
    init,
    replaceGitHubCommits,
    replaceGitHubPullRequests,
    replaceGitHubUserAliases
  };
}

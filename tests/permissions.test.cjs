const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { before, test } = require("node:test");
const { rollup } = require("rollup");
const { JSDOM } = require("jsdom");

let permissionsMod;
let optionsBundleCode;
const optionsHtml = fs.readFileSync(
  path.resolve(__dirname, "../src/html/options.html"),
  "utf8"
);

before(async () => {
  const permBundle = await rollup({ input: "src/js/permissions.js" });
  try {
    const { output } = await permBundle.generate({ format: "cjs" });
    const mod = { exports: {} };
    new Function("module", "exports", output[0].code)(mod, mod.exports);
    permissionsMod = mod.exports;
  } finally {
    await permBundle.close();
  }

  const optBundle = await rollup({
    input: "src/js/options.js",
  });
  try {
    const { output } = await optBundle.generate({ format: "cjs" });
    optionsBundleCode = output[0].code;
  } finally {
    await optBundle.close();
  }
});

test("manifest.json scopes static host access exclusively to https://github.com/*", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../src/manifest.json"), "utf8")
  );

  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["storage", "scripting"]);
  assert.deepEqual(manifest.optional_host_permissions, ["https://*/*", "http://*/*"]);
  assert.equal(manifest.host_permissions, undefined);

  for (const entry of manifest.content_scripts) {
    assert.deepEqual(entry.matches, ["https://github.com/*"]);
    assert.ok(!entry.js.includes("sentry.js"), "sentry.js must not be statically injected");
  }
});

test("parseDomainEntry and validateConfiguredDomains normalize ports/wildcards and reject overly broad hosts", () => {
  const { parseDomainEntry, validateConfiguredDomains } = permissionsMod;

  const bare = parseDomainEntry("GitLab.Example.com");
  assert.equal(bare.valid, true);
  assert.equal(bare.hostname, "gitlab.example.com");
  assert.equal(bare.port, "");
  assert.deepEqual(bare.origins, [
    "https://gitlab.example.com/*",
    "http://gitlab.example.com/*",
  ]);

  const withSchemeAndPath = parseDomainEntry("https://sentry.tapsvc.com/organizations/taptap");
  assert.equal(withSchemeAndPath.valid, true);
  assert.equal(withSchemeAndPath.protocol, "https:");
  assert.deepEqual(withSchemeAndPath.origins, ["https://sentry.tapsvc.com/*"]);

  const withPort = parseDomainEntry("http://localhost:8080/api");
  assert.equal(withPort.valid, true);
  assert.equal(withPort.hostname, "localhost");
  assert.equal(withPort.port, "8080");
  assert.deepEqual(withPort.origins, ["http://localhost/*"]);

  const wildcard = parseDomainEntry("*.tapsvc.com");
  assert.equal(wildcard.valid, true);
  assert.equal(wildcard.wildcardSubdomains, true);
  assert.deepEqual(wildcard.origins, [
    "https://*.tapsvc.com/*",
    "http://*.tapsvc.com/*",
  ]);

  for (const invalid of ["", "*", "*.*", "*.com", "*://*/*", "https://*/*", "ftp://a.com", "a.com b.com"]) {
    assert.equal(parseDomainEntry(invalid).valid, false, `expected ${invalid} to be rejected`);
  }

  assert.equal(validateConfiguredDomains(["gitlab.example.com", "*.tapsvc.com"], "GitLab 域名"), "");
  assert.match(validateConfiguredDomains(["*://*/*"], "GitLab 域名"), /格式不正确/);
});

test("matchesConfiguredDomains enforces exact host, wildcard subdomain, protocol, and port boundaries", () => {
  const { matchesConfiguredDomains } = permissionsMod;

  assert.equal(
    matchesConfiguredDomains(
      { protocol: "https:", hostname: "gitlab.example.com", port: "" },
      ["gitlab.example.com"]
    ),
    true
  );

  // Prevents substring spoofing like mygitlab.example.com or gitlab.example.com.evil.org
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "https:", hostname: "mygitlab.example.com", port: "" },
      ["gitlab.example.com"]
    ),
    false
  );
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "https:", hostname: "gitlab.example.com.evil.org", port: "" },
      ["gitlab.example.com"]
    ),
    false
  );

  // Wildcard subdomain matches root and subdomains
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "https:", hostname: "sub.tapsvc.com", port: "" },
      ["*.tapsvc.com"]
    ),
    true
  );
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "https:", hostname: "tapsvc.com", port: "" },
      ["*.tapsvc.com"]
    ),
    true
  );

  // Explicit protocol & port checks
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "http:", hostname: "sentry.tapsvc.com", port: "" },
      ["https://sentry.tapsvc.com"]
    ),
    false
  );
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "http:", hostname: "localhost", port: "8080" },
      ["http://localhost:8080"]
    ),
    true
  );
  assert.equal(
    matchesConfiguredDomains(
      { protocol: "http:", hostname: "localhost", port: "3000" },
      ["http://localhost:8080"]
    ),
    false
  );
});

test("getDesiredDynamicConfig, syncDynamicContentScripts, and pruneUnusedOptionalOrigins maintain least privilege", async () => {
  const {
    DYNAMIC_SCRIPT_IDS,
    STATIC_GITHUB_ORIGIN,
    LARK_PROJECT_ORIGIN,
    getDesiredDynamicConfig,
    pruneUnusedOptionalOrigins,
    syncDynamicContentScripts,
  } = permissionsMod;

  // Default GitHub-only config requires zero optional origins
  const githubOnly = getDesiredDynamicConfig({
    github: { enabled: true, organizations: [{ directoryUrl: "https://github.com/taptap/org" }] },
    gitlab: { enabled: false, domains: [] },
    lark: { enabled: false, namespaces: [] },
    sentry: { enabled: false, domains: [], issueCreateUrl: "" },
  });
  assert.deepEqual(githubOnly.requiredOptionalOrigins, []);

  // Full optional config excludes github.com from dynamic scripts and includes Lark/GitLab/Sentry
  const fullConfig = {
    github: { enabled: true, organizations: [] },
    gitlab: { enabled: true, domains: ["https://code.example.com", "github.com"] },
    lark: { enabled: true, namespaces: ["taptap"] },
    sentry: {
      enabled: true,
      domains: ["https://sentry.example.com"],
      issueCreateUrl: "https://ticket.example.com/api",
    },
  };
  const desired = getDesiredDynamicConfig(fullConfig);
  assert.deepEqual(desired.gitlabOrigins, ["https://code.example.com/*"]);
  assert.deepEqual(desired.sentryOrigins, ["https://sentry.example.com/*"]);
  assert.deepEqual(desired.larkOrigins, [LARK_PROJECT_ORIGIN]);
  assert.deepEqual(desired.requiredOptionalOrigins, [
    "https://code.example.com/*",
    "https://sentry.example.com/*",
    LARK_PROJECT_ORIGIN,
  ]);

  const grantedOrigins = new Set([
    STATIC_GITHUB_ORIGIN,
    "https://code.example.com/*",
    "https://stale.example.com/*",
  ]);
  let registeredScripts = [
    { id: DYNAMIC_SCRIPT_IDS.GITLAB_INDEX, matches: ["https://stale.example.com/*"], js: ["index.js"] },
    { id: "unrelated-script", matches: ["https://keep.example.com/*"], js: ["other.js"] },
  ];

  const mockChrome = {
    permissions: {
      contains: async ({ origins }) => origins.every((o) => grantedOrigins.has(o)),
      getAll: async () => ({ origins: Array.from(grantedOrigins) }),
      remove: async ({ origins }) => {
        origins.forEach((o) => grantedOrigins.delete(o));
        return true;
      },
    },
    scripting: {
      getRegisteredContentScripts: async () => [...registeredScripts],
      unregisterContentScripts: async ({ ids }) => {
        registeredScripts = registeredScripts.filter((s) => !ids.includes(s.id));
      },
      registerContentScripts: async (scripts) => {
        for (const s of scripts) {
          if (registeredScripts.some((existing) => existing.id === s.id)) {
            throw new Error(`Duplicate script ID '${s.id}'`);
          }
          registeredScripts.push(s);
        }
      },
    },
  };

  // Partial grant: sentry.example.com is NOT yet granted, so only code.example.com is registered without throwing
  const [res1, res2] = await Promise.all([
    syncDynamicContentScripts(fullConfig, mockChrome),
    syncDynamicContentScripts(fullConfig, mockChrome),
  ]);
  assert.deepEqual(res1, { gitlabMatches: ["https://code.example.com/*"], sentryMatches: [] });
  assert.deepEqual(res2, { gitlabMatches: ["https://code.example.com/*"], sentryMatches: [] });
  assert.equal(registeredScripts.length, 2);
  assert.ok(registeredScripts.some((s) => s.id === "unrelated-script"));
  assert.deepEqual(
    registeredScripts.find((s) => s.id === DYNAMIC_SCRIPT_IDS.GITLAB_INDEX).matches,
    ["https://code.example.com/*"]
  );

  // Pruning removes stale.example.com while preserving STATIC_GITHUB_ORIGIN and required origins
  const removed = await pruneUnusedOptionalOrigins(desired.requiredOptionalOrigins, mockChrome);
  assert.deepEqual(removed, ["https://stale.example.com/*"]);
  assert.equal(grantedOrigins.has(STATIC_GITHUB_ORIGIN), true);
  assert.equal(grantedOrigins.has("https://code.example.com/*"), true);
});

test("options page requests optional origins synchronously in user click gesture and shows upgrade banner for ungranted domains", async () => {
  const dom = new JSDOM(optionsHtml.replace('<script src="./3.4.js"></script>', "").replace('<script src="./options.js"></script>', ""), {
    url: "chrome-extension://kekfhompghbimkcldfjjdhmgnnfkmfbd/options.html",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const { document } = window;
  if (document.readyState !== "complete") {
    await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
  }

  const grantedOrigins = new Set(["https://github.com/*"]);
  const permissionRequests = [];
  let registeredScripts = [];
  let savedSyncData = {
    GITLAB_LINK_TO_LARK: JSON.stringify({
      schemaVersion: 2,
      github: { enabled: true, organizations: [{ directoryUrl: "https://github.com/taptap/org", enabled: true }] },
      gitlab: { enabled: true, domains: ["https://gitlab.company.com"] },
      lark: { enabled: false, namespaces: [], prefixes: ["m", "f"] },
      sentry: { enabled: false, domains: [], issueCreateUrl: "" },
    }),
  };

  let inClickTurn = false;
  window.chrome = {
    storage: {
      sync: {
        get: async (key) => ({ [key]: savedSyncData[key] }),
        set: async (obj) => {
          Object.assign(savedSyncData, obj);
        },
      },
      local: {
        get: async () => ({}),
        set: async () => {},
      },
    },
    permissions: {
      contains: async ({ origins }) => origins.every((o) => grantedOrigins.has(o)),
      getAll: async () => ({ origins: Array.from(grantedOrigins) }),
      remove: async ({ origins }) => {
        origins.forEach((o) => grantedOrigins.delete(o));
        return true;
      },
      request: async ({ origins }) => {
        permissionRequests.push({ origins, synchronousWithGesture: inClickTurn });
        origins.forEach((o) => grantedOrigins.add(o));
        return true;
      },
    },
    scripting: {
      getRegisteredContentScripts: async () => [...registeredScripts],
      unregisterContentScripts: async ({ ids }) => {
        registeredScripts = registeredScripts.filter((s) => !ids.includes(s.id));
      },
      registerContentScripts: async (scripts) => {
        registeredScripts.push(...scripts);
      },
    },
    runtime: {
      sendMessage: async () => ({ ok: true }),
    },
  };

  const prevGlobalChrome = globalThis.chrome;
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.chrome = window.chrome;
  globalThis.window = window;
  globalThis.document = document;

  try {
    const mod = { exports: {} };
    const fakeProcess = { env: { isDev: "0" } };
    new Function("module", "exports", "window", "document", "chrome", "process", optionsBundleCode)(
      mod,
      mod.exports,
      window,
      document,
      window.chrome,
      fakeProcess
    );
    document.dispatchEvent(new window.Event("DOMContentLoaded"));

    for (let i = 0; i < 20; i++) await Promise.resolve();

    // 1. Pre-existing ungranted gitlab.company.com triggers the upgrade authorization banner & expands More Settings
    const banner = document.getElementById("permission-banner");
    const bannerText = document.getElementById("permission-banner-text");
    assert.equal(banner.classList.contains("hidden"), false);
    assert.match(bannerText.textContent, /gitlab\.company\.com/);
    assert.equal(
      document.getElementById("more-settings-content").classList.contains("expanded"),
      true
    );

    // 2. Clicking "立即授权已配置域名" invokes chrome.permissions.request synchronously in the click turn
    inClickTurn = true;
    const grantClickPromise = Promise.resolve().then(() => {
      inClickTurn = false;
    });
    document.getElementById("grant-permissions-btn").click();
    await grantClickPromise;
    for (let i = 0; i < 30; i++) await Promise.resolve();

    assert.equal(permissionRequests.length, 1);
    assert.equal(permissionRequests[0].synchronousWithGesture, true);
    assert.deepEqual(permissionRequests[0].origins, ["https://gitlab.company.com/*"]);
    assert.equal(banner.classList.contains("hidden"), true);
    assert.equal(registeredScripts.length, 1);
    assert.deepEqual(registeredScripts[0].matches, ["https://gitlab.company.com/*"]);

    // 3. Clearing GitLab domain (GitHub-only mode) makes 0 permission requests, unregisters dynamic scripts, and prunes gitlab.company.com
    const form = document.getElementById("form");
    form.elements.domain.value = "";
    inClickTurn = true;
    const saveGithubOnlyTick = Promise.resolve().then(() => {
      inClickTurn = false;
    });
    document.getElementById("button").click();
    await saveGithubOnlyTick;
    for (let i = 0; i < 30; i++) await Promise.resolve();

    assert.equal(permissionRequests.length, 1, "GitHub-only save should not call permissions.request");
    assert.equal(registeredScripts.length, 0, "dynamic scripts should be unregistered");
    assert.equal(grantedOrigins.has("https://gitlab.company.com/*"), false, "unused optional origin should be pruned");
    assert.equal(grantedOrigins.has("https://github.com/*"), true);

    // 4. Enabling Lark + Sentry requests both origins synchronously in the click turn
    document.getElementById("lark-enabled").checked = true;
    form.elements.app.value = "taptap";
    document.getElementById("sentry-enabled").checked = true;
    form.elements.sentryDomain.value = "https://sentry.tapsvc.com";
    form.elements.sentryIssueCreateUrl.value = "https://api.tapsvc.com/feishu-sentry";

    inClickTurn = true;
    const saveOptionalTick = Promise.resolve().then(() => {
      inClickTurn = false;
    });
    document.getElementById("button").click();
    await saveOptionalTick;
    for (let i = 0; i < 30; i++) await Promise.resolve();

    assert.equal(permissionRequests.length, 2);
    assert.equal(permissionRequests[1].synchronousWithGesture, true);
    assert.deepEqual(permissionRequests[1].origins, [
      "https://sentry.tapsvc.com/*",
      "https://project.feishu.cn/*",
    ]);
    assert.equal(registeredScripts.length, 1);
    assert.equal(registeredScripts[0].id, "github-linker-sentry");
    assert.deepEqual(registeredScripts[0].matches, ["https://sentry.tapsvc.com/*"]);
  } finally {
    globalThis.chrome = prevGlobalChrome;
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

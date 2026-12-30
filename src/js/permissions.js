export const STATIC_GITHUB_ORIGIN = "https://github.com/*";
export const LARK_PROJECT_ORIGIN = "https://project.feishu.cn/*";

export const DYNAMIC_SCRIPT_IDS = {
  GITLAB_INDEX: "github-linker-gitlab-index",
  SENTRY: "github-linker-sentry",
};

const MANAGED_SCRIPT_ID_SET = new Set(Object.values(DYNAMIC_SCRIPT_IDS));
const STATIC_GITHUB_HOST = "github.com";

let dynamicScriptSyncChain = Promise.resolve();

/**
 * 解析并校验用户配置的域名或 URL，生成合法的 Chrome Match Pattern 列表。
 * 注意：Chrome Match Pattern 的 host 部分不能带端口号，不带端口时自动匹配该主机任意端口。
 */
export function parseDomainEntry(rawEntry) {
  const raw = String(rawEntry || "").trim();
  if (!raw || /\s/.test(raw)) {
    return { valid: false, raw, reason: "empty_or_whitespace" };
  }

  let working = raw;
  let explicitProtocol = null;

  const schemeMatch = working.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "https" && scheme !== "http") {
      return { valid: false, raw, reason: "unsupported_scheme" };
    }
    explicitProtocol = `${scheme}:`;
    working = working.slice(schemeMatch[0].length);
  } else if (working.includes("://")) {
    return { valid: false, raw, reason: "invalid_scheme" };
  }

  let wildcardSubdomains = false;
  if (working.startsWith("*.")) {
    wildcardSubdomains = true;
    working = working.slice(2);
  }

  const hostPortPart = working.split(/[/?#]/)[0];
  if (!hostPortPart || hostPortPart.includes("*") || hostPortPart.includes("@")) {
    return { valid: false, raw, reason: "wildcard_or_userinfo_not_allowed" };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(`${explicitProtocol || "https:"}//${hostPortPart}`);
  } catch (error) {
    return { valid: false, raw, reason: "invalid_url" };
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const port = parsedUrl.port || "";

  if (!hostname || hostname.startsWith(".") || hostname.endsWith(".")) {
    return { valid: false, raw, reason: "invalid_hostname" };
  }

  if (wildcardSubdomains) {
    const labels = hostname.split(".").filter(Boolean);
    const isIpv4 = /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
    const isIpv6 = hostname.startsWith("[") && hostname.endsWith("]");
    if (labels.length < 2 || isIpv4 || isIpv6 || hostname === "localhost") {
      return { valid: false, raw, reason: "wildcard_base_too_broad" };
    }
  }

  const patternHost = wildcardSubdomains ? `*.${hostname}` : hostname;
  const protocols = explicitProtocol ? [explicitProtocol] : ["https:", "http:"];
  const origins = protocols.map((protocol) => `${protocol}//${patternHost}/*`);

  return {
    valid: true,
    raw,
    hostname,
    port,
    protocol: explicitProtocol,
    wildcardSubdomains,
    origins,
  };
}

export function validateConfiguredDomains(domains = [], fieldLabel = "域名") {
  for (const entry of domains) {
    const parsed = parseDomainEntry(entry);
    if (!parsed.valid) {
      return `${fieldLabel}“${entry}”格式不正确，请填写具体域名（如 gitlab.example.com 或 *.example.com），不支持全站通配符`;
    }
  }
  return "";
}

export function matchesConfiguredDomains(locationLike, domains = []) {
  if (!locationLike || !Array.isArray(domains) || domains.length === 0) {
    return false;
  }

  const currentHost = String(locationLike.hostname || "").toLowerCase();
  const currentProtocol = String(locationLike.protocol || "").toLowerCase();
  const currentPort = String(locationLike.port || "");

  if (!currentHost) return false;

  return domains.some((entry) => {
    const parsed = parseDomainEntry(entry);
    if (!parsed.valid) return false;

    if (parsed.protocol && currentProtocol && parsed.protocol !== currentProtocol) {
      return false;
    }

    if (parsed.port && parsed.port !== currentPort) {
      return false;
    }

    if (parsed.wildcardSubdomains) {
      return currentHost === parsed.hostname || currentHost.endsWith(`.${parsed.hostname}`);
    }

    return currentHost === parsed.hostname;
  });
}

function uniqueStrings(list) {
  return Array.from(new Set(list.filter(Boolean)));
}

function collectOriginsFromDomains(domains = [], { excludeGitHub = false } = {}) {
  const origins = [];
  for (const entry of domains) {
    const parsed = parseDomainEntry(entry);
    if (!parsed.valid) continue;
    if (excludeGitHub && parsed.hostname === STATIC_GITHUB_HOST && !parsed.wildcardSubdomains) {
      continue;
    }
    origins.push(...parsed.origins);
  }
  return uniqueStrings(origins);
}

export function getDesiredDynamicConfig(config = {}) {
  const gitlabEnabled =
    config?.gitlab?.enabled !== false &&
    Array.isArray(config?.gitlab?.domains) &&
    config.gitlab.domains.length > 0;
  const sentryEnabled =
    config?.sentry?.enabled === true &&
    Array.isArray(config?.sentry?.domains) &&
    config.sentry.domains.length > 0 &&
    Boolean(config?.sentry?.issueCreateUrl || config?.sentryIssueCreateUrl);
  const larkEnabled = config?.lark?.enabled === true;

  const gitlabOrigins = gitlabEnabled
    ? collectOriginsFromDomains(config.gitlab.domains, { excludeGitHub: true })
    : [];
  const sentryOrigins = sentryEnabled
    ? collectOriginsFromDomains(config.sentry.domains, { excludeGitHub: true })
    : [];
  const larkOrigins = larkEnabled ? [LARK_PROJECT_ORIGIN] : [];

  const requiredOptionalOrigins = uniqueStrings([
    ...gitlabOrigins,
    ...sentryOrigins,
    ...larkOrigins,
  ]).filter((origin) => origin !== STATIC_GITHUB_ORIGIN);

  return {
    gitlabOrigins,
    sentryOrigins,
    larkOrigins,
    requiredOptionalOrigins,
  };
}

async function hasOriginPermission(origin, chromeApi) {
  if (origin === STATIC_GITHUB_ORIGIN) return true;
  if (!chromeApi?.permissions?.contains) return false;
  try {
    return Boolean(await chromeApi.permissions.contains({ origins: [origin] }));
  } catch (error) {
    return false;
  }
}

export async function getMissingOptionalOrigins(config = {}, chromeApi = globalThis.chrome) {
  const { requiredOptionalOrigins } = getDesiredDynamicConfig(config);
  if (requiredOptionalOrigins.length === 0 || !chromeApi?.permissions?.contains) {
    return [];
  }

  const missing = [];
  for (const origin of requiredOptionalOrigins) {
    const granted = await hasOriginPermission(origin, chromeApi);
    if (!granted) {
      missing.push(origin);
    }
  }
  return missing;
}

export function formatOriginDisplayList(origins = []) {
  const hosts = [];
  const seen = new Set();
  for (const origin of origins) {
    const match = String(origin || "").match(/^[a-z]+:\/\/([^/]+)\//i);
    const host = (match ? match[1] : String(origin || "")).toLowerCase();
    if (!host || seen.has(host)) continue;
    seen.add(host);
    hosts.push(host);
  }
  return hosts;
}

export async function pruneUnusedOptionalOrigins(
  keepOrigins = [],
  chromeApi = globalThis.chrome
) {
  if (!chromeApi?.permissions?.getAll || !chromeApi?.permissions?.remove) {
    return [];
  }

  const keepSet = new Set([STATIC_GITHUB_ORIGIN, ...keepOrigins]);
  try {
    const current = await chromeApi.permissions.getAll();
    const removable = (current?.origins || []).filter((origin) => !keepSet.has(origin));
    if (removable.length === 0) return [];

    const removed = [];
    for (const origin of removable) {
      try {
        const ok = await chromeApi.permissions.remove({ origins: [origin] });
        if (ok) removed.push(origin);
      } catch (error) {
        // Ignore non-removable manifest origins.
      }
    }
    return removed;
  } catch (error) {
    return [];
  }
}

async function performDynamicContentScriptSync(config = {}, chromeApi = globalThis.chrome) {
  if (
    !chromeApi?.scripting?.getRegisteredContentScripts ||
    !chromeApi?.scripting?.registerContentScripts ||
    !chromeApi?.scripting?.unregisterContentScripts
  ) {
    return { gitlabMatches: [], sentryMatches: [] };
  }

  const { gitlabOrigins, sentryOrigins } = getDesiredDynamicConfig(config);

  const grantedGitlabMatches = [];
  for (const origin of gitlabOrigins) {
    if (await hasOriginPermission(origin, chromeApi)) {
      grantedGitlabMatches.push(origin);
    }
  }

  const grantedSentryMatches = [];
  for (const origin of sentryOrigins) {
    if (await hasOriginPermission(origin, chromeApi)) {
      grantedSentryMatches.push(origin);
    }
  }

  const existing = await chromeApi.scripting.getRegisteredContentScripts();
  const managedIdsToRemove = (existing || [])
    .map((script) => script.id)
    .filter((id) => MANAGED_SCRIPT_ID_SET.has(id));

  if (managedIdsToRemove.length > 0) {
    await chromeApi.scripting.unregisterContentScripts({ ids: managedIdsToRemove });
  }

  const scriptsToRegister = [];
  if (grantedGitlabMatches.length > 0) {
    scriptsToRegister.push({
      id: DYNAMIC_SCRIPT_IDS.GITLAB_INDEX,
      matches: grantedGitlabMatches,
      js: ["index.js"],
      runAt: "document_idle",
      persistAcrossSessions: true,
    });
  }

  if (grantedSentryMatches.length > 0) {
    scriptsToRegister.push({
      id: DYNAMIC_SCRIPT_IDS.SENTRY,
      matches: grantedSentryMatches,
      js: ["sentry.js"],
      runAt: "document_idle",
      persistAcrossSessions: true,
    });
  }

  if (scriptsToRegister.length > 0) {
    await chromeApi.scripting.registerContentScripts(scriptsToRegister);
  }

  return {
    gitlabMatches: grantedGitlabMatches,
    sentryMatches: grantedSentryMatches,
  };
}

export function syncDynamicContentScripts(config = {}, chromeApi = globalThis.chrome) {
  const run = () => performDynamicContentScriptSync(config, chromeApi);
  dynamicScriptSyncChain = dynamicScriptSyncChain.then(run, run);
  return dynamicScriptSyncChain;
}

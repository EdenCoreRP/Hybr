// Service worker: the only part of the extension that holds the token and talks to HYBRIS.
// Content scripts can ask for a lookup or a sync of the page they run on, nothing else.
importScripts("shared.js");

const FORUM_HOSTS = new Set(["zeroroleplay.it", "www.zeroroleplay.it"]);
const STATUSES = new Set(Object.keys(HYBRIS_STATUS_LABEL));

async function settings() {
  const s = await chrome.storage.local.get(HYBRIS_DEFAULTS);
  return { ...HYBRIS_DEFAULTS, ...s, keywords: { ...HYBRIS_DEFAULTS.keywords, ...(s.keywords || {}) } };
}

function apiBase(baseUrl) {
  return `${baseUrl.replace(/\/+$/, "")}/api`;
}

async function call(path, init = {}) {
  const s = await settings();
  if (!s.baseUrl || !s.token) return { ok: false, error: "not_configured" };
  let res;
  try {
    res = await fetch(`${apiBase(s.baseUrl)}${path}`, {
      ...init,
      credentials: "omit",
      headers: { Accept: "application/json", Authorization: `Bearer ${s.token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch {
    return { ok: false, error: "network" };
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) return { ok: false, error: (body && body.error) || `http_${res.status}`, status: res.status };
  return { ok: true, data: body };
}

function isForumUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && FORUM_HOSTS.has(u.hostname) && u.pathname.startsWith("/forum/");
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own content script, running on a forum page, may use the token.
  if (sender.id !== chrome.runtime.id || !sender.tab || !isForumUrl(sender.tab.url || "")) {
    sendResponse({ ok: false, error: "forbidden" });
    return false;
  }
  (async () => {
    const pageUrl = sender.tab.url;
    if (msg && msg.type === "settings") {
      const s = await settings();
      sendResponse({ ok: true, data: { configured: Boolean(s.baseUrl && s.token), autoSync: s.autoSync, selector: s.selector, keywords: s.keywords, baseUrl: s.baseUrl } });
    } else if (msg && msg.type === "lookup") {
      sendResponse(await call(`/integrations/forum/lookup?url=${encodeURIComponent(pageUrl)}`));
    } else if (msg && msg.type === "sync" && STATUSES.has(msg.status)) {
      const title = typeof msg.title === "string" ? msg.title.slice(0, 200) : undefined;
      sendResponse(await call("/integrations/forum/sync", { method: "POST", body: JSON.stringify({ url: pageUrl, status: msg.status, title }) }));
    } else {
      sendResponse({ ok: false, error: "bad_request" });
    }
  })();
  return true;
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// Service worker: the only part of the extension that holds the token, and it talks to HYBRIS
// only. Nothing is ever sent to the forum. Content scripts can ask for a lookup, a status sync
// or an import of the page they run on, nothing else.
importScripts("shared.js");

// The forum lives on zeroroleplay.it (any subdomain, any path): pages are only read, never contacted.
const FORUM_DOMAIN = "zeroroleplay.it";
const STATUSES = new Set(Object.keys(HYBRIS_STATUS_LABEL));
const KINDS = new Set(["ABBATTIMENTO", "RAPIMENTO", "ALTRO"]);
const SEVERITIES = new Set(["GRAVE", "AGGRAVANTE", "LIEVE"]);

async function settings() {
  const s = await chrome.storage.local.get(HYBRIS_DEFAULTS);
  return { ...HYBRIS_DEFAULTS, ...s, keywords: { ...HYBRIS_DEFAULTS.keywords, ...(s.keywords || {}) } };
}

async function call(path, init = {}) {
  const s = await settings();
  if (!s.baseUrl || !s.token) return { ok: false, error: "not_configured" };
  let res;
  try {
    res = await fetch(`${s.baseUrl.replace(/\/+$/, "")}/api${path}`, {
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
    return u.protocol === "https:" && (u.hostname === FORUM_DOMAIN || u.hostname.endsWith(`.${FORUM_DOMAIN}`));
  } catch {
    return false;
  }
}

/** Keeps only the fields HYBRIS expects, with the right shapes; the page URL comes from the tab, not the message. */
function importPayload(p, pageUrl) {
  if (!p || typeof p !== "object") return null;
  const motives = Array.isArray(p.motives)
    ? p.motives
        .filter((m) => m && typeof m.title === "string" && typeof m.videoUrl === "string" && SEVERITIES.has(m.severity))
        .slice(0, 30)
        .map((m) => ({ title: m.title.slice(0, 120), severity: m.severity, videoUrl: m.videoUrl.slice(0, 500) }))
    : [];
  if (typeof p.targetNickname !== "string" || motives.length === 0) return null;
  return {
    url: pageUrl,
    targetNickname: p.targetNickname,
    kind: KINDS.has(p.kind) ? p.kind : "ABBATTIMENTO",
    status: STATUSES.has(p.status) ? p.status : "DA_VALUTARE",
    title: typeof p.title === "string" ? p.title.slice(0, 200) : undefined,
    motives,
    candidates: Array.isArray(p.candidates) ? p.candidates.filter((c) => typeof c === "string" && /^[A-Za-z0-9_]{3,16}$/.test(c)).slice(0, 300) : [],
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own content script, running on a forum page, may use the token.
  if (sender.id !== chrome.runtime.id || !sender.tab || !isForumUrl(sender.tab.url || "")) {
    sendResponse({ ok: false, error: "forbidden" });
    return false;
  }
  (async () => {
    const pageUrl = sender.tab.url;
    if (msg && msg.type === "openOptions") {
      await chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
    } else if (msg && msg.type === "settings") {
      const s = await settings();
      sendResponse({ ok: true, data: { configured: Boolean(s.baseUrl && s.token), autoSync: s.autoSync, selector: s.selector, keywords: s.keywords, baseUrl: s.baseUrl } });
    } else if (msg && msg.type === "lookup") {
      sendResponse(await call(`/integrations/forum/lookup?url=${encodeURIComponent(pageUrl)}`));
    } else if (msg && msg.type === "sync" && STATUSES.has(msg.status)) {
      const title = typeof msg.title === "string" ? msg.title.slice(0, 200) : undefined;
      sendResponse(await call("/integrations/forum/sync", { method: "POST", body: JSON.stringify({ url: pageUrl, status: msg.status, title }) }));
    } else if (msg && msg.type === "lookupMany" && Array.isArray(msg.urls)) {
      // Badges on list pages: only forum topic addresses are ever sent, and only to HYBRIS.
      const urls = [...new Set(msg.urls.filter((u) => typeof u === "string" && isForumUrl(u)))].slice(0, 100);
      sendResponse(urls.length ? await call("/integrations/forum/lookup-many", { method: "POST", body: JSON.stringify({ urls }) }) : { ok: true, data: { items: [] } });
    } else if (msg && msg.type === "drafts") {
      sendResponse(await call("/integrations/forum/drafts"));
    } else if (msg && msg.type === "link" && typeof msg.id === "string" && /^[a-z0-9]{1,64}$/i.test(msg.id)) {
      // The topic address comes from the tab, never from the message.
      sendResponse(await call("/integrations/forum/link", { method: "POST", body: JSON.stringify({ url: pageUrl, id: msg.id }) }));
    } else if (msg && msg.type === "playerMotives" && typeof msg.nickname === "string" && /^[A-Za-z0-9_]{3,16}$/.test(msg.nickname)) {
      sendResponse(await call(`/integrations/players/${encodeURIComponent(msg.nickname)}/motives`));
    } else if (msg && msg.type === "setPending" && typeof msg.target === "string") {
      // Remembers, for this browser session only, that a form was filled with this player's HYBRIS motives.
      await chrome.storage.session.set({ pending: { target: msg.target.toLowerCase(), at: Date.now() } });
      sendResponse({ ok: true });
    } else if (msg && msg.type === "takePending") {
      const { pending } = await chrome.storage.session.get("pending");
      const match = Boolean(pending && pending.target === String(msg.target || "").toLowerCase() && Date.now() - pending.at < 2 * 3_600_000);
      if (match) await chrome.storage.session.remove("pending");
      sendResponse({ ok: true, data: { match } });
    } else if (msg && msg.type === "decision" && msg.decision && typeof msg.decision === "object") {
      // The staff's reply read on this topic; the topic address comes from the tab.
      const d = msg.decision;
      const str = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
      const body = {
        url: pageUrl,
        outcome: d.outcome === "ANNULLATA" ? "ANNULLATA" : "APPROVATA",
        author: str(d.author, 64),
        role: str(d.role, 64),
        text: str(d.text, 4000),
        postedAt: str(d.postedAt, 40),
        postUrl: typeof d.postUrl === "string" && isForumUrl(d.postUrl) ? d.postUrl.slice(0, 500) : null,
        deadline: typeof d.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.deadline) ? d.deadline : null,
      };
      sendResponse(body.author && body.text ? await call("/integrations/forum/decision", { method: "POST", body: JSON.stringify(body) }) : { ok: false, error: "bad_request" });
    } else if (msg && msg.type === "import") {
      const payload = importPayload(msg.payload, pageUrl);
      sendResponse(payload ? await call("/integrations/forum/import", { method: "POST", body: JSON.stringify(payload) }) : { ok: false, error: "bad_request" });
    } else {
      sendResponse({ ok: false, error: "bad_request" });
    }
  })();
  return true;
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

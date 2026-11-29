// Service worker: the only part of the extension that holds the token, and it talks to HYBRIS
// only. Nothing is ever sent to the forum. Content scripts can ask for a lookup, a status sync
// or an import of the page they run on, nothing else.
importScripts("shared.js");

// The forum lives on zeroroleplay.it (any subdomain, any path): pages are only read, never contacted.
const FORUM_DOMAIN = "zeroroleplay.it";
const STATUSES = new Set(Object.keys(HYBRIS_STATUS_LABEL));
const KINDS = new Set(["ABBATTIMENTO", "RAPIMENTO", "ALTRO"]);
const SEVERITIES = new Set(["GRAVE", "AGGRAVANTE", "LIEVE"]);

/** Only the portal address and the token are stored: everything else uses the built-in defaults. */
async function settings() {
  const s = await chrome.storage.local.get({ baseUrl: HYBRIS_DEFAULTS.baseUrl, token: "" });
  return { ...HYBRIS_DEFAULTS, baseUrl: s.baseUrl || HYBRIS_DEFAULTS.baseUrl, token: s.token || "" };
}

function originOf(raw) {
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    return u.protocol === "https:" || (local && u.protocol === "http:") ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * Checks a token against the portal and keeps it. Used by the popup (token pasted by hand) and by
 * the HYBRIS site ("Collega l'estensione" in Profilo hands it over, nobody copies anything).
 */
async function connect(baseUrl, token) {
  const origin = originOf(baseUrl);
  if (!origin) return { ok: false, error: "bad_address" };
  if (typeof token !== "string" || !/^hyb_[A-Za-z0-9_-]{40,60}$/.test(token)) return { ok: false, error: "bad_token" };
  let res;
  try {
    res = await fetch(`${origin}/api/integrations/forum/lookup?url=${encodeURIComponent("https://zeroroleplay.it/forum/verifica")}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      credentials: "omit",
    });
  } catch {
    return { ok: false, error: "unreachable" };
  }
  if (res.status === 401) return { ok: false, error: "invalid_token" };
  if (res.status === 403) return { ok: false, error: "no_permission" };
  if (!res.ok) return { ok: false, error: `http_${res.status}` };
  await chrome.storage.local.set({ baseUrl: origin, token });
  return { ok: true };
}

async function status() {
  const s = await settings();
  return { ok: true, data: { connected: Boolean(s.baseUrl && s.token), baseUrl: s.baseUrl, version: chrome.runtime.getManifest().version } };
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
  if (sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: "forbidden" });
    return false;
  }
  // The popup (an extension page, no tab): link status, connect by hand, disconnect.
  if (!sender.tab) {
    (async () => {
      if (msg && msg.type === "status") sendResponse(await status());
      else if (msg && msg.type === "connect") sendResponse(await connect(msg.baseUrl || (await settings()).baseUrl, msg.token));
      else if (msg && msg.type === "disconnect") {
        await chrome.storage.local.remove("token");
        sendResponse({ ok: true });
      } else sendResponse({ ok: false, error: "bad_request" });
    })();
    return true;
  }
  // The HYBRIS site itself (bridge.js): it can only ask the status and hand over a token for its own address.
  const tabOrigin = originOf(sender.tab.url || "");
  (async () => {
    const s = await settings();
    if (tabOrigin && (tabOrigin === originOf(s.baseUrl) || tabOrigin === originOf(HYBRIS_DEFAULTS.baseUrl))) {
      if (msg && msg.type === "status") sendResponse(await status());
      else if (msg && msg.type === "connect") sendResponse(await connect(tabOrigin, msg.token));
      else sendResponse({ ok: false, error: "forbidden" });
      return;
    }
    // Only our own content script, running on a forum page, may use the token.
    if (!isForumUrl(sender.tab.url || "")) {
      sendResponse({ ok: false, error: "forbidden" });
      return;
    }
    const pageUrl = sender.tab.url;
    if (msg && msg.type === "settings") {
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

// Clicking the toolbar icon opens popup.html (manifest "action.default_popup").

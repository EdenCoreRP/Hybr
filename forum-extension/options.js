const $ = (id) => document.getElementById(id);
const STATUS_KEYS = ["DA_VALUTARE", "IN_ESECUZIONE", "APPROVATA", "ANNULLATA"];

function setStatus(msg, ok) {
  const el = $("status");
  el.textContent = msg;
  el.className = ok ? "ok" : "err";
}

function originPattern(baseUrl) {
  const u = new URL(baseUrl);
  return `${u.protocol}//${u.hostname}/*`;
}

async function load() {
  const s = await chrome.storage.local.get(HYBRIS_DEFAULTS);
  const keywords = { ...HYBRIS_DEFAULTS.keywords, ...(s.keywords || {}) };
  $("baseUrl").value = s.baseUrl || "";
  $("token").value = s.token || "";
  $("autoSync").checked = s.autoSync !== false;
  $("selector").value = s.selector || "h1";
  for (const k of STATUS_KEYS) $(`kw-${k}`).value = (keywords[k] || []).join("\n");
}

function readKeywords() {
  const out = {};
  for (const k of STATUS_KEYS) {
    out[k] = $(`kw-${k}`)
      .value.split("\n")
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 30);
  }
  return out;
}

async function save() {
  const baseUrl = $("baseUrl").value.trim().replace(/\/+$/, "");
  const token = $("token").value.trim();
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return setStatus("Indirizzo del portale non valido.", false);
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) return setStatus("Usa un indirizzo https://.", false);
  if (!/^hyb_[A-Za-z0-9_-]{40,60}$/.test(token)) return setStatus("Il token deve iniziare con hyb_ (copialo da HYBRIS).", false);

  // Permission to reach only this portal, asked at runtime instead of "all sites" up front.
  const granted = await chrome.permissions.request({ origins: [originPattern(baseUrl)] });
  if (!granted) return setStatus("Permesso negato: l'estensione non può contattare il portale.", false);

  await chrome.storage.local.set({
    baseUrl,
    token,
    autoSync: $("autoSync").checked,
    selector: $("selector").value.trim() || "h1",
    keywords: readKeywords(),
  });

  setStatus("Verifica in corso…", true);
  try {
    const res = await fetch(`${baseUrl}/api/integrations/forum/lookup?url=${encodeURIComponent("https://zeroroleplay.it/forum/verifica")}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      credentials: "omit",
    });
    if (res.ok) setStatus("Collegato a HYBRIS. Apri un topic di richiesta sul forum.", true);
    else if (res.status === 401) setStatus("Token non valido, scaduto o revocato.", false);
    else if (res.status === 403) setStatus("Il tuo account non ha il permesso di valutare gli abbattimenti.", false);
    else setStatus(`Il portale ha risposto ${res.status}.`, false);
  } catch {
    setStatus("Portale non raggiungibile.", false);
  }
}

$("save").addEventListener("click", save);
$("reset").addEventListener("click", async () => {
  $("selector").value = HYBRIS_DEFAULTS.selector;
  for (const k of STATUS_KEYS) $(`kw-${k}`).value = HYBRIS_DEFAULTS.keywords[k].join("\n");
  await chrome.storage.local.set({ selector: HYBRIS_DEFAULTS.selector, keywords: HYBRIS_DEFAULTS.keywords });
  setStatus("Parole chiave ripristinate.", true);
});
load();

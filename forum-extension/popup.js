// The toolbar popup: linked or not, open HYBRIS, unlink. Linking normally happens on HYBRIS itself
// (Profilo → "Collega l'estensione"); pasting a token here is the fallback.
const $ = (id) => document.getElementById(id);
const send = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, (r) => resolve(r || { ok: false, error: "no_response" })));
const ERRORS = {
  bad_token: "Il token deve iniziare con hyb_: copialo da HYBRIS.",
  invalid_token: "Token non valido, scaduto o revocato.",
  no_permission: "Il tuo account non può valutare gli abbattimenti.",
  unreachable: "HYBRIS non raggiungibile.",
  bad_address: "Indirizzo di HYBRIS non valido.",
};
let base = "";

function say(text) {
  $("msg").textContent = text;
}

async function render() {
  const r = await send({ type: "status" });
  const s = r.ok ? r.data : {};
  base = s.baseUrl || "";
  $("ver").textContent = s.version ? `v${s.version}` : "";
  $("linked").hidden = !s.connected;
  $("unlinked").hidden = Boolean(s.connected);
  $("host").textContent = base ? new URL(base).host : "";
  $("addr").hidden = Boolean(base);
}

$("open").addEventListener("click", () => chrome.tabs.create({ url: base }));

$("unlink").addEventListener("click", async () => {
  await send({ type: "disconnect" });
  render();
});

// HYBRIS opens on Profilo and hands the extension its token by itself.
$("link").addEventListener("click", () => {
  if (base) return chrome.tabs.create({ url: `${base}/profilo#collega` });
  document.querySelector("details").open = true;
  say("Scrivi l'indirizzo di HYBRIS e il tuo token.");
});

$("save").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  say("");
  const address = base || $("addr").value.trim();
  if (!base) {
    // A typed address needs permission to contact it, asked inside this click.
    let origin;
    try {
      origin = new URL(address).origin;
    } catch {
      return say(ERRORS.bad_address);
    }
    if (!(await chrome.permissions.request({ origins: [`${origin}/*`] }))) return say("Permesso negato: l'estensione non può contattare HYBRIS.");
  }
  btn.disabled = true;
  const r = await send({ type: "connect", baseUrl: address, token: $("token").value.trim() });
  btn.disabled = false;
  if (!r.ok) return say(ERRORS[r.error] || `Non riuscito (${r.error}).`);
  render();
});

render();

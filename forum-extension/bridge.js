// Runs only on the HYBRIS site. Lets HYBRIS → Profilo see that the extension is installed and hand
// it the member's token ("Collega l'estensione"), so nobody has to copy anything.
// Messages are accepted only from this same page and origin.
(() => {
  const reply = (data) => window.postMessage({ source: "hybris-extension", ...data }, location.origin);
  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => resolve(r || { ok: false, error: "no_response" }));
      } catch {
        resolve({ ok: false, error: "extension_reloaded" });
      }
    });

  async function hello() {
    const s = await send({ type: "status" });
    reply({ type: "hello", connected: Boolean(s.ok && s.data.connected), version: s.ok ? s.data.version : null });
  }

  window.addEventListener("message", async (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const m = e.data;
    if (!m || m.source !== "hybris-site") return;
    if (m.type === "ping") hello();
    if (m.type === "connect" && typeof m.token === "string") {
      const r = await send({ type: "connect", token: m.token });
      reply({ type: "connected", ok: r.ok, error: r.ok ? null : r.error });
    }
  });

  hello();
})();

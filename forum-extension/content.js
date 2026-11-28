// Runs on forum pages. Reads the thread state from the title area, asks the background worker
// whether this topic is linked to a HYBRIS request, and syncs the status when it differs.
// Everything shown on the page is set with textContent inside a closed shadow root.
(() => {
  const LABEL = HYBRIS_STATUS_LABEL;
  const COLOR = { DA_VALUTARE: "#A3A3A3", IN_ESECUZIONE: "#E0A030", APPROVATA: "#E5383B", ANNULLATA: "#737373" };

  let cfg = null;
  let lastKey = "";
  let busy = false;

  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => resolve(r || { ok: false, error: "no_response" }));
      } catch {
        resolve({ ok: false, error: "extension_reloaded" });
      }
    });

  const normalize = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");

  function titleArea() {
    let el = null;
    try {
      el = document.querySelector(cfg.selector || "h1");
    } catch {
      el = document.querySelector("h1");
    }
    if (!el) return null;
    // Status labels usually sit next to the title: include short badge-like elements of the header.
    const scope = el.parentElement && el.parentElement.parentElement ? el.parentElement.parentElement : el;
    const parts = [el.textContent || ""];
    scope.querySelectorAll('[class*="prefix"],[class*="label"],[class*="badge"],[class*="status"],[class*="tag"],[class*="stato"]').forEach((n) => {
      const t = (n.textContent || "").trim();
      if (t && t.length <= 40) parts.push(t);
    });
    return { title: (el.textContent || "").trim(), text: parts.join(" | ") };
  }

  const detect = (text) => hybrisDetectStatus(text, cfg.keywords);

  // ---- floating badge ----
  let host = null;
  let root = null;
  function badge(lines, opts = {}) {
    if (!host) {
      host = document.createElement("div");
      host.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483647;";
      root = host.attachShadow({ mode: "closed" });
      document.documentElement.appendChild(host);
    }
    root.replaceChildren();
    const style = document.createElement("style");
    style.textContent = `
      .card{font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#E5E5E5;background:rgba(17,17,17,.94);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px 14px;min-width:240px;max-width:320px;box-shadow:0 18px 50px rgba(0,0,0,.55);backdrop-filter:blur(8px)}
      .head{display:flex;align-items:center;gap:8px;font-weight:800;letter-spacing:.08em;font-size:11px;text-transform:uppercase;color:#C1121F}
      .x{margin-left:auto;background:none;border:0;color:#999;cursor:pointer;font-size:14px}
      .row{margin-top:6px}
      .pill{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;border:1px solid rgba(255,255,255,.18)}
      .dot{width:7px;height:7px;border-radius:50%}
      .muted{color:#9a9a9a;font-size:12px}
      a{color:#E5E5E5}
      button.act{margin-top:10px;width:100%;border:0;border-radius:9px;padding:8px 10px;font-weight:700;color:#fff;background:linear-gradient(#C1121F,#8B0000);cursor:pointer}
      button.act:disabled{opacity:.5;cursor:default}`;
    const card = document.createElement("div");
    card.className = "card";
    const head = document.createElement("div");
    head.className = "head";
    head.textContent = "HYBRIS";
    const close = document.createElement("button");
    close.className = "x";
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Chiudi");
    close.addEventListener("click", () => host.remove() || (host = null));
    head.appendChild(close);
    card.appendChild(head);
    for (const line of lines) card.appendChild(line);
    if (opts.action) {
      const b = document.createElement("button");
      b.className = "act";
      b.type = "button";
      b.textContent = opts.action.label;
      b.addEventListener("click", () => {
        b.disabled = true;
        opts.action.run();
      });
      card.appendChild(b);
    }
    root.append(style, card);
  }

  function text(t, cls = "row") {
    const d = document.createElement("div");
    d.className = cls;
    d.textContent = t;
    return d;
  }

  function statusLine(prefix, status) {
    const d = document.createElement("div");
    d.className = "row";
    d.append(document.createTextNode(`${prefix} `));
    const p = document.createElement("span");
    p.className = "pill";
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = COLOR[status] || "#999";
    p.append(dot, document.createTextNode(LABEL[status] || status));
    d.appendChild(p);
    return d;
  }

  function link(code) {
    const d = document.createElement("div");
    d.className = "row";
    const a = document.createElement("a");
    a.textContent = `Apri ${code} su HYBRIS`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return { d, a };
  }

  async function doSync(match, detected, title) {
    const r = await send({ type: "sync", status: detected, title });
    if (!r.ok) {
      badge([text(`${match.code}: aggiornamento non riuscito (${r.error}).`, "row muted")]);
      return;
    }
    const d = r.data;
    if (d.changed) {
      badge([text(`${d.code} · ${match.target}`), statusLine("Aggiornata a", d.status)]);
    } else if (d.reason === "final_status") {
      badge([text(`${d.code} · ${match.target}`), statusLine("Già chiusa:", d.status), text("Lo stato sul forum è diverso: verificalo su HYBRIS.", "row muted")]);
    } else {
      badge([text(`${d.code} · ${match.target}`), statusLine("Stato:", d.status)]);
    }
  }

  async function run() {
    if (busy) return;
    const area = titleArea();
    const key = `${location.href}|${area ? area.text : ""}`;
    if (key === lastKey) return;
    lastKey = key;
    busy = true;
    try {
      if (!cfg) {
        const s = await send({ type: "settings" });
        if (!s.ok) return;
        cfg = s.data;
      }
      if (!cfg.configured || !area) return;
      const detected = detect(area.text);
      const r = await send({ type: "lookup" });
      if (!r.ok) {
        if (detected) badge([text(`Connessione a HYBRIS non riuscita (${r.error}). Controlla le opzioni dell'estensione.`, "row muted")]);
        return;
      }
      const match = r.data;
      if (!match.matched) {
        if (detected) badge([statusLine("Forum:", detected), text("Questo topic non è collegato a nessuna richiesta. Incolla il link del topic nella richiesta su HYBRIS.", "row muted")]);
        return;
      }
      const { d: linkRow, a } = link(match.code);
      a.href = `${cfg.baseUrl.replace(/\/+$/, "")}${match.link}`;
      linkRow.appendChild(a);
      if (!detected) {
        badge([text(`${match.code} · ${match.target}`), statusLine("Su HYBRIS:", match.status), text("Stato non riconosciuto nel titolo del topic.", "row muted"), linkRow]);
        return;
      }
      if (detected === match.status) {
        badge([text(`${match.code} · ${match.target}`), statusLine("Allineata:", match.status), linkRow]);
        return;
      }
      if (cfg.autoSync) {
        await doSync(match, detected, area.title);
      } else {
        badge([text(`${match.code} · ${match.target}`), statusLine("Su HYBRIS:", match.status), statusLine("Sul forum:", detected), linkRow], {
          action: { label: `Aggiorna a «${LABEL[detected]}»`, run: () => doSync(match, detected, area.title) },
        });
      }
    } finally {
      busy = false;
    }
  }

  // The forum may update the page without a full reload: re-check on DOM changes, debounced.
  let timer = null;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(run, 600);
  };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  schedule();
})();

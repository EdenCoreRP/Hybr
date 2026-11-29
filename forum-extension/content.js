// Runs on forum pages and only READS them: it never sends requests to the forum nor changes it.
// 1. Topic already linked to a HYBRIS request: keeps its status aligned with the forum.
// 2. New request topic: builds a draft (target, motives with videos, status) and asks the member
//    to confirm before anything is sent to HYBRIS.
// All UI lives in a closed shadow root and is built with textContent / input values only.
(() => {
  const LABEL = HYBRIS_STATUS_LABEL;
  const COLOR = { DA_VALUTARE: "#A3A3A3", IN_ESECUZIONE: "#E0A030", APPROVATA: "#E5383B", ANNULLATA: "#737373" };
  const KINDS = { ABBATTIMENTO: "Abbattimento", RAPIMENTO: "Rapimento", ALTRO: "Altro" };
  const SEVERITIES = { GRAVE: "Grave", AGGRAVANTE: "Aggravante", LIEVE: "Lieve" };
  const REQUEST_HINT = /abbattiment|rapiment|richiesta\s+azione|approvazione\s+azione|valutazione\s+azione|motiv|\bkill\b/i;

  let cfg = null;
  let lastKey = "";
  let busy = false;
  let dismissed = false;

  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => resolve(r || { ok: false, error: "no_response" }));
      } catch {
        resolve({ ok: false, error: "extension_reloaded" });
      }
    });

  // ---------------------------------------------------------------- reading the page

  function titleElement() {
    try {
      return document.querySelector(cfg.selector || "h1");
    } catch {
      return document.querySelector("h1");
    }
  }

  function titleArea() {
    const el = titleElement();
    if (!el) return null;
    const scope = el.parentElement && el.parentElement.parentElement ? el.parentElement.parentElement : el;
    const parts = [el.textContent || ""];
    scope.querySelectorAll('[class*="prefix"],[class*="label"],[class*="badge"],[class*="status"],[class*="tag"],[class*="stato"]').forEach((n) => {
      const t = (n.textContent || "").trim();
      if (t && t.length <= 40) parts.push(t);
    });
    return { title: (el.textContent || "").trim(), text: parts.join(" | ") };
  }

  function linkContext(a) {
    let el = a;
    for (let i = 0; i < 4 && el; i++) {
      const t = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (t.length >= 5 && t.length <= 300) return t;
      el = el.parentElement;
    }
    return (a.textContent || "").trim();
  }

  // The topic's first post: its text is the request form. Reading only that keeps menus, signatures
  // and replies (with their own names and links) out of the draft.
  const POST_HINT = /utente\s+colpit|elenco\s+dei\s+motivi|motiv[oi]\s*:|prov[ae]\s*:|bersaglio|vittima/i;
  const POST_SELECTORS = [".bbWrapper", ".message-body", ".message-userContent", "[class*='message-body']", "[class*='post-body']", "[class*='postbody']", "[class*='post-content']", "article"];

  function postRoot() {
    for (const sel of POST_SELECTORS) {
      for (const n of document.querySelectorAll(sel)) if (POST_HINT.test(n.innerText || "")) return n;
    }
    return document.querySelector("main") || document.body;
  }

  /** Who opened the topic ("Io" among the participants means them). */
  function authorName() {
    const art = document.querySelector("article[data-author]");
    if (art) return (art.getAttribute("data-author") || "").trim();
    const u = document.querySelector(".p-description .username, .message-name .username, .message-user .username, [itemprop='author'] [itemprop='name'], .username");
    return u ? (u.textContent || "").trim() : "";
  }

  function readPage(title) {
    const root = postRoot();
    const lines = (root.innerText || "").split("\n").slice(0, 3000);
    const links = [...root.querySelectorAll("a[href]")].slice(0, 500).map((a) => ({ href: a.href, context: linkContext(a) }));
    return { title, lines, links, author: authorName() };
  }

  // ---------------------------------------------------------------- UI helpers

  let host = null;
  let root = null;
  const STYLE = `
    .card{font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#E5E5E5;background:rgba(14,14,14,.97);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:14px 16px;width:360px;max-width:calc(100vw - 36px);max-height:80vh;overflow:auto;box-shadow:0 24px 70px rgba(0,0,0,.6);animation:in .25s cubic-bezier(.22,1,.36,1)}
    @keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
    .head{display:flex;align-items:center;gap:8px;font-weight:900;letter-spacing:.1em;font-size:11px;text-transform:uppercase;color:#C1121F}
    .x{margin-left:auto;background:none;border:0;color:#999;cursor:pointer;font-size:16px;line-height:1}
    .title{font-weight:800;font-size:15px;margin:8px 0 2px}
    .muted{color:#9a9a9a;font-size:12px}
    .row{margin-top:8px}
    label{display:block;font-size:11.5px;font-weight:700;color:#bbb;margin:10px 0 4px}
    input[type=text],select{width:100%;box-sizing:border-box;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:9px;color:#E5E5E5;padding:7px 9px;font:inherit}
    input:focus,select:focus{outline:none;border-color:rgba(193,18,31,.7)}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .motive{border:1px solid rgba(255,255,255,.1);border-radius:11px;padding:8px;margin-top:8px;background:rgba(255,255,255,.02)}
    .motive.off{opacity:.45}
    .mhead{display:flex;align-items:center;gap:8px}
    .mhead input[type=checkbox]{accent-color:#C1121F;width:15px;height:15px}
    .host{font-size:11px;color:#8a8a8a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .pill{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;border:1px solid rgba(255,255,255,.18)}
    .dot{width:7px;height:7px;border-radius:50%}
    .actions{display:flex;gap:8px;margin-top:12px}
    button.act{flex:1;border:0;border-radius:9px;padding:9px 10px;font-weight:800;color:#fff;background:linear-gradient(#C1121F,#8B0000);cursor:pointer}
    button.ghost{flex:0 0 auto;border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:9px 12px;font-weight:700;color:#ccc;background:transparent;cursor:pointer}
    button:disabled{opacity:.5;cursor:default}
    .err{color:#ff6b74;font-size:12px;margin-top:8px}
    a{color:#E5E5E5}`;

  function el(tag, props = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "text") n.textContent = v;
      else if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const c of children) if (c) n.appendChild(c);
    return n;
  }

  function show(children) {
    if (!host) {
      host = document.createElement("div");
      host.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483647;";
      root = host.attachShadow({ mode: "closed" });
      document.documentElement.appendChild(host);
    }
    root.replaceChildren();
    const close = el("button", { class: "x", type: "button", "aria-label": "Chiudi", text: "×", onclick: hide });
    const card = el("div", { class: "card" }, [el("div", { class: "head" }, [document.createTextNode("HYBRIS"), close]), ...children]);
    root.append(el("style", { text: STYLE }), card);
  }

  function hide() {
    dismissed = true;
    if (host) host.remove();
    host = null;
  }

  function statusPill(status) {
    return el("span", { class: "pill" }, [el("span", { class: "dot", style: `background:${COLOR[status] || "#999"}` }), document.createTextNode(LABEL[status] || status)]);
  }

  function openLink(path, text) {
    return el("a", { href: `${cfg.baseUrl.replace(/\/+$/, "")}${path}`, target: "_blank", rel: "noopener noreferrer", text });
  }

  function select(options, value) {
    const s = el("select");
    for (const [k, v] of Object.entries(options)) {
      const o = el("option", { value: k, text: v });
      if (k === value) o.selected = true;
      s.appendChild(o);
    }
    return s;
  }

  // ---------------------------------------------------------------- linked topic: status sync

  async function syncLinked(match, detected, title, note = "") {
    const head = note ? [el("div", { class: "row", text: note })] : [];
    const expiry = (it) => {
      if (it.status !== "IN_ESECUZIONE" || !it.expiresAt) return null;
      const at = new Date(it.expiresAt);
      const day = at.toLocaleDateString("it-IT", { day: "numeric", month: "numeric" });
      return el("div", { class: "row muted", text: at.getTime() <= Date.now() ? `Scaduta il ${day}` : `Valida fino al ${day}` });
    };
    if (!detected) {
      show([...head, el("div", { class: "title", text: `${match.code} · ${match.target}` }), el("div", { class: "row" }, [document.createTextNode("Su HYBRIS: "), statusPill(match.status)]), expiry(match), el("div", { class: "row muted", text: "Stato non riconosciuto nel titolo del topic." })]);
      return;
    }
    if (detected === match.status) {
      show([...head, el("div", { class: "title", text: `${match.code} · ${match.target}` }), el("div", { class: "row" }, [document.createTextNode("Allineata: "), statusPill(match.status)]), expiry(match), el("div", { class: "row" }, [openLink(match.link, "Apri su HYBRIS")])]);
      return;
    }
    const run = async () => {
      const r = await send({ type: "sync", status: detected, title });
      if (!r.ok) return show([el("div", { class: "err", text: `Aggiornamento non riuscito (${r.error}).` })]);
      const d = r.data;
      // Going in esecuzione starts the deadline on HYBRIS: read it back to show it.
      const fresh = d.changed ? await send({ type: "lookup" }) : null;
      const now = fresh && fresh.ok && fresh.data.matched ? fresh.data : { ...match, status: d.status };
      const lines = [...head, el("div", { class: "title", text: `${d.code} · ${match.target}` })];
      if (d.changed) lines.push(el("div", { class: "row" }, [document.createTextNode("Aggiornata a "), statusPill(d.status)]));
      else if (d.reason === "final_status") lines.push(el("div", { class: "row" }, [document.createTextNode("Già chiusa: "), statusPill(d.status)]), el("div", { class: "row muted", text: "Sul forum lo stato è diverso: controllalo su HYBRIS." }));
      else lines.push(el("div", { class: "row" }, [document.createTextNode("Stato: "), statusPill(d.status)]));
      lines.push(expiry(now), el("div", { class: "row" }, [openLink(match.link, "Apri su HYBRIS")]));
      show(lines);
    };
    if (cfg.autoSync) return run();
    show([
      ...head,
      el("div", { class: "title", text: `${match.code} · ${match.target}` }),
      el("div", { class: "row" }, [document.createTextNode("Su HYBRIS: "), statusPill(match.status)]),
      el("div", { class: "row" }, [document.createTextNode("Sul forum: "), statusPill(detected)]),
      el("div", { class: "actions" }, [el("button", { class: "act", type: "button", text: `Aggiorna a «${LABEL[detected]}»`, onclick: (e) => ((e.target.disabled = true), run()) })]),
    ]);
  }

  // ---------------------------------------------------------------- new topic: draft + confirmation

  function proposeImport(draft, detected, title) {
    if (draft.motives.length === 0) draft.motives = [{ title: "", severity: "LIEVE", videoUrl: "", include: true }];
    const target = el("input", { type: "text", value: draft.target, placeholder: "Nickname Minecraft", maxlength: "16", spellcheck: "false" });
    const kind = select(KINDS, draft.kind);
    const status = select(LABEL, detected || "DA_VALUTARE");
    const rows = draft.motives.map((m, i) => {
      const on = el("input", { type: "checkbox" });
      on.checked = true;
      const t = el("input", { type: "text", value: m.title, maxlength: "120" });
      const sev = select(SEVERITIES, m.severity);
      // The proof link stays editable: some topics list fewer proofs than motives, or none.
      const proof = el("input", { type: "text", value: m.videoUrl, placeholder: "Link della prova (YouTube, Medal…)", spellcheck: "false", maxlength: "500" });
      const box = el("div", { class: "motive" }, [
        el("div", { class: "mhead" }, [on, el("span", { class: "host", text: `Motivo ${i + 1}` })]),
        el("div", { class: "grid", style: "margin-top:6px;grid-template-columns:1fr 110px" }, [t, sev]),
        el("div", { style: "margin-top:6px" }, [proof]),
      ]);
      on.addEventListener("change", () => box.classList.toggle("off", !on.checked));
      return { box, read: () => ({ include: on.checked, title: t.value.trim(), severity: sev.value, videoUrl: proof.value.trim() }) };
    });
    const err = el("div", { class: "err" });
    const submit = el("button", { class: "act", type: "button", text: "Aggiungi a HYBRIS" });
    submit.addEventListener("click", async () => {
      err.textContent = "";
      const nick = target.value.trim();
      const motives = rows.map((r) => r.read()).filter((m) => m.include).map(({ include, ...m }) => m);
      if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) return (err.textContent = "Inserisci il nickname Minecraft del bersaglio.");
      if (motives.length === 0) return (err.textContent = "Seleziona almeno un motivo.");
      if (motives.some((m) => m.title.length < 3)) return (err.textContent = "Ogni motivo deve avere un titolo di almeno 3 caratteri.");
      if (motives.some((m) => !/^https?:\/\/\S+$/i.test(m.videoUrl))) return (err.textContent = "Ogni motivo selezionato deve avere il link della prova.");
      submit.disabled = true;
      const r = await send({ type: "import", payload: { targetNickname: nick, kind: kind.value, status: status.value, title: title.slice(0, 200), motives, candidates: draft.candidates } });
      if (!r.ok) {
        submit.disabled = false;
        err.textContent = r.error === "motive_in_use" ? "Un motivo è già in un'altra richiesta su HYBRIS." : `Non riuscito (${r.error}).`;
        return;
      }
      const d = r.data;
      if (!d.created) {
        show([el("div", { class: "title", text: `${d.code} già presente` }), el("div", { class: "row" }, [statusPill(d.status)]), el("div", { class: "row" }, [openLink(`/database/abbattimenti/${d.id}`, "Apri su HYBRIS")])]);
        return;
      }
      show([
        el("div", { class: "title", text: `${d.code} aggiunta` }),
        el("div", { class: "row" }, [document.createTextNode(`${nick} · ${d.motives} motivi · `), statusPill(d.status)]),
        d.participants.length ? el("div", { class: "row muted", text: `Membri collegati: ${d.participants.join(", ")}` }) : null,
        el("div", { class: "row" }, [openLink(`/database/abbattimenti/${d.id}`, "Apri su HYBRIS")]),
      ]);
    });
    show([
      el("div", { class: "title", text: "Nuova richiesta trovata" }),
      el("div", { class: "muted", text: "Controlla i dati letti dal topic. Nulla viene inviato finché non confermi." }),
      el("label", { text: "Bersaglio" }),
      target,
      el("div", { class: "grid" }, [el("div", {}, [el("label", { text: "Tipo" }), kind]), el("div", {}, [el("label", { text: "Stato sul forum" }), status])]),
      el("label", { text: `Motivi trovati (${rows.length})` }),
      ...rows.map((r) => r.box),
      el("div", { class: "row muted", text: "I membri HYBRIS nominati nel topic vengono collegati in automatico." }),
      err,
      el("div", { class: "actions" }, [submit, el("button", { class: "ghost", type: "button", text: "Ignora", onclick: hide })]),
    ]);
  }

  function expiryText(it) {
    if (it.status !== "IN_ESECUZIONE" || !it.expiresAt) return "";
    const at = new Date(it.expiresAt);
    const day = at.toLocaleDateString("it-IT", { day: "numeric", month: "numeric" });
    return at.getTime() <= Date.now() ? " · scaduta" : ` · fino al ${day}`;
  }

  // ---------------------------------------------------------------- badges on topic lists
  // Every topic link on the page that is already a HYBRIS request gets a small badge with its code,
  // status and deadline. Only the topic addresses go to HYBRIS; the forum itself is never contacted.

  const badgeCache = new Map(); // topic address -> lookup item, or null when not on HYBRIS

  function attachBadge(a, it) {
    a.dataset.hybrisSeen = "1";
    const holder = document.createElement("span");
    holder.setAttribute("data-hybris-badge", "");
    holder.style.cssText = "display:inline-block;margin-left:6px;vertical-align:middle;line-height:1";
    const shadow = holder.attachShadow({ mode: "closed" });
    const color = COLOR[it.status] || "#999";
    shadow.append(
      el("style", {
        text: `a{display:inline-flex;align-items:center;gap:5px;font:700 10px/1 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#f2f2f2;background:#121212;border:1px solid ${color};border-radius:999px;padding:3px 8px;text-decoration:none;white-space:nowrap}a:hover{background:#222}i{width:6px;height:6px;border-radius:50%;background:${color}}`,
      }),
      el("a", { href: `${cfg.baseUrl.replace(/\/+$/, "")}${it.link}`, target: "_blank", rel: "noopener noreferrer", title: `${it.target} · apri su HYBRIS` }, [el("i"), document.createTextNode(`${it.code} · ${LABEL[it.status]}${expiryText(it)}`)]),
    );
    a.after(holder);
  }

  async function decorateLists() {
    const current = hybrisThreadUrl(location.href);
    const groups = new Map(); // topic address -> links pointing to it
    for (const a of document.querySelectorAll("a[href]")) {
      if (a.dataset.hybrisSeen || a.closest(".bbWrapper, [data-hybris-badge]")) continue; // links inside posts are content
      const url = hybrisThreadUrl(a.href);
      if (!url || url === current) continue;
      if (!groups.has(url)) groups.set(url, []);
      groups.get(url).push(a);
      if (groups.size >= 100) break;
    }
    if (groups.size === 0) return;
    const unknown = [...groups.keys()].filter((u) => !badgeCache.has(u));
    if (unknown.length) {
      const r = await send({ type: "lookupMany", urls: unknown });
      if (!r.ok) return;
      for (const u of unknown) badgeCache.set(u, null);
      for (const it of r.data.items) badgeCache.set(it.url, it);
    }
    for (const [url, links] of groups) {
      const it = badgeCache.get(url);
      for (const a of links) a.dataset.hybrisSeen = "1";
      if (!it) continue;
      // One badge per topic, next to its title (the link with the most text, e.g. not the date link).
      const title = links.find((a) => a.closest(".structItem-title")) || links.reduce((best, a) => ((a.textContent || "").trim().length > (best.textContent || "").trim().length ? a : best));
      if ((title.textContent || "").trim().length >= 3) attachBadge(title, it);
    }
  }

  // ---------------------------------------------------------------- new topic: fill it from HYBRIS
  // On the forum's "new topic" page the member can fill title and form with a request prepared on
  // HYBRIS. Everything stays in the browser: publishing is the member's own click on the forum.

  function composeForm() {
    const title = document.querySelector("input[name='title']");
    const editor = document.querySelector(".fr-element[contenteditable='true'], textarea[name='message'], textarea[name='message_html']");
    if (!title || !editor) return null;
    const form = title.closest("form");
    const where = `${location.pathname} ${form ? form.getAttribute("action") || "" : ""}`;
    return /post-thread|create-thread|add-thread|new-thread|nuova|crea/i.test(where) ? { title, editor, form: form || document } : null;
  }

  function setValue(input, value) {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** Separate form fields ("Utente colpito", "Prove"...) when the forum has them. Returns how many were filled. */
  function fillFields(form, sections) {
    let filled = 0;
    for (const label of form.querySelectorAll("label, dt")) {
      const key = hybrisSectionKey(label.textContent || "");
      const values = key && sections[key];
      if (!values) continue;
      const row = label.htmlFor ? document.getElementById(label.htmlFor) : null;
      const control = row || (label.closest(".formRow, dl, .field, .form-group, div") || label.parentElement).querySelector("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([name='title']), textarea, select");
      if (!control || control.dataset.hybrisFilled) continue;
      if (control instanceof HTMLSelectElement) {
        const want = hybrisNormalize(values[0] || "");
        const opt = [...control.options].find((o) => hybrisNormalize(o.textContent || "") === want || hybrisNormalize(o.value) === want);
        if (!opt) continue;
        setValue(control, opt.value);
      } else {
        setValue(control, control instanceof HTMLTextAreaElement ? values.join("\n") : values.join(", "));
      }
      control.dataset.hybrisFilled = "1";
      filled++;
    }
    return filled;
  }

  async function fill(c, d) {
    setValue(c.title, d.title);
    const sections = {};
    for (const s of hybrisSections(d.text.split("\n"))) sections[s.key] = s.value;
    const fields = fillFields(c.form, sections);
    // A single message editor (the usual case): replace its content with the whole form text.
    if (fields < 2) {
      if (c.editor instanceof HTMLTextAreaElement) {
        setValue(c.editor, hybrisComposeBbcode(d.text));
      } else {
        c.editor.focus();
        document.execCommand("selectAll");
        document.execCommand("insertHTML", false, hybrisComposeHtml(d.text));
      }
    }
    show([
      el("div", { class: "title", text: `Compilato con ${d.code}` }),
      el("div", { class: "muted", text: "Controlla e premi Pubblica sul forum. Appena il topic esiste, l'estensione lo collega da sola alla richiesta." }),
      el("div", { class: "row" }, [openLink(d.link, "Apri la richiesta su HYBRIS")]),
    ]);
  }

  function offerCompose(c) {
    const start = async (btn) => {
      btn.disabled = true;
      const r = await send({ type: "drafts" });
      if (!r.ok) return show([el("div", { class: "err", text: `Connessione a HYBRIS non riuscita (${r.error}).` })]);
      const items = r.data.items;
      if (items.length === 0) {
        return show([
          el("div", { class: "title", text: "Niente da pubblicare" }),
          el("div", { class: "muted", text: "Prepara la richiesta su HYBRIS (Database → Abbattimenti → Nuovo abbattimento), poi torna qui." }),
          el("div", { class: "row" }, [openLink("/database/abbattimenti/nuovo", "Nuovo abbattimento su HYBRIS")]),
        ]);
      }
      if (items.length === 1) return fill(c, items[0]);
      show([
        el("div", { class: "title", text: "Quale richiesta pubblichi?" }),
        ...items.map((d) => el("div", { class: "actions" }, [el("button", { class: "act", type: "button", text: `${d.code} · ${d.target}`, onclick: () => fill(c, d) })])),
      ]);
    };
    show([
      el("div", { class: "title", text: "Nuova discussione" }),
      el("div", { class: "muted", text: "Compila titolo e modulo con una richiesta preparata su HYBRIS. Pubblichi tu." }),
      el("div", { class: "actions" }, [el("button", { class: "act", type: "button", text: "Compila con HYBRIS", onclick: (e) => start(e.target) }), el("button", { class: "ghost", type: "button", text: "No", onclick: hide })]),
    ]);
  }

  // ---------------------------------------------------------------- new topic from a prepared request

  async function linkTo(d, detected, title) {
    const l = await send({ type: "link", id: d.id });
    if (!l.ok) return show([el("div", { class: "err", text: `Collegamento non riuscito (${l.error}).` })]);
    const again = await send({ type: "lookup" });
    if (again.ok && again.data.matched) return syncLinked(again.data, detected, title, `Collegato a ${l.data.code}, preparata su HYBRIS.`);
  }

  function offerLink(choices, draft, detected, title) {
    show([
      el("div", { class: "title", text: "Richiesta già preparata su HYBRIS" }),
      el("div", { class: "muted", text: `Questo topic su ${draft.target} corrisponde a una richiesta che non è ancora collegata al forum.` }),
      ...choices.map((d) => el("div", { class: "actions" }, [el("button", { class: "act", type: "button", text: `Collega a ${d.code}`, onclick: (e) => ((e.target.disabled = true), linkTo(d, detected, title)) })])),
      el("div", { class: "actions" }, [el("button", { class: "ghost", type: "button", text: "No, è una richiesta nuova", onclick: () => proposeImport(draft, detected, title) })]),
    ]);
  }

  // ---------------------------------------------------------------- main loop

  async function run() {
    if (busy) return;
    busy = true;
    try {
      if (!cfg) {
        const s = await send({ type: "settings" });
        if (!s.ok) return;
        cfg = s.data;
      }
      if (cfg.configured) await decorateLists().catch(() => {});
      if (dismissed) return;
      const area = titleArea();
      const compose = cfg.configured ? composeForm() : null;
      const key = `${location.href}|${area ? area.text : ""}|${compose ? "compose" : ""}`;
      if (key === lastKey) return;
      lastKey = key;
      if (compose) return offerCompose(compose);
      if (!area) return;
      if (!cfg.configured) {
        // Say so instead of staying silent on a request topic.
        if (REQUEST_HINT.test(area.title)) {
          show([
            el("div", { class: "title", text: "Estensione non collegata" }),
            el("div", { class: "muted", text: "Apri le opzioni e incolla il token che trovi su HYBRIS, in Profilo → Estensione forum." }),
            el("div", { class: "actions" }, [el("button", { class: "act", type: "button", text: "Apri le opzioni", onclick: () => send({ type: "openOptions" }) })]),
          ]);
        }
        return;
      }
      const detected = hybrisDetectStatus(area.text, cfg.keywords);
      const page = readPage(area.title);
      const draft = hybrisBuildDraft(page);
      const looksLikeRequest = (draft.motives.length > 0 || draft.form) && REQUEST_HINT.test(`${area.title}\n${page.lines.slice(0, 80).join("\n")}`);
      if (!looksLikeRequest && !detected) return;

      const r = await send({ type: "lookup" });
      if (!r.ok) {
        if (looksLikeRequest) show([el("div", { class: "err", text: `Connessione a HYBRIS non riuscita (${r.error}). Controlla le opzioni dell'estensione.` })]);
        return;
      }
      if (r.data.matched) return syncLinked(r.data, detected, area.title);
      if (!looksLikeRequest) return;
      // A topic published from a request prepared on HYBRIS: link it instead of importing a copy.
      const drafts = await send({ type: "drafts" });
      if (drafts.ok) {
        const pick = hybrisPickDraft(drafts.data.items, draft.target, page.author, drafts.data.me);
        if (pick.auto) return linkTo(pick.auto, detected, area.title);
        if (pick.choices.length) return offerLink(pick.choices, draft, detected, area.title);
      }
      proposeImport(draft, detected, area.title);
    } finally {
      busy = false;
    }
  }

  // The forum may update the page without a full reload: re-check on DOM changes, debounced.
  let timer = null;
  let lastHref = location.href;
  const schedule = () => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      dismissed = false;
    }
    clearTimeout(timer);
    timer = setTimeout(run, 700);
  };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  schedule();
})();

// Pure extraction helpers: from what is visible on a forum topic (title, text lines, links with
// their surrounding text) build a draft request. No DOM access here, so it can be tested in Node.

const HYBRIS_VIDEO_RE =
  /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch|shorts|live)|youtu\.be\/|medal\.tv\/|streamable\.com\/|(?:clips\.)?twitch\.tv\/|kick\.com\/|drive\.google\.com\/|vimeo\.com\/|imgur\.com\/|i\.imgur\.com\/|gyazo\.com\/|outplayed\.tv\/|tiktok\.com\/|(?:www\.)?streamja\.com\/|cdn\.discordapp\.com\/attachments\/)/i;

const HYBRIS_URL_IN_TEXT_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const HYBRIS_NICK_RE = /^[A-Za-z0-9_]{3,16}$/;

function hybrisIsVideoUrl(url) {
  return HYBRIS_VIDEO_RE.test(String(url).trim());
}

function hybrisSeverity(text) {
  const t = hybrisNormalize(text);
  if (/\baggravant/.test(t)) return "AGGRAVANTE";
  if (/\bgrav[ei]\b/.test(t)) return "GRAVE";
  if (/\blev[ei]\b/.test(t)) return "LIEVE";
  return null;
}

/** Motive title from the line around a video link: URL, numbering and labels removed. */
function hybrisMotiveTitle(context) {
  let t = String(context || "")
    .replace(HYBRIS_URL_IN_TEXT_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
  t = t.replace(/^[\s\-–•*>·]*\d{0,2}[.)]?\s*/, "");
  t = t.replace(/\b(?:prova|prove|video|link|clip|registrazione)\b\s*[:\-–]?\s*/gi, " ");
  t = t.replace(/\(\s*(?:grave|aggravante|lieve)\s*\)/gi, " ");
  t = t.replace(/\b(?:motivo|gravit[aà])\s*[:\-–]\s*/gi, "");
  t = t.replace(/[\s:\-–|]+$/g, "").replace(/\s+/g, " ").trim();
  return t.length >= 3 ? t.slice(0, 120) : "";
}

const HYBRIS_TARGET_LABEL_RE =
  /(?:bersaglio|vittima|target|soggetto|giocatore|player|ign|nick(?:name)?|nome\s*(?:in\s*)?(?:game|gioco|mc|minecraft))(?:\s+(?:del|della|dello|di)\s+\w+)?\s*[:\-–=]\s*@?([A-Za-z0-9_]{3,16})\b/i;
const HYBRIS_TARGET_TITLE_RE = /(?:abbattimento|kill|rapimento|azione|richiesta)\s*(?:su|di|a|contro|ai danni di|[-–:|])\s*@?([A-Za-z0-9_]{3,16})\b/i;

function hybrisFindTarget(title, lines) {
  for (const line of lines.slice(0, 400)) {
    const m = HYBRIS_TARGET_LABEL_RE.exec(line);
    if (m && HYBRIS_NICK_RE.test(m[1])) return m[1];
  }
  const t = HYBRIS_TARGET_TITLE_RE.exec(title || "");
  return t && HYBRIS_NICK_RE.test(t[1]) ? t[1] : "";
}

function hybrisKind(text) {
  const t = hybrisNormalize(text);
  if (/rapiment/.test(t)) return "RAPIMENTO";
  if (/abbattiment|\bkill\b|uccision/.test(t)) return "ABBATTIMENTO";
  return "ABBATTIMENTO";
}

// ---------------------------------------------------------------- labelled request forms
// ZeroRoleplay's "Richiedi approvazione azione" posts are a form: "Label:" then the value on the
// following line(s), e.g. "Utente colpito:" / "24sxpe". Only these known labels open a section, so a
// colon inside a motive's text never splits it.
const HYBRIS_SECTION_LABELS = [
  ["target", /^(?:utente|giocatore|player|nick(?:name)?)?\s*(?:colpit[oa]|bersaglio|vittima|target)\b|^(?:nick(?:name)?|ign)\s+(?:del|della)\s+(?:bersaglio|colpit[oa]|vittima)/],
  ["kind", /^tipo(?:\s+di)?(?:\s+(?:azione|richiesta|abbattimento))?$|^azione$/],
  ["participants", /^partecipant|^membri(?:\s+coinvolti)?$|^coinvolti$|^complici$|^chi\s+ha\s+partecipato/],
  ["motives", /^(?:elenco\s+(?:dei\s+)?)?motiv[oi]|^ragion[ei]$|^cause?$/],
  ["proofs", /^prov[ae]|^video$|^clip$|^link(?:\s+(?:delle\s+)?prove)?$|^registrazion[ei]$/],
  ["other", /^(?:data|ora|orario|luogo|posizione|coordinate|note|gravit[aà]|descrizione|stato|esito|fazione|gruppo)\b/],
];
const HYBRIS_LABEL_LINE_RE = /^([^:：]{2,45}?)\s*[:：]\s*(.*)$/;

/** Splits text lines into known labelled sections: [{ key, value: string[] }]. */
function hybrisSections(lines) {
  const out = [];
  let cur = null;
  for (const raw of lines) {
    const line = String(raw).trim();
    if (!line) continue;
    const m = HYBRIS_LABEL_LINE_RE.exec(line);
    const label = m ? hybrisNormalize(m[1].replace(/[*_]/g, "")).trim() : "";
    const hit = m && !/^https?$/.test(label) ? HYBRIS_SECTION_LABELS.find(([, re]) => re.test(label)) : null;
    if (hit) {
      cur = { key: hit[0], value: [] };
      out.push(cur);
      if (m[2].trim()) cur.value.push(m[2].trim());
      continue;
    }
    if (cur && cur.value.length < 60) cur.value.push(line);
  }
  return out;
}

/** First nickname in a section value ("@Mario_Rossi", "Mario_Rossi (ex Marione)"...). */
function hybrisFirstNick(values) {
  for (const v of values) {
    for (const w of String(v).replace(HYBRIS_URL_IN_TEXT_RE, " ").split(/[\s,;/|()[\]]+/)) {
      const n = w.replace(/^@/, "");
      if (HYBRIS_NICK_RE.test(n) && /[A-Za-z0-9]/.test(n)) return n;
    }
  }
  return "";
}

/** "Io, 24Sxpe e 9osq" -> nicknames; "io"/"me" stands for the topic's author. */
function hybrisParticipants(values, author) {
  const out = new Set();
  for (const v of values) {
    for (const part of String(v).split(/[,;/\n+&]+|\s+e\s+|\s+and\s+/i)) {
      const p = part.trim().replace(/^@/, "");
      if (/^(?:io|me|io stesso|me stesso)$/i.test(p)) {
        if (author && HYBRIS_NICK_RE.test(author)) out.add(author);
      } else if (HYBRIS_NICK_RE.test(p)) {
        out.add(p);
      } else {
        // "perro_sahur (io)", "Gabriiw - cecchino": keep the nickname-looking first word.
        const first = hybrisFirstNick([p]);
        if (first) out.add(first);
      }
    }
  }
  return [...out].slice(0, 50);
}

/** Motive text cut to the 120 characters HYBRIS accepts, on a word boundary. */
function hybrisClip(text) {
  if (text.length <= 120) return text;
  const cut = text.slice(0, 119);
  const space = cut.lastIndexOf(" ");
  return `${(space > 60 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

/** Which form section a field label belongs to ("Utente colpito" -> "target"), or null. */
function hybrisSectionKey(label) {
  const l = hybrisNormalize(String(label).replace(/[*_:：]/g, "")).trim();
  const hit = HYBRIS_SECTION_LABELS.find(([key, re]) => key !== "other" && re.test(l));
  return hit ? hit[0] : null;
}

// ---------------------------------------------------------------- forum lists and new topics

/**
 * Address of the topic a forum link points to (XenForo "/threads/slug.123/"), without page, post,
 * "latest" or "unread" parts, so every link to the same topic gives the same address. Null otherwise.
 */
function hybrisThreadUrl(href) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !(u.hostname === "zeroroleplay.it" || u.hostname.endsWith(".zeroroleplay.it"))) return null;
  const m = /^(.*?\/(?:threads|discussioni|topic|topics)\/[^/]+)/i.exec(u.pathname);
  return m ? `${u.origin}${m[1]}/` : null;
}

function hybrisEscape(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

/** HYBRIS topic text -> editor HTML with bold labels, like the forum's own form posts. */
function hybrisComposeHtml(text) {
  return String(text)
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split("\n").map((line) => {
        const m = HYBRIS_LABEL_LINE_RE.exec(line);
        return m && !m[2].trim() && hybrisSectionKey(m[1]) ? `<strong>${hybrisEscape(m[1])}</strong>:` : hybrisEscape(line);
      });
      return `<p>${lines.join("<br>")}</p>`;
    })
    .join("");
}

/** Same as hybrisComposeHtml for a plain BBCode textarea. */
function hybrisComposeBbcode(text) {
  return String(text)
    .split("\n")
    .map((line) => {
      const m = HYBRIS_LABEL_LINE_RE.exec(line);
      return m && !m[2].trim() && hybrisSectionKey(m[1]) ? `[B]${m[1]}[/B]:` : line;
    })
    .join("\n");
}

// ---------------------------------------------------------------- the staff's decision on a topic

const HYBRIS_STAFF_RE = /moderat|admin|amministrat|staff|gestor|responsabil|supporter|helper|fondat|founder|owner|direzion|manager/i;
// Whole statements, not single words: an approval often warns that it "could be annullata" later.
const HYBRIS_CANCEL_RE =
  /\b(?:e|e'|viene|risulta)\s+(?:stat[oa]\s+)?(?:annullat|rifiutat|respint|negat|bocciat)|\bnon\s+(?:e\s+stat[oa]\s+|viene\s+)?(?:approvat|accettat|autorizzat)|\b(?:richiesta|abbattimento|rapimento|azione|kill)\s+(?:e\s+stat[oa]\s+)?(?:annullat|rifiutat|respint|negat|bocciat)/;
const HYBRIS_APPROVE_RE = /\b(?:e|e'|viene|risulta)\s+(?:stat[oa]\s+)?(?:approvat|accettat|autorizzat)|\b(?:richiesta|abbattimento|rapimento|azione|kill)\s+(?:e\s+stat[oa]\s+)?(?:approvat|accettat|autorizzat)/;

/** "Avete tempo fino al 04/12/2026" -> "2026-12-04"; without a year, the one of the post. */
function hybrisDeadline(text, postedAt) {
  const m = /(?:fino\s+al(?:le)?|entro\s+(?:il\s+|le\s+)?|scadenza\s*:?\s*|valid[ao]\s+fino\s+al)\s*(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/i.exec(String(text));
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const posted = postedAt ? new Date(postedAt) : new Date();
  let year = m[3] ? Number(m[3]) : posted.getFullYear();
  if (year < 100) year += 2000;
  // "fino al 03/01" written in December means next January.
  if (!m[3] && month < posted.getMonth() + 1 - 6) year += 1;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * The staff's decision among a topic's replies (the request form itself excluded): the latest reply
 * by someone with a staff role that approves or cancels the request. Null when there is none yet.
 * @param {Array<{ author: string, role: string, text: string, postedAt: string|null, postUrl: string|null }>} replies
 */
function hybrisDecision(replies) {
  for (let i = replies.length - 1; i >= 0; i--) {
    const r = replies[i];
    if (!r.author || !HYBRIS_STAFF_RE.test(r.role || "")) continue;
    const t = hybrisNormalize(r.text);
    const outcome = HYBRIS_CANCEL_RE.test(t) ? "ANNULLATA" : HYBRIS_APPROVE_RE.test(t) ? "APPROVATA" : null;
    if (!outcome) continue;
    return {
      outcome,
      author: r.author.slice(0, 64),
      role: (r.role || "").trim().slice(0, 64) || null,
      text: String(r.text).trim().slice(0, 4000),
      postedAt: r.postedAt || null,
      postUrl: r.postUrl || null,
      deadline: outcome === "APPROVATA" ? hybrisDeadline(r.text, r.postedAt) : null,
    };
  }
  return null;
}

const HYBRIS_SEVERITY_WORD = { GRAVE: "grave", AGGRAVANTE: "aggravante", LIEVE: "lieve" };

/** "Elenco dei motivi" lines for HYBRIS motives, in the layout the extension reads back ("1. Rapina (grave)"). */
function hybrisMotiveLines(motives) {
  const many = motives.length > 1;
  return motives.map((m, i) => `${many ? `${i + 1}. ` : ""}${m.title} (${HYBRIS_SEVERITY_WORD[m.severity] || "lieve"})`);
}

/** "Prove" lines: each motive's video once, in the same order as the motives. */
function hybrisProofLines(motives) {
  return [...new Set(motives.map((m) => m.videoUrl))];
}

/**
 * Which prepared request a new topic belongs to. Linked on its own only when it is unambiguous:
 * exactly one of the member's prepared requests is on that player and the member opened the topic.
 */
function hybrisPickDraft(drafts, target, author, me) {
  const t = String(target || "").toLowerCase();
  const same = t ? drafts.filter((d) => String(d.target).toLowerCase() === t) : [];
  const mine = Boolean(me && author && String(me).toLowerCase() === String(author).toLowerCase());
  if (same.length === 1 && mine) return { auto: same[0], choices: [] };
  return { auto: null, choices: same };
}

/** Nickname-like words on the page; HYBRIS keeps only those matching its members. */
function hybrisCandidates(lines) {
  const out = new Set();
  for (const line of lines) {
    for (const w of line.replace(HYBRIS_URL_IN_TEXT_RE, " ").split(/[^A-Za-z0-9_]+/)) {
      if (w.length >= 3 && w.length <= 16 && /[A-Za-z]/.test(w)) out.add(w);
      if (out.size >= 300) return [...out];
    }
  }
  return [...out];
}

/**
 * @param {{ title: string, lines: string[], links: Array<{ href: string, context: string }>, author?: string }} page
 *   `lines`/`links` come from the topic's first post when it can be found, `author` is who opened it.
 */
function hybrisBuildDraft(page) {
  const lines = page.lines.map((l) => l.trim()).filter(Boolean);
  const sections = hybrisSections(lines);
  const section = (key) => sections.find((s) => s.key === key && s.value.length > 0);

  // Every video link in the post, in order (links and plain-text URLs), each with the line around it.
  const seen = new Set();
  const videos = [];
  const links = [...page.links];
  for (const line of lines) {
    for (const url of line.match(HYBRIS_URL_IN_TEXT_RE) || []) links.push({ href: url, context: line });
  }
  for (const { href, context } of links) {
    const url = String(href).trim().replace(/[.,;]+$/, "");
    if (!hybrisIsVideoUrl(url) || seen.has(url)) continue;
    seen.add(url);
    videos.push({ url: url.slice(0, 500), context });
  }

  let motives;
  const motiveSection = section("motives");
  if (motiveSection) {
    // Form layout: motives listed under "Elenco dei motivi", proofs under "Prove", paired in order.
    const proofSection = section("proofs");
    const proofs = [];
    for (const v of proofSection ? proofSection.value : []) {
      for (const url of v.match(HYBRIS_URL_IN_TEXT_RE) || []) {
        const u = url.replace(/[.,;]+$/, "").slice(0, 500);
        if (!proofs.includes(u)) proofs.push(u);
      }
    }
    for (const v of videos) if (!proofs.includes(v.url)) proofs.push(v.url);
    motives = motiveSection.value
      .map((raw) => ({ raw, title: hybrisMotiveTitle(raw.replace(HYBRIS_URL_IN_TEXT_RE, " ")) }))
      .filter((m) => m.title.length >= 3)
      .slice(0, 30)
      .map((m, i) => ({
        title: hybrisClip(m.title),
        severity: hybrisSeverity(m.raw) || "LIEVE",
        videoUrl: proofs.length ? proofs[Math.min(i, proofs.length - 1)] : "",
        include: true,
      }));
  } else {
    // Free text: one motive per video link, titled by the line it sits in.
    motives = videos.slice(0, 30).map((v, i) => ({
      title: hybrisMotiveTitle(v.context) || `Motivo ${i + 1}`,
      severity: hybrisSeverity(v.context) || "LIEVE",
      videoUrl: v.url,
      include: true,
    }));
  }

  const targetSection = section("target");
  const kindSection = section("kind");
  const participantSection = section("participants");
  const all = `${page.title}\n${lines.join("\n")}`;
  return {
    target: (targetSection && hybrisFirstNick(targetSection.value)) || hybrisFindTarget(page.title, lines),
    kind: hybrisKind(kindSection ? kindSection.value.join(" ") : all),
    motives,
    candidates: participantSection ? hybrisParticipants(participantSection.value, page.author) : hybrisCandidates(lines),
    form: sections.length > 0,
  };
}

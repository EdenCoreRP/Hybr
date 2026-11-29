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
 * @param {{ title: string, lines: string[], links: Array<{ href: string, context: string }> }} page
 */
function hybrisBuildDraft(page) {
  const lines = page.lines.map((l) => l.trim()).filter(Boolean);
  const seen = new Set();
  const motives = [];
  const links = [...page.links];
  // Video URLs written as plain text (not as links) count too.
  for (const line of lines) {
    for (const url of line.match(HYBRIS_URL_IN_TEXT_RE) || []) links.push({ href: url, context: line });
  }
  for (const { href, context } of links) {
    const url = String(href).trim().replace(/[.,;]+$/, "");
    if (!hybrisIsVideoUrl(url) || seen.has(url)) continue;
    seen.add(url);
    motives.push({
      title: hybrisMotiveTitle(context) || `Motivo ${motives.length + 1}`,
      severity: hybrisSeverity(context) || "LIEVE",
      videoUrl: url.slice(0, 500),
      include: true,
    });
    if (motives.length >= 30) break;
  }
  const all = `${page.title}\n${lines.join("\n")}`;
  return {
    target: hybrisFindTarget(page.title, lines),
    kind: hybrisKind(all),
    motives,
    candidates: hybrisCandidates(lines),
  };
}

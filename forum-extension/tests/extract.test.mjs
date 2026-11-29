// node --test forum-extension/tests
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const ctx = { URL }; // the browser provides URL; the empty vm context does not
vm.createContext(ctx);
const dir = new URL("..", import.meta.url);
for (const f of ["shared.js", "extract.js"]) vm.runInContext(readFileSync(new URL(f, dir), "utf8"), ctx);
vm.runInContext("this.api = { hybrisBuildDraft, hybrisDetectStatus, HYBRIS_DEFAULTS, hybrisIsVideoUrl, hybrisThreadUrl, hybrisComposeHtml, hybrisComposeBbcode, hybrisPickDraft, hybrisSectionKey, hybrisMotiveLines, hybrisProofLines, hybrisDecision };", ctx);
const { hybrisDetectStatus, HYBRIS_DEFAULTS, hybrisIsVideoUrl } = ctx.api;
// Objects created inside the vm context have their own prototypes: compare plain copies.
const hybrisBuildDraft = (page) => JSON.parse(JSON.stringify(ctx.api.hybrisBuildDraft(page)));

test("template with labels and linked videos", () => {
  const draft = hybrisBuildDraft({
    title: "[Da valutare] Richiesta abbattimento",
    lines: ["Nickname del bersaglio: Mario_Rossi", "Membri: Gabriiw, perro_sahur", "Motivi:", "1. Furto armato (grave) - video", "2. Insulti ripetuti (lieve)"],
    links: [
      { href: "https://youtu.be/abc123", context: "1. Furto armato (grave) - video" },
      { href: "https://medal.tv/games/minecraft/clips/xyz", context: "2. Insulti ripetuti (lieve) https://medal.tv/games/minecraft/clips/xyz" },
      { href: "https://zeroroleplay.it/forum/utenti/42", context: "Profilo autore" },
    ],
  });
  assert.equal(draft.target, "Mario_Rossi");
  assert.equal(draft.kind, "ABBATTIMENTO");
  assert.deepEqual(
    draft.motives.map((m) => [m.title, m.severity, m.videoUrl]),
    [
      ["Furto armato", "GRAVE", "https://youtu.be/abc123"],
      ["Insulti ripetuti", "LIEVE", "https://medal.tv/games/minecraft/clips/xyz"],
    ],
  );
  assert.ok(draft.candidates.includes("Gabriiw") && draft.candidates.includes("perro_sahur"));
});

test("plain-text URLs, target in the title, kidnapping, duplicates removed", () => {
  const draft = hybrisBuildDraft({
    title: "Rapimento - DesertFox_99",
    lines: ["Prove:", "Aggravante: lo ha minacciato https://streamable.com/q1w2e3", "stesso video https://streamable.com/q1w2e3."],
    links: [],
  });
  assert.equal(draft.target, "DesertFox_99");
  assert.equal(draft.kind, "RAPIMENTO");
  assert.equal(draft.motives.length, 1);
  assert.equal(draft.motives[0].severity, "AGGRAVANTE");
  assert.equal(draft.motives[0].title, "Aggravante: lo ha minacciato");
});

test("non-video links are ignored; missing target stays empty for the member to fill", () => {
  const draft = hybrisBuildDraft({ title: "Discussione generale", lines: ["Guardate https://example.com/pagina"], links: [] });
  assert.equal(draft.motives.length, 0);
  assert.equal(draft.target, "");
  assert.equal(hybrisIsVideoUrl("https://www.youtube.com/watch?v=1"), true);
  assert.equal(hybrisIsVideoUrl("https://youtube.com.evil.example/watch"), false);
  assert.equal(hybrisIsVideoUrl("javascript:alert(1)"), false);
});

// The real "Richiedi approvazione azione" topic: "Label:" with the value on the next line.
test("ZeroRoleplay form: labels on their own line, motives and proofs in separate sections", () => {
  const draft = hybrisBuildDraft({
    title: "In esecuzione Abbattimento contro 24sxpe",
    author: "perro_sahur",
    lines: [
      "Utente colpito:",
      "24sxpe",
      "",
      "Tipo di azione:",
      "Abbattimento",
      "",
      "Partecipanti all'azione:",
      "Io, 24Sxpe, 24Merkap, 9osq",
      "",
      "Elenco dei motivi:",
      "Mi ha rapinato mettendosi il passamontagna davanti a me, girando la testa per vedere dove andava lo ho visto indossarlo :d",
      "",
      "Prove:",
      "https://www.youtube.com/watch?v=pg2GL75nD0Y",
    ],
    links: [{ href: "https://www.youtube.com/watch?v=pg2GL75nD0Y", context: "https://www.youtube.com/watch?v=pg2GL75nD0Y" }],
  });
  assert.equal(draft.target, "24sxpe");
  assert.equal(draft.kind, "ABBATTIMENTO");
  assert.equal(draft.motives.length, 1);
  assert.ok(draft.motives[0].title.startsWith("Mi ha rapinato mettendosi il passamontagna"));
  assert.ok(draft.motives[0].title.length <= 120);
  assert.equal(draft.motives[0].videoUrl, "https://www.youtube.com/watch?v=pg2GL75nD0Y");
  assert.deepEqual(draft.candidates, ["perro_sahur", "24Sxpe", "24Merkap", "9osq"]);
  assert.equal(draft.form, true);
});

test("form variants: same-line values, several motives paired with several proofs, rapimento", () => {
  const draft = hybrisBuildDraft({
    title: "Rapimento contro Qualcuno",
    author: "Gabriiw",
    lines: [
      "Utente colpito: @Mario_Rossi",
      "Tipo di azione: Rapimento",
      "Partecipanti all'azione: io e nadiiw",
      "Elenco dei motivi:",
      "1. Furto: mi ha rubato la macchina (grave)",
      "2. Insulti in chat (lieve)",
      "Prove:",
      "https://medal.tv/games/minecraft/clips/aaa",
      "https://youtu.be/bbb",
    ],
    links: [],
  });
  assert.equal(draft.target, "Mario_Rossi");
  assert.equal(draft.kind, "RAPIMENTO");
  assert.deepEqual(
    draft.motives.map((m) => [m.title, m.severity, m.videoUrl]),
    [
      ["Furto: mi ha rubato la macchina", "GRAVE", "https://medal.tv/games/minecraft/clips/aaa"],
      ["Insulti in chat", "LIEVE", "https://youtu.be/bbb"],
    ],
  );
  assert.deepEqual(draft.candidates, ["Gabriiw", "nadiiw"]);
});

test("form with fewer proofs than motives reuses the last proof; no proofs leaves the link empty", () => {
  const two = hybrisBuildDraft({ title: "Abbattimento", lines: ["Elenco dei motivi:", "Primo motivo", "Secondo motivo", "Prove:", "https://youtu.be/one"], links: [] });
  assert.deepEqual(two.motives.map((m) => m.videoUrl), ["https://youtu.be/one", "https://youtu.be/one"]);
  const none = hybrisBuildDraft({ title: "Abbattimento", lines: ["Elenco dei motivi:", "Unico motivo"], links: [] });
  assert.equal(none.motives[0].videoUrl, "");
});

test("topic addresses from list links: same topic, same address; other links ignored", () => {
  const t = ctx.api.hybrisThreadUrl;
  const base = "https://zeroroleplay.it/forum/threads/abbattimento-contro-24sxpe.1234/";
  assert.equal(t("https://zeroroleplay.it/forum/threads/abbattimento-contro-24sxpe.1234/"), base);
  assert.equal(t("https://zeroroleplay.it/forum/threads/abbattimento-contro-24sxpe.1234/latest"), base);
  assert.equal(t("https://zeroroleplay.it/forum/threads/abbattimento-contro-24sxpe.1234/page-3#post-9"), base);
  assert.equal(t("https://www.zeroroleplay.it/threads/x.1/unread"), "https://www.zeroroleplay.it/threads/x.1/");
  assert.equal(t("https://zeroroleplay.it/forum/forums/richiedi-approvazione-azione.12/"), null);
  assert.equal(t("https://example.com/threads/x.1/"), null);
  assert.equal(t("http://zeroroleplay.it/threads/x.1/"), null);
});

// The text HYBRIS generates for a prepared request (shared/src/forum.ts) must read back the same.
const PREPARED = [
  "Utente colpito:", "Mario_Rossi", "",
  "Tipo di azione:", "Abbattimento", "",
  "Partecipanti all'azione:", "Io, nadiiw", "",
  "Elenco dei motivi:", "1. Rapina con passamontagna (grave)", "2. Insulti in chat (lieve)", "",
  "Prove:", "https://youtu.be/aaa", "https://medal.tv/clips/bbb",
].join("\n");

test("a prepared request round-trips: HYBRIS text -> forum post -> what the extension reads", () => {
  const draft = hybrisBuildDraft({ title: "Abbattimento contro Mario_Rossi", author: "perro_sahur", lines: PREPARED.split("\n"), links: [] });
  assert.equal(draft.target, "Mario_Rossi");
  assert.deepEqual(
    draft.motives.map((m) => [m.title, m.severity, m.videoUrl]),
    [
      ["Rapina con passamontagna", "GRAVE", "https://youtu.be/aaa"],
      ["Insulti in chat", "LIEVE", "https://medal.tv/clips/bbb"],
    ],
  );
  assert.deepEqual(draft.candidates, ["perro_sahur", "nadiiw"]);
});

test("editor HTML and BBCode keep the form layout with bold labels, and escape text", () => {
  const html = ctx.api.hybrisComposeHtml("Utente colpito:\nMario_Rossi\n\nElenco dei motivi:\n<script>x</script> (grave)");
  assert.equal(html, "<p><strong>Utente colpito</strong>:<br>Mario_Rossi</p><p><strong>Elenco dei motivi</strong>:<br>&lt;script&gt;x&lt;/script&gt; (grave)</p>");
  assert.equal(ctx.api.hybrisComposeBbcode("Prove:\nhttps://youtu.be/a"), "[B]Prove[/B]:\nhttps://youtu.be/a");
});

test("a new topic links to a prepared request on its own only when it is unambiguous and the member's", () => {
  const pick = (...a) => JSON.parse(JSON.stringify(ctx.api.hybrisPickDraft(...a)));
  const one = [{ id: "a", target: "Mario_Rossi" }, { id: "b", target: "Altro" }];
  assert.deepEqual(pick(one, "mario_rossi", "perro_sahur", "Perro_Sahur").auto, { id: "a", target: "Mario_Rossi" });
  assert.equal(pick(one, "Mario_Rossi", "qualcun_altro", "perro_sahur").auto, null); // someone else's topic: ask
  assert.equal(pick(one, "Mario_Rossi", "qualcun_altro", "perro_sahur").choices.length, 1);
  const two = [{ id: "a", target: "Mario_Rossi" }, { id: "c", target: "Mario_Rossi" }];
  assert.equal(pick(two, "Mario_Rossi", "perro_sahur", "perro_sahur").auto, null); // two candidates: ask
  assert.equal(pick(one, "", "perro_sahur", "perro_sahur").choices.length, 0);
});

test("status keywords, final state first", () => {
  const k = HYBRIS_DEFAULTS.keywords;
  assert.equal(hybrisDetectStatus("[Approvata] Abbattimento", k), "APPROVATA");
  assert.equal(hybrisDetectStatus("Annullata (era: Approvata)", k), "ANNULLATA");
  assert.equal(hybrisDetectStatus("Richiedi approvazione azione", k), null);
  assert.equal(hybrisDetectStatus("Disapprovata", k), null);
});

// Labels of the forum's real "Richiedi approvazione azione" form.
test("the real form's labels map to their sections; «Link valutazione azione» is left alone", () => {
  const key = ctx.api.hybrisSectionKey;
  assert.equal(key("Utente colpito *"), "target");
  assert.equal(key("Tipo di azione *"), "kind");
  assert.equal(key("Partecipanti all'azione"), "participants");
  assert.equal(key("Link valutazione azione"), null);
  assert.equal(key("Elenco dei motivi *"), "motives");
  assert.equal(key("Prove"), "proofs");
});

test("HYBRIS motives become «Elenco dei motivi» and «Prove» lines that read back the same", () => {
  const motives = [
    { title: "Rapina con passamontagna", severity: "GRAVE", videoUrl: "https://youtu.be/aaa" },
    { title: "Insulti in chat", severity: "LIEVE", videoUrl: "https://medal.tv/clips/bbb" },
  ];
  const lines = [...ctx.api.hybrisMotiveLines(motives)];
  const proofs = [...ctx.api.hybrisProofLines(motives)];
  assert.deepEqual(lines, ["1. Rapina con passamontagna (grave)", "2. Insulti in chat (lieve)"]);
  assert.deepEqual(proofs, ["https://youtu.be/aaa", "https://medal.tv/clips/bbb"]);
  assert.deepEqual([...ctx.api.hybrisMotiveLines([motives[0]])], ["Rapina con passamontagna (grave)"]);
  const back = hybrisBuildDraft({ title: "Abbattimento contro ItzKehh", lines: ["Utente colpito:", "ItzKehh", "Elenco dei motivi:", ...lines, "Prove:", ...proofs], links: [] });
  assert.deepEqual(back.motives.map((m) => [m.title, m.severity, m.videoUrl]), motives.map((m) => [m.title, m.severity, m.videoUrl]));
});

// The moderator's reply from a real topic.
const APPROVED = "Salve @perro_sahur! Informiamo che l'abbattimento è stato approvato.\nAvete tempo fino al 04/12/2026 per effettuarlo, ricordo di non comunicare tramite alcun tipo di piattaforma tale approvazione in quanto potrebbe giungere all'utente colpito e venire annullata in base al regolamento vigente (1.5).\nKill approvata unicamente su 24spxe!\nDopo aver effettuato l'abbattimento sarà vostra premura pubblicare in questa discussione la clip integrale compresa di audio.";

test("the staff's approval: author, role, deadline; its warning about annulment is not a cancellation", () => {
  const d = JSON.parse(JSON.stringify(ctx.api.hybrisDecision([
    { author: "nadiiw", role: "Cittadino", text: "Grazie, attendo la valutazione", postedAt: null, postUrl: null },
    { author: "fablock_", role: "Moderatore", text: APPROVED, postedAt: "2026-11-27T17:52:00.000Z", postUrl: "https://zeroroleplay.it/forum/threads/x.1/#post-4" },
    { author: "perro_sahur", role: "Cittadino", text: "Grazie mille, procediamo", postedAt: null, postUrl: null },
  ])));
  assert.equal(d.outcome, "APPROVATA");
  assert.equal(d.author, "fablock_");
  assert.equal(d.role, "Moderatore");
  assert.equal(d.deadline, "2026-12-04");
  assert.equal(d.postUrl, "https://zeroroleplay.it/forum/threads/x.1/#post-4");
  assert.ok(d.text.startsWith("Salve @perro_sahur!"));
});

test("cancellations are recognised; members' comments and undecided staff replies are not decisions", () => {
  const one = (text, role = "Moderatore") => JSON.parse(JSON.stringify(ctx.api.hybrisDecision([{ author: "mod", role, text, postedAt: null, postUrl: null }])));
  assert.equal(one("La richiesta è stata rifiutata: motivi insufficienti.").outcome, "ANNULLATA");
  assert.equal(one("L'abbattimento è stato annullato in quanto comunicato in game.").outcome, "ANNULLATA");
  assert.equal(one("Richiesta non approvata, manca la clip.").outcome, "ANNULLATA");
  assert.equal(one("Kill approvata unicamente su Mario.").outcome, "APPROVATA");
  assert.equal(one("Abbiamo preso in carico la richiesta."), null);
  assert.equal(one("L'abbattimento è stato approvato.", "Cittadino"), null);
});

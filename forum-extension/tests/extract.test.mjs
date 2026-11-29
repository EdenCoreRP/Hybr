// node --test forum-extension/tests
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const ctx = {};
vm.createContext(ctx);
const dir = new URL("..", import.meta.url);
for (const f of ["shared.js", "extract.js"]) vm.runInContext(readFileSync(new URL(f, dir), "utf8"), ctx);
vm.runInContext("this.api = { hybrisBuildDraft, hybrisDetectStatus, HYBRIS_DEFAULTS, hybrisIsVideoUrl };", ctx);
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

test("status keywords, final state first", () => {
  const k = HYBRIS_DEFAULTS.keywords;
  assert.equal(hybrisDetectStatus("[Approvata] Abbattimento", k), "APPROVATA");
  assert.equal(hybrisDetectStatus("Annullata (era: Approvata)", k), "ANNULLATA");
  assert.equal(hybrisDetectStatus("Richiedi approvazione azione", k), null);
  assert.equal(hybrisDetectStatus("Disapprovata", k), null);
});

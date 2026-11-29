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

test("status keywords, final state first", () => {
  const k = HYBRIS_DEFAULTS.keywords;
  assert.equal(hybrisDetectStatus("[Approvata] Abbattimento", k), "APPROVATA");
  assert.equal(hybrisDetectStatus("Annullata (era: Approvata)", k), "ANNULLATA");
  assert.equal(hybrisDetectStatus("Richiedi approvazione azione", k), null);
  assert.equal(hybrisDetectStatus("Disapprovata", k), null);
});

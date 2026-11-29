// Packs forum-extension/ into frontend/public/downloads/hybris-forum-extension.zip (stored, no
// compression: the files are small and this needs no dependency). Runs in the frontend build.
//
// The portal address is pre-filled in the extension's options when known: HYBRIS_URL, or on Vercel the
// project's production domain. Members then only paste their token.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "forum-extension");
const out = join(root, "frontend", "public", "downloads", "hybris-forum-extension.zip");

const rawUrl = process.env.HYBRIS_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
const portal = rawUrl ? new URL(rawUrl).origin : null;
if (portal && !portal.startsWith("https://")) throw new Error(`HYBRIS_URL must be https: ${portal}`);

/** shared.js with the default portal address filled in. */
function prefill(data) {
  const text = data.toString("utf8");
  if (!text.includes('baseUrl: "",')) throw new Error('forum-extension/shared.js: default `baseUrl: "",` not found');
  return Buffer.from(text.replace('baseUrl: "",', `baseUrl: ${JSON.stringify(portal)},`));
}

/**
 * manifest.json for a known portal: access to HYBRIS granted at install (no permission prompt) and
 * bridge.js on HYBRIS, so Profilo → "Collega l'estensione" links it without copying a token.
 */
function portalManifest(data) {
  const m = JSON.parse(data.toString("utf8"));
  m.host_permissions = [`${portal}/*`];
  m.content_scripts = [...m.content_scripts, { matches: [`${portal}/*`], js: ["bridge.js"], run_at: "document_idle" }];
  return Buffer.from(`${JSON.stringify(m, null, 2)}\n`);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === "tests" || name.startsWith(".")) return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Fixed timestamp (1 Jan 2026) so the archive is identical between builds.
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

const locals = [];
const centrals = [];
let offset = 0;
for (const file of walk(src).sort()) {
  const name = Buffer.from(`hybris-forum-extension/${relative(src, file).split(sep).join("/")}`, "utf8");
  const raw = readFileSync(file);
  const rel = relative(src, file);
  const data = !portal ? raw : rel === "shared.js" ? prefill(raw) : rel === "manifest.json" ? portalManifest(raw) : raw;
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt16LE(DOS_TIME, 10);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(DOS_TIME, 12);
  central.writeUInt16LE(DOS_DATE, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  locals.push(local, name, data);
  centrals.push(central, name);
  offset += local.length + name.length + data.length;
}
const centralDir = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(centrals.length / 2, 8);
end.writeUInt16LE(centrals.length / 2, 10);
end.writeUInt32LE(centralDir.length, 12);
end.writeUInt32LE(offset, 16);

mkdirSync(join(out, ".."), { recursive: true });
writeFileSync(out, Buffer.concat([...locals, centralDir, end]));
console.log(`packed ${centrals.length / 2} files -> ${relative(root, out)}${portal ? ` (portale: ${portal})` : ""}`);

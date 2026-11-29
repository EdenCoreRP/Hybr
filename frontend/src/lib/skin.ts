"use client";

/**
 * A skin ready to draw. `mask[y * 64 + x]` is 1 where the (cleaned) texture has a pixel: the 3D
 * model uses it to give the outer layer's pixels their sides.
 */
export type LoadedSkin = {
  image: ImageBitmap;
  model: "classic" | "slim";
  objectUrl: string;
  /** The same texture, darker: the sides of the outer layer's pixels (no CSS filter, which is slow on many elements). */
  sideUrl: string;
  legacy: boolean;
  mask: Uint8Array;
};

// One request per UUID per page lifetime, shared by every avatar on screen.
const cache = new Map<string, Promise<LoadedSkin | null>>();

/** Outer-layer areas of the 64x64 texture (hat, jacket, sleeves, trousers); 64x32 skins only have the hat. */
function isOuterLayer(x: number, y: number, legacy: boolean): boolean {
  if (y < 16) return x >= 32; // hat
  if (legacy) return false;
  if (y >= 32 && y < 48) return x < 56; // right trouser, jacket, right sleeve
  if (y >= 48) return x < 16 || x >= 48; // left trouser, left sleeve
  return false;
}

/**
 * Whole pixels, like in game: the base layer is always solid and every outer-layer pixel is either
 * fully there or not at all (no half-transparent pixels painted on only part of the model).
 */
async function solidify(source: ImageBitmap): Promise<{ blob: Blob; sideBlob: Blob; mask: Uint8Array }> {
  const w = source.width;
  const h = source.height;
  const legacy = h === 32;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;
  // Old 64x32 skins often fill the hat area with a solid colour: the game then ignores it.
  let hatSolid = legacy;
  for (let y = 0; y < 16 && hatSolid; y++) for (let x = 32; x < 64; x++) if (px[(y * w + x) * 4 + 3]! < 128) hatSolid = false;
  const mask = new Uint8Array(64 * 64);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = (y * w + x) * 4 + 3;
      const outer = isOuterLayer(x, y, legacy);
      px[a] = outer ? (px[a]! >= 128 && !hatSolid ? 255 : 0) : 255;
      if (x < 64 && y < 64) mask[y * 64 + x] = px[a] ? 1 : 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  for (let i = 0; i < px.length; i += 4) {
    px[i] = Math.round(px[i]! * 0.72);
    px[i + 1] = Math.round(px[i + 1]! * 0.72);
    px[i + 2] = Math.round(px[i + 2]! * 0.72);
  }
  ctx.putImageData(img, 0, 0);
  return { blob, sideBlob: await canvas.convertToBlob({ type: "image/png" }), mask };
}

export function loadSkin(uuid: string): Promise<LoadedSkin | null> {
  let p = cache.get(uuid);
  if (!p) {
    p = (async () => {
      const res = await fetch(`/api/minecraft/skins/${uuid}`, { credentials: "same-origin" });
      if (!res.ok) return null;
      const original = await createImageBitmap(await res.blob());
      const { blob, sideBlob, mask } = await solidify(original);
      const image = await createImageBitmap(blob);
      return {
        image,
        model: res.headers.get("x-skin-model") === "slim" ? ("slim" as const) : ("classic" as const),
        objectUrl: URL.createObjectURL(blob),
        sideUrl: URL.createObjectURL(sideBlob),
        legacy: image.height === 32,
        mask,
      };
    })().catch(() => null);
    cache.set(uuid, p);
  }
  return p;
}

type Rect = [sx: number, sy: number, w: number, h: number];

function blit(ctx: CanvasRenderingContext2D, img: ImageBitmap, src: Rect, dx: number, dy: number, mirror = false) {
  const [sx, sy, w, h] = src;
  if (!mirror) {
    ctx.drawImage(img, sx, sy, w, h, dx, dy, w, h);
    return;
  }
  ctx.save();
  ctx.translate(dx + w, dy);
  ctx.scale(-1, 1);
  ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  ctx.restore();
}

/** 8x8 face plus hat layer. */
export function drawHead(ctx: CanvasRenderingContext2D, skin: LoadedSkin) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 8, 8);
  blit(ctx, skin.image, [8, 8, 8, 8], 0, 0);
  blit(ctx, skin.image, [40, 8, 8, 8], 0, 0);
}

/**
 * Front view of the whole body on a 16x32 grid. Modern 64x64 skins have separate left limbs and
 * overlay layers; legacy 64x32 skins mirror the right limbs. Slim models have 3px arms.
 */
export function drawBody(ctx: CanvasRenderingContext2D, skin: LoadedSkin) {
  const img = skin.image;
  const arm = skin.model === "slim" ? 3 : 4;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 32);

  // base layer
  blit(ctx, img, [8, 8, 8, 8], 4, 0); // head
  blit(ctx, img, [20, 20, 8, 12], 4, 8); // torso
  blit(ctx, img, [44, 20, arm, 12], 4 - arm, 8); // right arm (viewer's left)
  blit(ctx, img, [4, 20, 4, 12], 4, 20); // right leg
  if (skin.legacy) {
    blit(ctx, img, [44, 20, arm, 12], 12, 8, true);
    blit(ctx, img, [4, 20, 4, 12], 8, 20, true);
  } else {
    blit(ctx, img, [36, 52, arm, 12], 12, 8); // left arm
    blit(ctx, img, [20, 52, 4, 12], 8, 20); // left leg
  }

  // overlay layer
  blit(ctx, img, [40, 8, 8, 8], 4, 0); // hat
  if (!skin.legacy) {
    blit(ctx, img, [20, 36, 8, 12], 4, 8); // jacket
    blit(ctx, img, [44, 36, arm, 12], 4 - arm, 8); // right sleeve
    blit(ctx, img, [52, 52, arm, 12], 12, 8); // left sleeve
    blit(ctx, img, [4, 36, 4, 12], 4, 20); // right trouser
    blit(ctx, img, [4, 52, 4, 12], 8, 20); // left trouser
  }
}

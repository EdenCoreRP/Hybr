"use client";

export type LoadedSkin = { image: ImageBitmap; model: "classic" | "slim"; objectUrl: string; legacy: boolean };

// One request per UUID per page lifetime, shared by every avatar on screen.
const cache = new Map<string, Promise<LoadedSkin | null>>();

export function loadSkin(uuid: string): Promise<LoadedSkin | null> {
  let p = cache.get(uuid);
  if (!p) {
    p = (async () => {
      const res = await fetch(`/api/minecraft/skins/${uuid}`, { credentials: "same-origin" });
      if (!res.ok) return null;
      const blob = await res.blob();
      const image = await createImageBitmap(blob);
      return {
        image,
        model: res.headers.get("x-skin-model") === "slim" ? ("slim" as const) : ("classic" as const),
        objectUrl: URL.createObjectURL(blob),
        legacy: image.height === 32,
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

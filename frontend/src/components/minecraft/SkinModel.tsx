"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { loadSkin, type LoadedSkin } from "@/lib/skin";

/*
 * Minecraft player model built from CSS 3D boxes textured with the real skin. No WebGL, so any
 * number of models can be on screen.
 *  - entrance: spins up into place when it appears;
 *  - idle: slow sway, breathing arms, head looking around (walks while the closest `.group` is hovered);
 *  - drag: spin it with mouse or finger, it keeps turning with momentum while the arms and legs swing
 *    out with the speed and the head lags behind, then it settles back into idle.
 */

type Framing = "full" | "bust" | "head";
type Uv = [number, number];

const FACE_SHADE: Record<string, string> = {
  front: "transparent",
  back: "rgb(0 0 0 / 0.32)",
  right: "rgb(0 0 0 / 0.2)",
  left: "rgb(0 0 0 / 0.2)",
  top: "rgb(255 255 255 / 0.07)",
  bottom: "rgb(0 0 0 / 0.42)",
};

type Face = { name: string; fx: number; fy: number; fw: number; fh: number; sw: number; sh: number; transform: string };

/**
 * The sides of the outer layer's pixels, so each one is a small solid block (like "3D layers") and
 * not a coloured square floating on one face. Sides are textured with the pixels' own column/row,
 * grouped in strips, and added only where a pixel is exposed (its neighbour on that side is empty
 * or it sits on the face's border). Border strips are set a hair inside, so they never flicker
 * against the next face's pixels.
 */
function PixelSides({ f, skin, kx, ky, depth }: { f: Face; skin: LoadedSkin; kx: number; ky: number; depth: number }) {
  const texH = skin.legacy ? 32 : 64;
  const solid = (i: number, j: number) => i >= 0 && j >= 0 && i < f.fw && j < f.fh && skin.mask[(f.fy + j) * 64 + f.fx + i] === 1;
  // Pre-darkened copy of the skin: sides look shaded without a CSS filter on each strip.
  const url = `url("${skin.sideUrl}")`;
  const INSET = 0.6;
  const sides: React.ReactNode[] = [];

  // Vertical lines between columns: the side of column `c`, where the pixel across the line is empty.
  for (let line = 0; line <= f.fw; line++) {
    for (const c of [line - 1, line]) {
      if (c < 0 || c >= f.fw) continue;
      const across = c === line - 1 ? line : line - 1;
      const exposed = (j: number) => solid(c, j) && !solid(across, j);
      for (let j = 0; j < f.fh; ) {
        if (!exposed(j)) {
          j++;
          continue;
        }
        const j0 = j;
        while (j < f.fh && exposed(j)) j++;
        const x = line * kx + (line === 0 ? INSET : line === f.fw ? -INSET : 0);
        sides.push(
          <div
            key={`v${line}-${c}-${j0}`}
            className="mc-side"
            style={{
              left: x,
              top: j0 * ky,
              width: depth,
              height: (j - j0) * ky,
              transformOrigin: "0 50%",
              transform: "rotateY(90deg)",
              backgroundImage: url,
              backgroundSize: `${64 * depth}px ${texH * ky}px`,
              backgroundPosition: `${-(f.fx + c) * depth}px ${-(f.fy + j0) * ky}px`,
            }}
          />,
        );
      }
    }
  }

  // Horizontal lines between rows: the side of row `r`.
  for (let line = 0; line <= f.fh; line++) {
    for (const r of [line - 1, line]) {
      if (r < 0 || r >= f.fh) continue;
      const across = r === line - 1 ? line : line - 1;
      const exposed = (i: number) => solid(i, r) && !solid(i, across);
      for (let i = 0; i < f.fw; ) {
        if (!exposed(i)) {
          i++;
          continue;
        }
        const i0 = i;
        while (i < f.fw && exposed(i)) i++;
        const y = line * ky + (line === 0 ? INSET : line === f.fh ? -INSET : 0);
        sides.push(
          <div
            key={`h${line}-${r}-${i0}`}
            className="mc-side"
            style={{
              left: i0 * kx,
              top: y,
              width: (i - i0) * kx,
              height: depth,
              transformOrigin: "50% 0",
              transform: "rotateX(-90deg)",
              backgroundImage: url,
              backgroundSize: `${64 * kx}px ${texH * depth}px`,
              backgroundPosition: `${-(f.fx + i0) * kx}px ${-(f.fy + r) * depth}px`,
            }}
          />,
        );
      }
    }
  }
  return <>{sides}</>;
}

function Box({ w, h, d, uv, skin, u, mirror = false, overlay = false, solidPixels = false }: { w: number; h: number; d: number; uv: Uv; skin: LoadedSkin; u: number; mirror?: boolean; overlay?: boolean; solidPixels?: boolean }) {
  const [x, y] = uv;
  // The outer layer sits half a pixel off every side, like in game.
  const t = overlay ? u / 2 : 0;
  const W = w * u + 2 * t;
  const H = h * u + 2 * t;
  const D = d * u + 2 * t;
  const texH = skin.legacy ? 32 : 64;
  const faces: Face[] = [
    { name: "front", fx: x + d, fy: y + d, fw: w, fh: h, sw: W, sh: H, transform: `translateZ(${D / 2}px)` },
    { name: "back", fx: x + 2 * d + w, fy: y + d, fw: w, fh: h, sw: W, sh: H, transform: `rotateY(180deg) translateZ(${D / 2}px)` },
    { name: "right", fx: x, fy: y + d, fw: d, fh: h, sw: D, sh: H, transform: `rotateY(-90deg) translateZ(${W / 2}px)` },
    { name: "left", fx: x + d + w, fy: y + d, fw: d, fh: h, sw: D, sh: H, transform: `rotateY(90deg) translateZ(${W / 2}px)` },
    { name: "top", fx: x + d, fy: y, fw: w, fh: d, sw: W, sh: D, transform: `rotateX(90deg) translateZ(${H / 2}px)` },
    { name: "bottom", fx: x + d + w, fy: y, fw: w, fh: d, sw: W, sh: D, transform: `rotateX(-90deg) translateZ(${H / 2}px)` },
  ];
  return (
    <div className="mc-box" style={{ width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2, transform: mirror ? "scaleX(-1)" : undefined }}>
      {faces.map((f) => {
        // Size of one texture pixel on this face (the outer layer's faces are a little bigger).
        const kx = f.sw / f.fw;
        const ky = f.sh / f.fh;
        return (
          <div
            key={f.name}
            className={overlay ? "mc-face mc-layer" : "mc-face"}
            style={{
              width: f.sw,
              height: f.sh,
              left: (W - f.sw) / 2,
              top: (H - f.sh) / 2,
              transform: f.transform,
              backgroundImage: `url("${skin.objectUrl}")`,
              backgroundSize: `${64 * kx}px ${texH * ky}px`,
              backgroundPosition: `${-f.fx * kx}px ${-f.fy * ky}px`,
              boxShadow: overlay ? undefined : `inset 0 0 0 9999px ${FACE_SHADE[f.name]}`,
            }}
          >
            {overlay && solidPixels && <PixelSides f={f} skin={skin} kx={kx} ky={ky} depth={t} />}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A limb or head: positioned at its joint, the box hangs from it so rotations pivot correctly.
 * `react` is the drag reaction (CSS variables set while spinning), `className` the idle/walk keyframes.
 */
function Part({ x, y, offsetY, react = "", className = "", children }: { x: number; y: number; offsetY: number; react?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className="mc-joint" style={{ transform: `translate3d(${x}px, ${y}px, 0) ${react}` }}>
      <div className={`mc-joint ${className}`}>
        <div className="mc-joint" style={{ transform: `translate3d(0, ${offsetY}px, 0)` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function Model({ skin, u, framing }: { skin: LoadedSkin; u: number; framing: Framing }) {
  const aw = skin.model === "slim" ? 3 : 4;
  const modern = !skin.legacy;
  // Pixel sides (hundreds of extra elements per model) only on the big full-body model, one per
  // page: on cards, lists and heads they would cost a lot of frames for detail too small to see.
  const solid = framing === "full" && u >= 5;
  const head = (
    <Part x={0} y={-24 * u} offsetY={-4 * u} react="rotateY(var(--lag))" className="mc-anim-head">
      <Box w={8} h={8} d={8} uv={[0, 0]} skin={skin} u={u} />
      <Box w={8} h={8} d={8} uv={[32, 0]} skin={skin} u={u} overlay solidPixels={solid} />
    </Part>
  );
  if (framing === "head") return head;
  const armX = 4 + aw / 2;
  return (
    <>
      {head}
      <Part x={0} y={-18 * u} offsetY={0}>
        <Box w={8} h={12} d={4} uv={[16, 16]} skin={skin} u={u} />
        {modern && <Box w={8} h={12} d={4} uv={[16, 32]} skin={skin} u={u} overlay solidPixels={solid} />}
      </Part>
      {/* Character's right arm is on the viewer's left; spinning throws both arms outwards. */}
      <Part x={-armX * u} y={-22 * u} offsetY={4 * u} react="rotateZ(var(--fling))" className="mc-anim-arm-r">
        <Box w={aw} h={12} d={4} uv={[40, 16]} skin={skin} u={u} />
        {modern && <Box w={aw} h={12} d={4} uv={[40, 32]} skin={skin} u={u} overlay solidPixels={solid} />}
      </Part>
      <Part x={armX * u} y={-22 * u} offsetY={4 * u} react="rotateZ(calc(-1 * var(--fling)))" className="mc-anim-arm-l">
        {modern ? <Box w={aw} h={12} d={4} uv={[32, 48]} skin={skin} u={u} /> : <Box w={aw} h={12} d={4} uv={[40, 16]} skin={skin} u={u} mirror />}
        {modern && <Box w={aw} h={12} d={4} uv={[48, 48]} skin={skin} u={u} overlay solidPixels={solid} />}
      </Part>
      <Part x={-2 * u} y={-12 * u} offsetY={6 * u} react="rotateZ(calc(0.3 * var(--fling)))" className="mc-anim-leg-r">
        <Box w={4} h={12} d={4} uv={[0, 16]} skin={skin} u={u} />
        {modern && <Box w={4} h={12} d={4} uv={[0, 32]} skin={skin} u={u} overlay solidPixels={solid} />}
      </Part>
      <Part x={2 * u} y={-12 * u} offsetY={6 * u} react="rotateZ(calc(-0.3 * var(--fling)))" className="mc-anim-leg-l">
        {modern ? <Box w={4} h={12} d={4} uv={[16, 48]} skin={skin} u={u} /> : <Box w={4} h={12} d={4} uv={[0, 16]} skin={skin} u={u} mirror />}
        {modern && <Box w={4} h={12} d={4} uv={[0, 48]} skin={skin} u={u} overlay solidPixels={solid} />}
      </Part>
    </>
  );
}

function Silhouette({ framing }: { framing: Framing }) {
  if (framing === "head") return <div className="skeleton absolute inset-[18%] rounded-[10%]" />;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-end pb-[6%]">
      <div className="skeleton aspect-square w-[34%] rounded-[8%]" />
      <div className="mt-[3%] flex w-[68%] gap-[3%]">
        <div className="skeleton h-full w-[22%] rounded-[6%]" style={{ aspectRatio: "1 / 3" }} />
        <div className="skeleton w-[44%] rounded-[6%]" style={{ aspectRatio: "2 / 3" }} />
        <div className="skeleton h-full w-[22%] rounded-[6%]" style={{ aspectRatio: "1 / 3" }} />
      </div>
    </div>
  );
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Drag-to-spin physics. Writes CSS variables on the scene each frame (no React re-renders) and stops
 * its animation loop once the model has settled. A drag never turns into a click on a surrounding link.
 */
function useSpin(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef({ yaw: 0, pitch: 0, vel: 0, fling: 0, lag: 0, dragging: false, pending: false, moved: false, x: 0, y: 0, id: -1, frame: 0 });

  useEffect(() => {
    const s = st.current;
    return () => cancelAnimationFrame(s.frame);
  }, []);

  function paint() {
    const el = ref.current;
    const s = st.current;
    if (!el) return;
    el.style.setProperty("--drag-yaw", `${s.yaw.toFixed(2)}deg`);
    el.style.setProperty("--drag-pitch", `${s.pitch.toFixed(2)}deg`);
    el.style.setProperty("--fling", `${s.fling.toFixed(2)}deg`);
    el.style.setProperty("--lag", `${s.lag.toFixed(2)}deg`);
  }

  function step() {
    const s = st.current;
    if (s.dragging) {
      s.vel *= 0.82; // holding still while pressed slows it down
    } else {
      s.yaw += s.vel;
      s.vel *= 0.94; // momentum after release
      s.pitch *= 0.88; // tilt springs back
    }
    s.fling += (Math.min(58, Math.abs(s.vel) * 2.8) - s.fling) * 0.2;
    s.lag += (clamp(-s.vel * 1.7, -32, 32) - s.lag) * 0.16;
    const settled = !s.dragging && Math.abs(s.vel) < 0.02 && s.fling < 0.05 && Math.abs(s.lag) < 0.05 && Math.abs(s.pitch) < 0.05;
    if (settled) {
      s.vel = s.fling = s.lag = s.pitch = 0;
      s.frame = 0;
    } else {
      s.frame = requestAnimationFrame(step);
    }
    paint();
  }

  function kick() {
    if (!st.current.frame) st.current.frame = requestAnimationFrame(step);
  }

  const handlers = {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      Object.assign(st.current, { pending: true, moved: false, x: e.clientX, y: e.clientY, id: e.pointerId });
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const s = st.current;
      if (s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.dragging) {
        if (!s.pending || (Math.abs(dx) < 4 && Math.abs(dy) < 4)) return;
        // On touch screens a mostly vertical swipe is a page scroll, not a spin.
        if (e.pointerType !== "mouse" && Math.abs(dy) > Math.abs(dx)) {
          s.pending = false;
          return;
        }
        s.dragging = true;
        s.moved = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("mc-dragging");
        kick();
      }
      s.x = e.clientX;
      s.y = e.clientY;
      const dv = dx * 0.75;
      s.yaw += dv;
      s.vel = clamp(s.vel * 0.45 + dv * 0.55, -18, 18);
      s.pitch = clamp(s.pitch - dy * 0.35, -26, 26);
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      const s = st.current;
      if (s.id !== e.pointerId) return;
      s.pending = false;
      s.id = -1;
      if (s.dragging) {
        s.dragging = false;
        e.currentTarget.classList.remove("mc-dragging");
        kick();
      }
    },
    onClickCapture(e: MouseEvent<HTMLDivElement>) {
      if (!st.current.moved) return;
      st.current.moved = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onDragStart(e: React.DragEvent<HTMLDivElement>) {
      e.preventDefault();
    },
  };

  return { ref, handlers: enabled ? { ...handlers, onPointerCancel: handlers.onPointerUp, onLostPointerCapture: handlers.onPointerUp } : {} };
}

export function SkinModel({
  uuid,
  name,
  width,
  height,
  framing = "full",
  animate = "hover",
  yaw = -28,
  interactive = framing !== "head",
  className = "",
}: {
  uuid: string | null | undefined;
  name: string;
  width: number;
  height: number;
  framing?: Framing;
  /** "hover": idle, walks while an ancestor `.group` is hovered. */
  animate?: "idle" | "walk" | "hover";
  yaw?: number;
  /** Drag to spin (default for bust and full body). */
  interactive?: boolean;
  className?: string;
}) {
  const [skin, setSkin] = useState<LoadedSkin | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">(uuid ? "loading" : "missing");
  const spin = useSpin(interactive && state === "ready");

  // Off screen, the idle animations stop (`.mc-off` pauses them): a long list of members only
  // animates the avatars you can see.
  useEffect(() => {
    const el = spin.ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => el.classList.toggle("mc-off", !entry!.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, [spin.ref]);

  useEffect(() => {
    if (!uuid) {
      setState("missing");
      return;
    }
    let alive = true;
    setState("loading");
    loadSkin(uuid).then((s) => {
      if (!alive) return;
      setSkin(s);
      setState(s ? "ready" : "missing");
    });
    return () => {
      alive = false;
    };
  }, [uuid]);

  // Pixel unit, feet position and turning point for each framing (the model is 32 units tall).
  // One texture pixel = a whole number of screen pixels, so each skin pixel is drawn whole and no
  // sliver of the neighbouring texture shows at the edges of a face.
  const raw = framing === "full" ? height / 36 : framing === "bust" ? height / 21 : height / 12.5;
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const u = Math.max(1, Math.round(raw * dpr)) / dpr;
  // Head framing: the head's center (28 units above the feet) sits in the middle of the box.
  const feetY = framing === "full" ? height - 2 * u : framing === "bust" ? height + 13.5 * u : height / 2 + 28 * u;
  const pivot = framing === "full" ? 16 * u : framing === "bust" ? 24 * u : 28 * u;

  const style = { width, height, "--yaw": `${yaw}deg`, "--pivot": `${pivot}px` } as CSSProperties;
  const ready = state === "ready" && skin;
  return (
    <div
      ref={spin.ref}
      className={`mc-scene mc-${animate} ${framing === "full" ? "mc-free" : ""} ${interactive && ready ? "mc-interactive" : ""} ${className}`}
      style={style}
      role="img"
      aria-label={interactive ? `Skin di ${name}, trascina per ruotare` : `Skin di ${name}`}
      {...spin.handlers}
    >
      {ready ? (
        <div className="mc-root" style={{ transform: `translate3d(${width / 2}px, ${feetY}px, 0)` }}>
          <div className="mc-enter">
            <div className="mc-drag">
              <div className="mc-model">
                <Model skin={skin} u={u} framing={framing} />
              </div>
            </div>
          </div>
        </div>
      ) : state === "loading" ? (
        <Silhouette framing={framing} />
      ) : (
        <div className="mc-missing absolute inset-0 opacity-40">
          <Silhouette framing={framing} />
        </div>
      )}
    </div>
  );
}

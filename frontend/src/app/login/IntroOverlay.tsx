"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SEEN_KEY = "hybris.intro.seen";
const MAX_DURATION_MS = 4500;

/**
 * Entrance animation, once per browser session. The overlay is pure black like the clip itself, so
 * the fade-out into the #080808 page has no visible seam. Click or Escape skips it.
 */
export function IntroOverlay() {
  const [phase, setPhase] = useState<"playing" | "leaving" | "done">("playing");
  const video = useRef<HTMLVideoElement>(null);

  const finish = useCallback(() => {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      // storage disabled: the intro simply plays again next time
    }
    setPhase((p) => (p === "playing" ? "leaving" : p));
  }, []);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      seen = false;
    }
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("done");
      return;
    }
    video.current?.play().catch(finish);
    const safety = setTimeout(finish, MAX_DURATION_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(safety);
      window.removeEventListener("keydown", onKey);
    };
  }, [finish]);

  useEffect(() => {
    if (phase !== "leaving") return;
    const t = setTimeout(() => setPhase("done"), 700);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === "done") return null;
  return (
    <div
      className={`fixed inset-0 z-50 grid cursor-pointer place-items-center bg-black transition-opacity duration-700 ease-out ${phase === "leaving" ? "pointer-events-none opacity-0" : "opacity-100"}`}
      onClick={finish}
      aria-hidden="true"
    >
      <video
        ref={video}
        src="/brand/intro.mp4"
        muted
        playsInline
        preload="auto"
        onEnded={finish}
        onError={finish}
        className="w-[min(860px,100vw)] max-w-none"
      />
    </div>
  );
}

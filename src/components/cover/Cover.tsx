"use client";
import { useEffect, useRef, useState } from "react";
import { Leaf, Logo } from "@/components/ui";
import type { CoverScene } from "./scene";

/**
 * The picture on the first page. The flat one is there at once; the 3D one takes its place when it is ready.
 * It stays flat when someone asked their phone for less motion or less data, or when the browser cannot draw 3D.
 * After the papers are tidy nothing moves by itself. It follows a finger or the mouse, and a tap plays it again.
 */
export function Cover() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current!, box = el.parentElement!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    let scene: CoverScene | undefined, length = 0, over = false, frame = 0, last = 0, clock = 0, seen = true;
    const tilt = { x: 0, y: 0 }, aim = { x: 0, y: 0 };

    function step(now: number) {
      frame = 0;
      if (!scene || !seen || document.hidden) return;
      const dt = Math.min((now - last) / 1000, 0.05); last = now; clock = Math.min(clock + dt, length);
      const k = 1 - Math.exp(-dt * 9);
      tilt.x += (aim.x - tilt.x) * k; tilt.y += (aim.y - tilt.y) * k;
      scene.draw(clock, tilt);
      if (clock < length || Math.abs(aim.x - tilt.x) + Math.abs(aim.y - tilt.y) > 0.002) frame = requestAnimationFrame(step);
    }
    const wake = () => { if (scene && !frame) { last = performance.now(); frame = requestAnimationFrame(step); } };
    const look = (e: PointerEvent) => { const r = box.getBoundingClientRect(); aim.x = ((e.clientX - r.left) / r.width) * 2 - 1; aim.y = ((e.clientY - r.top) / r.height) * 2 - 1; wake(); };
    const rest = () => { aim.x = aim.y = 0; wake(); };
    const again = () => { if (clock >= length) { clock = 0; wake(); } };
    const flat = () => { cancelAnimationFrame(frame); frame = 0; scene?.end(); scene = undefined; setReady(false); };
    const size = new ResizeObserver(() => { scene?.resize(); wake(); });
    const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); });

    async function open() {
      if (scene || calm.matches || saving) return;
      try {
        const m = await import("./scene");
        const made = over ? undefined : await m.openScene(el);
        if (over || calm.matches) return made?.end();
        scene = made; length = m.LENGTH; clock = 0;
        scene!.draw(0, tilt);
        setReady(true); wake();
      } catch { /* no 3D here: the flat picture stays */ }
    }
    const change = () => { if (calm.matches) flat(); };
    // The words and the buttons come first
    const later = window.setTimeout(open, 200);
    size.observe(box); view.observe(box);
    box.addEventListener("pointermove", look); box.addEventListener("pointerleave", rest); box.addEventListener("click", again);
    document.addEventListener("visibilitychange", wake); calm.addEventListener("change", change); el.addEventListener("webglcontextlost", flat);
    return () => {
      over = true; clearTimeout(later); size.disconnect(); view.disconnect();
      box.removeEventListener("pointermove", look); box.removeEventListener("pointerleave", rest); box.removeEventListener("click", again);
      document.removeEventListener("visibilitychange", wake); calm.removeEventListener("change", change); el.removeEventListener("webglcontextlost", flat);
      cancelAnimationFrame(frame); scene?.end();
    };
  }, []);

  return (
    <div className={`cover${ready ? " deep" : ""}`}>
      <Leaf color="#00C4A7" className="one" /><Leaf color="#C6A4E8" className="two" /><span className="dot" />
      <canvas ref={canvas} aria-hidden="true" />
      <Logo onDark />
    </div>
  );
}

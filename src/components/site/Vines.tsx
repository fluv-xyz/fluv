"use client";

import { useEffect, useRef } from "react";
import { rng } from "@/lib/pixel";

/*
 * Orange pixel vines around a box (the reference's ivy frame, redrawn by our own code): a wavy stem along the border with
 * small pixel leaves; a few leaves flicker like a flame. Decorative only (aria-hidden); the box content never depends on it.
 */
export function Vines({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const P = 3; // css px per art pixel
    let leaves: { x: number; y: number; s: number; f: boolean }[] = [];
    let stem: [number, number][] = [];
    const build = () => {
      const w = (c.width = Math.ceil(c.clientWidth / P));
      const h = (c.height = Math.ceil(c.clientHeight / P));
      const r = rng(w * 31 + h);
      stem = [];
      leaves = [];
      const m = 6;
      const per = 2 * (w + h);
      for (let d = 0; d < per; d += 1) {
        let x: number, y: number;
        if (d < w) [x, y] = [d, m];
        else if (d < w + h) [x, y] = [w - m, d - w];
        else if (d < 2 * w + h) [x, y] = [w - (d - w - h), h - m];
        else [x, y] = [m, h - (d - 2 * w - h)];
        const wob = Math.round(Math.sin(d / 7) * 2);
        const px = x === m || x === w - m ? x + wob : x;
        const py = y === m || y === h - m ? y + wob : y;
        stem.push([px, py]);
        if (d % 9 === 0 && r() < 0.8) leaves.push({ x: px + Math.round((r() - 0.5) * 8), y: py + Math.round((r() - 0.5) * 8), s: 2 + Math.floor(r() * 3), f: r() < 0.15 });
      }
    };
    const leaf = (x: number, y: number, s: number, bright: boolean) => {
      ctx.fillStyle = bright ? "#f69a5b" : "#ed670f";
      for (let k = -s; k <= s; k++) {
        const span = s - Math.abs(k);
        ctx.fillRect(x - span, y + k, span * 2 + 1, 1);
      }
      ctx.fillStyle = "#532304";
      ctx.fillRect(x, y - s + 1, 1, s * 2 - 1);
    };
    let t = 0;
    const draw = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = "#a9480b";
      for (const [x, y] of stem) ctx.fillRect(x, y, 1, 1);
      for (const l of leaves) leaf(l.x, l.y, l.f && !reduced ? l.s + (t % 3 === 1 ? 1 : 0) : l.s, l.f && t % 2 === 0);
    };
    build();
    draw();
    const ro = new ResizeObserver(() => {
      build();
      draw();
    });
    ro.observe(c);
    const id = reduced
      ? 0
      : window.setInterval(() => {
          if (document.visibilityState !== "visible") return;
          t++;
          draw();
        }, 380);
    return () => {
      ro.disconnect();
      clearInterval(id);
    };
  }, []);
  return (
    <div className={`relative ${className}`}>
      <canvas ref={ref} className="pointer-events-none absolute inset-[-30px] h-[calc(100%+60px)] w-[calc(100%+60px)]" style={{ imageRendering: "pixelated" }} aria-hidden="true" />
      <div className="relative">{children}</div>
    </div>
  );
}

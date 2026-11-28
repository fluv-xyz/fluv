"use client";

import { useEffect, useRef } from "react";
import { PixelBuf, hex, pine, rng } from "@/lib/pixel";

/*
 * Footer art (MOTION.txt 10): a dithered orange forest drawn by src/lib/pixel.ts, rising into view with a small parallax,
 * with a few "fireflies" blinking. Decorative; paused off screen, static with reduced motion.
 */
const W = 400;
const H = 160;

export function Forest() {
  const ref = useRef<HTMLCanvasElement>(null);
  const fly = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const b = new PixelBuf(W, H);
    const r = rng(4663);
    const bg = hex("#16120f");
    const deep = hex("#3b1b06");
    const or = hex("#ed670f");
    const hi = hex("#f69a5b");
    // sky glow behind the trees
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b.tone(x, y, Math.max(0, (y - 30) / 140) * (0.55 + 0.45 * Math.sin((x / W) * Math.PI)), bg, deep);
    for (let y = 70; y < H; y++) for (let x = 60; x < 340; x++) b.tone(x, y, ((y - 70) / 90) * (1 - Math.abs(x - 200) / 160), deep, or);
    for (let i = 0; i < 26; i++) pine(b, Math.floor(r() * W), H + 4, 50 + Math.floor(r() * 110), bg, i % 3 === 0 ? hi : or, r, 0.1 + r() * 0.22);
    b.toCanvas(c);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const f = fly.current;
    const ctx = f?.getContext("2d");
    if (!f || !ctx || reduced) return;
    f.width = W;
    f.height = H;
    const flies = Array.from({ length: 14 }, () => ({ x: r() * W, y: 60 + r() * 90, p: r() * 6 }));
    let raf = 0;
    let on = false;
    const frame = (now: number) => {
      ctx.clearRect(0, 0, W, H);
      for (const q of flies) {
        const a = 0.5 + 0.5 * Math.sin(now / 600 + q.p);
        if (a < 0.35) continue;
        ctx.fillStyle = `rgba(255,214,170,${a.toFixed(2)})`;
        ctx.fillRect(Math.round(q.x + Math.sin(now / 2000 + q.p) * 6), Math.round(q.y + Math.cos(now / 2600 + q.p) * 4), 1, 1);
      }
      const box = c.getBoundingClientRect();
      const k = Math.max(0, Math.min(1, 1 - box.top / innerHeight));
      c.style.transform = f.style.transform = `translateY(${Math.round((1 - k) * 60)}px)`;
      if (on) raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      on = Boolean(e?.isIntersecting);
      cancelAnimationFrame(raf);
      if (on) raf = requestAnimationFrame(frame);
    });
    io.observe(c);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="relative" aria-hidden="true">
      <canvas ref={ref} className="forest" width={W} height={H} />
      <canvas ref={fly} className="forest pointer-events-none absolute inset-0" />
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BRAND, CHAIN, TOKEN, shortAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive, lensLive } from "@/config/contracts";
import { useChain } from "@/components/site/useChain";
import { useCopy } from "@/components/site/CaCopy";
import { PixelIcon, type PixelIconName } from "@/components/site/PixelIcon";
import { PixelBuf, cloud, hex, pine, rng, terminal, type Rect } from "@/lib/pixel";

/*
 * Signature motion (referensi/recon-ui/MOTION.txt 1-3): a sticky hero. A starfield canvas twinkles behind the headline;
 * below it sits Fluv's evidence terminal, drawn by src/lib/pixel.ts between dithered pines. Scrolling zooms the terminal
 * until its screen fills the view, while the screen prints a boot log built from LIVE values (/api/chain) and then shows
 * the Fluv desktop, whose icons are real links. Without JavaScript, with reduced motion or in a hidden tab, everything is
 * in its final readable state: headline, buttons, the terminal at rest, and the desktop on its screen.
 */

const W = 480;
const H = 270;
const PAL = { black: hex("#000000"), dark: hex("#2a2622"), mid: hex("#8c877f"), light: hex("#ece9e3"), accent: hex("#ed670f") };

function drawScene(c: HTMLCanvasElement): Rect {
  const b = new PixelBuf(W, H);
  const r = rng(28_11);
  cloud(b, 70, 120, 120, PAL.dark, PAL.light, r);
  cloud(b, 420, 96, 110, PAL.dark, PAL.light, r);
  cloud(b, 455, 170, 70, PAL.dark, PAL.mid, r);
  // ground haze
  for (let y = 214; y < H; y++) for (let x = 0; x < W; x++) b.tone(x, y, 0.08 + (y - 214) / 220, PAL.black, PAL.dark);
  const screen = terminal(b, 160, 58, 160, 136, PAL);
  for (const [x, hgt, sh] of [
    [18, 120, 0.7],
    [52, 160, 0.8],
    [96, 112, 0.6],
    [128, 84, 0.5],
    [350, 96, 0.55],
    [384, 150, 0.8],
    [430, 124, 0.7],
    [466, 170, 0.75],
  ] as const)
    pine(b, x, 262, hgt, PAL.black, PAL.light, r, sh);
  b.toCanvas(c);
  return screen;
}

type Line = { t: string; tone?: "ok" | "warn" | "dim" | "acc" };

function bootLines(chain: ReturnType<typeof useChain>["data"]): Line[] {
  const block = chain?.block != null ? `#${chain.block.toLocaleString("en-US")}` : "reading…";
  const eth = chain?.ethUsd ? `$${chain.ethUsd.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "reading…";
  const model = chain?.config ? (chain.config.model ? `model ${chain.config.model.slice(0, 20)}` : "rule-based, no model") : "…";
  const holders = chain?.config ? (chain.config.explorerKey ? "Blockscout PRO API" : "Blockscout, no key set") : "…";
  return [
    { t: `FLUV EVIDENCE TERMINAL · READ-ONLY`, tone: "acc" },
    { t: `------------------------------------------`, tone: "dim" },
    { t: `NETWORK   ${CHAIN.name.toUpperCase()} · ID ${CHAIN.id}` },
    { t: `HEAD      ${block}` },
    { t: `ETH/USD   ${eth} · CHAINLINK` },
    { t: `[ OK ] LENS     ${lensLive() ? `FluvLens ${shortAddress(CONTRACTS.lens)}` : "code in eth_call override"}`, tone: "ok" },
    { t: `[ OK ] MARKET   DexScreener + GeckoTerminal`, tone: "ok" },
    { t: `[ ${chain?.config?.explorerKey ? "OK" : "--"} ] HOLDERS  ${holders}`, tone: chain?.config?.explorerKey ? "ok" : "warn" },
    { t: `[ ${ledgerLive() ? "OK" : "--"} ] LEDGER   ${ledgerLive() ? `FluvReportLedger ${shortAddress(CONTRACTS.ledger)}` : "not deployed yet"}`, tone: ledgerLive() ? "ok" : "warn" },
    { t: `[ -- ] SUMMARY  ${model}`, tone: chain?.config?.model ? "ok" : "warn" },
    { t: `------------------------------------------`, tone: "dim" },
    { t: `READY. PASTE A TOKEN ADDRESS.`, tone: "acc" },
  ];
}

const ICONS: { href: string; label: string; icon: PixelIconName }[] = [
  { href: "/report", label: "Report", icon: "lens" },
  { href: "/feed", label: "Feed", icon: "list" },
  { href: "/ledger", label: "Ledger", icon: "chain" },
  { href: "/method", label: "Method", icon: "book" },
  { href: "/api-docs", label: "API", icon: "plug" },
  { href: "/token", label: BRAND.symbol, icon: "coin" },
];

export function HeroStage() {
  const sec = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLCanvasElement>(null);
  const stars = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [phase, setPhase] = useState<"desk" | "boot">("desk");
  const [shown, setShown] = useState(99);
  const chain = useChain().data;
  const lines = useMemo(() => bootLines(chain), [chain]);
  const { copied, copy } = useCopy(BRAND.ca);
  const [clock, setClock] = useState("");

  useEffect(() => {
    if (scene.current) setRect(drawScene(scene.current));
    const t = () => setClock(new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
    t();
    const id = setInterval(t, 30_000);
    return () => clearInterval(id);
  }, []);

  // Starfield: twinkling pixels + a shooting star; paused off screen and in hidden tabs.
  useEffect(() => {
    const c = stars.current;
    if (!c) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const r = rng(7);
    let w = 0;
    let h = 0;
    let pts: { x: number; y: number; p: number; s: number }[] = [];
    const size = () => {
      w = c.width = Math.ceil(c.clientWidth / 3);
      h = c.height = Math.ceil(c.clientHeight / 3);
      pts = Array.from({ length: Math.round((w * h) / 700) }, () => ({ x: Math.floor(r() * w), y: Math.floor(r() * h), p: r() * 6.28, s: 0.4 + r() * 1.6 }));
    };
    size();
    let raf = 0;
    let visible = true;
    let shoot = { x: -1, y: 0, t: 0 };
    const frame = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const s of pts) {
        const a = reduced ? 0.6 : 0.15 + 0.75 * (0.5 + 0.5 * Math.sin(now / 900 * s.s + s.p));
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
        ctx.fillRect(s.x, s.y, 1, 1);
      }
      // one bright four-point star, as in the reference's sky
      ctx.fillStyle = "#fff";
      const sx = Math.round(w * 0.07);
      const sy = Math.round(h * 0.3);
      ctx.fillRect(sx - 2, sy, 5, 1);
      ctx.fillRect(sx, sy - 2, 1, 5);
      if (!reduced) {
        if (shoot.x < 0 && Math.random() < 0.004) shoot = { x: w * (0.6 + Math.random() * 0.4), y: h * Math.random() * 0.3, t: 0 };
        if (shoot.x >= 0) {
          shoot.t += 1;
          for (let k = 0; k < 10; k++) {
            ctx.fillStyle = `rgba(255,255,255,${(1 - k / 10) * 0.8})`;
            ctx.fillRect(Math.round(shoot.x - shoot.t * 2 + k * 2), Math.round(shoot.y + shoot.t * 1.2 - k * 1.2), 1, 1);
          }
          if (shoot.t > 90) shoot.x = -1;
        }
      }
      if (visible && !reduced) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting) && document.visibilityState === "visible";
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(frame);
    });
    io.observe(c);
    const onVis = () => {
      visible = document.visibilityState === "visible";
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", onVis);
    addEventListener("resize", size);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      removeEventListener("resize", size);
    };
  }, []);

  // Scroll-driven zoom of the terminal + boot log progress.
  useEffect(() => {
    const s = sec.current;
    const st = stage.current;
    if (!s || !st || !rect) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
    let raf = 0;
    const update = () => {
      raf = 0;
      const total = s.offsetHeight - innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -s.getBoundingClientRect().top / total)) : 0;
      st.style.transform = "none";
      const box = st.getBoundingClientRect();
      const cx = box.left + ((rect.x + rect.w / 2) / W) * box.width;
      const cy = box.top + ((rect.y + rect.h / 2) / H) * box.height;
      const sw = (rect.w / W) * box.width;
      const sh = (rect.h / H) * box.height;
      const end = Math.min((innerWidth * 1.02) / sw, (innerHeight * 0.86) / sh);
      const e = ease(Math.min(1, p / 0.62));
      const sc = 1 + (end - 1) * e;
      st.style.transformOrigin = `${cx - box.left}px ${cy - box.top}px`;
      st.style.transform = `translate(${(innerWidth / 2 - cx) * e}px, ${(innerHeight / 2 + 24 - cy) * e}px) scale(${sc})`;
      if (head.current) {
        head.current.style.opacity = String(Math.max(0, 1 - p * 3.2));
        head.current.style.transform = `translateY(${-p * 160}px)`;
      }
      if (p < 0.12) {
        setPhase("desk");
        setShown(99);
      } else if (p < 0.7) {
        setPhase("boot");
        setShown(Math.floor(((p - 0.12) / 0.5) * 13));
      } else {
        setPhase("desk");
        setShown(99);
      }
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => {
      removeEventListener("scroll", on);
      removeEventListener("resize", on);
      cancelAnimationFrame(raf);
      st.style.transform = "";
    };
  }, [rect]);

  const scr = rect ?? { x: 175, y: 72, w: 131, h: 92 };
  return (
    <section ref={sec} className="hero" aria-labelledby="hero-title" data-testid="hero">
      <div className="hero-pin">
        <canvas ref={stars} className="hero-stars" aria-hidden="true" />
        <div ref={head} className="hero-head wrap">
          <h1 id="hero-title" className="disp h-hero boot mx-auto max-w-[1000px] text-center">
            {BRAND.slogan}
          </h1>
          <p className="lead boot-2 mx-auto mt-6 max-w-[760px] text-center text-[#e6e5e0]">
            {BRAND.tagline} Paste a {CHAIN.name} token address and get one report: market, contract, holders and risk indicators, with the source and check time on every line.
          </p>
          <div className="boot-3 mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link href="/report" className="pbtn" data-testid="hero-check">
              <PixelIcon name="lens" size={16} /> Check a token
            </Link>
            <Link href="/method" className="pbtn">
              <PixelIcon name="book" size={16} /> Read the method
            </Link>
            <span className="split">
              <button type="button" className="pbtn or sq" onClick={copy} disabled={!TOKEN.isLive} aria-label={TOKEN.isLive ? "Copy the contract address" : "Contract address not published yet"} title={TOKEN.isLive ? BRAND.ca : `${BRAND.symbol} contract address: TBA`}>
                <PixelIcon name={copied ? "check" : "copy"} size={16} />
              </button>
              <Link href="/feed" className="pbtn or">
                Open the feed
              </Link>
            </span>
          </div>
        </div>
        <div ref={stage} className="hero-stage" data-testid="hero-stage">
          <canvas ref={scene} className="hero-scene" width={W} height={H} aria-hidden="true" />
          <div
            className="hero-screen screen"
            style={{ left: `${(scr.x / W) * 100}%`, top: `${(scr.y / H) * 100}%`, width: `${(scr.w / W) * 100}%`, height: `${(scr.h / H) * 100}%` }}
          >
            <span className="sweep" aria-hidden="true" />
            {phase === "boot" ? (
              <div className="boot-log" aria-hidden="true">
                {lines.slice(0, Math.max(1, shown)).map((l, i) => (
                  <p key={i} className={l.tone ?? ""}>
                    {l.t}
                    {i === Math.min(shown, lines.length) - 1 ? <span className="caret" /> : null}
                  </p>
                ))}
                {shown < lines.length ? null : <span className="skip">[LIVE]</span>}
              </div>
            ) : (
              <div className="desk">
                <div className="menubar">
                  <span className="mk" aria-hidden="true">
                    <PixelIcon name="lens" size={10} />
                  </span>
                  <span>File</span>
                  <span>Report</span>
                  <span>Proof</span>
                  <span className="ml-auto">{chain?.block != null ? `#${chain.block.toLocaleString("en-US")}` : ""}</span>
                  <span>{clock}</span>
                </div>
                <nav className="icons" aria-label="Fluv desktop">
                  {ICONS.map((i) => (
                    <Link key={i.href} href={i.href} className="dicon">
                      <PixelIcon name={i.icon} size={30} />
                      <span>{i.label}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

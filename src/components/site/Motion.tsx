"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide scroll motion (referensi/recon-ui/MOTION.txt). Loops (live pulse, caret, scan line, dot fields) are
 * CSS keyframes in globals.css; this adds the layer that needs scroll position:
 *   [data-reveal]  fades up once in view (.in); --delay staggers siblings
 *   [data-stripe]  scans the striped step numerals in; [data-bars] grows chart bars and meters; [data-wipe] wipes a halftone
 *                  field in diagonally; [data-rows] staggers its children
 *   header line    --p on .hd-progress = scroll progress
 * Everything is visible by default: hidden start states apply only under html.motion, which MOTION_BOOT sets before paint
 * (and removes again if this script never starts). With prefers-reduced-motion nothing moves.
 */

const AUTO = ["main .panel", "main .note", "main .plan"].join(",");

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __vtMotion?: boolean }).__vtMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bar = document.querySelector<HTMLElement>(".hd-progress");
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.setProperty("--p", String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    // Pager scroll spy (home only renders the pager).
    const dots = [...document.querySelectorAll<HTMLAnchorElement>(".pager a")];
    const spy = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = e.target.id;
          dots.forEach((d) => d.setAttribute("aria-current", d.hash === `#${id}` ? "true" : "false"));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    dots.forEach((d) => {
      const t = document.getElementById(d.hash.slice(1));
      if (t) spy.observe(t);
    });

    if (reduced) {
      root.classList.remove("motion");
      return () => {
        window.removeEventListener("scroll", onScroll);
        spy.disconnect();
      };
    }
    root.classList.add("motion");

    const vh = () => window.innerHeight || 800;
    document.querySelectorAll<HTMLElement>(AUTO).forEach((el) => {
      if (el.hasAttribute("data-reveal") || el.closest("[data-reveal]")) return;
      if (el.getBoundingClientRect().top < vh()) return;
      el.setAttribute("data-reveal", "auto");
    });

    const io = new IntersectionObserver(
      (entries) => {
        let k = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          if (el.dataset.reveal === "auto") el.style.setProperty("--delay", `${Math.min(k++, 5) * 80}ms`);
          el.classList.add("in");
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    const SEL = "[data-reveal],[data-stripe],[data-bars],[data-wipe],[data-rows]";
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach((n) => {
          if (n instanceof HTMLElement) {
            if (n.matches(SEL) && !watched.has(n)) {
              watched.add(n);
              io.observe(n);
            }
            observe(n);
          }
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    // A hidden tab may never deliver intersection callbacks: show everything when the page is hidden.
    const onHide = () => {
      if (document.visibilityState === "hidden") document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      spy.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  return null;
}

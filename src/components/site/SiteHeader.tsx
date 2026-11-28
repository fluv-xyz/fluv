"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NAV } from "@/config/nav";
import { MarkGlyph } from "@/components/site/Mark";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CaBox } from "@/components/site/CaCopy";

/*
 * The reference's header: one floating dark bar inset from the page edges, pixel nav labels on the left (they flash to an
 * inverted orange block on hover), the round mark in the centre, the CA pill and an orange connect button on the right.
 * Small screens: mark left, MENU + connect right.
 */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="hd">
      <div className="wrap">
        <div className="hd-bar">
          <nav aria-label="Main" className="hd-nav">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href || path.startsWith(`${n.href}/`) ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/" aria-label="Fluv home" className="hd-logo">
            <MarkGlyph size={34} />
            <span className="wordmark text-[15px] min-[1061px]:hidden">FLUV</span>
          </Link>
          <div className="hd-right">
            <CaBox compact testid="ca-pill" className="hidden max-w-[210px] min-[1240px]:flex" />
            <NavWallet label="Connect" />
            <button type="button" className="menu-btn" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)} data-testid="menu-open">
              {open ? "Close" : "Menu"}
            </button>
          </div>
        </div>
        <nav id="mobile-nav" className={`mobile-nav ${open ? "open" : ""}`} aria-label="Main (small screens)" data-testid="menu">
          {[{ href: "/", label: "Home" }, ...NAV].map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} onClick={() => setOpen(false)}>
              {n.label}
            </Link>
          ))}
          <CaBox testid="menu-ca" className="mt-3" />
        </nav>
      </div>
    </header>
  );
}

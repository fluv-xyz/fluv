import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { Forest } from "@/components/site/Forest";
import { MarkGlyph } from "@/components/site/Mark";
import { GithubIcon, XIcon } from "@/components/site/Icons";

/* The reference's footer: the round mark, link columns, socials, then a tall dithered orange forest rising into view. */
const COLS = [
  { h: "Product", links: [{ href: "/report", t: "Check a token" }, { href: "/feed", t: "Feed" }, { href: "/ledger", t: "Ledger" }] },
  { h: "Method", links: [{ href: "/method", t: "How a report is built" }, { href: "/method#not-checked", t: "What is not checked" }, { href: "/api-docs", t: "Report API" }] },
  { h: "Proof", links: [{ href: "/api/proof", t: "/api/proof" }, { href: "/llms.txt", t: "llms.txt" }, { href: CHAIN.explorer, t: "Explorer", ext: true }] },
  { h: "Token", links: [{ href: "/token", t: BRAND.symbol }, { href: "/token#features", t: "Token features" }] },
] as const;

export function SiteFooter() {
  return (
    <footer className="ft mt-10" data-testid="footer">
      <div className="wrap grid gap-12 pb-10 pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-5">
          <MarkGlyph size={56} />
          <p className="disp h-sm max-w-[340px]">{BRAND.slogan}</p>
          <div className="flex gap-3 text-[var(--faint)]">
            <a href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`} className="grid h-9 w-9 place-items-center bg-[var(--panel-2)] hover:text-white">
              <XIcon size={15} />
            </a>
            {hasGithub ? (
              <a href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source on GitHub" className="grid h-9 w-9 place-items-center bg-[var(--panel-2)] hover:text-white">
                <GithubIcon size={15} />
              </a>
            ) : null}
          </div>
        </div>
        <div className="grid gap-10">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {COLS.map((c) => (
              <div key={c.h}>
                <p className="kick text-[13px]">{c.h}</p>
                <ul className="mt-4 grid gap-2.5 text-[15px] text-[var(--muted)]">
                  {c.links.map((l) => (
                    <li key={l.href}>
                      {"ext" in l || l.href.startsWith("/api") || l.href.endsWith(".txt") ? (
                        <a href={l.href} target={"ext" in l ? "_blank" : undefined} rel="noreferrer">
                          {l.t}
                        </a>
                      ) : (
                        <Link href={l.href}>{l.t}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <CaBox testid="footer-ca" className="max-w-[560px]" />
          <p className="small">
            Prototype on {CHAIN.name} ({CHAIN.id}). Read-only reports; not financial advice; not affiliated with Robinhood. Copyright {new Date().getFullYear()} {BRAND.name}.
          </p>
        </div>
      </div>
      <Forest />
    </footer>
  );
}

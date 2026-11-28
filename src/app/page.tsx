import type { Metadata } from "next";
import Link from "next/link";
import { HeroStage } from "@/components/home/HeroStage";
import { SampleFrame } from "@/components/home/SampleFrame";
import { FeedTicker } from "@/components/home/FeedTicker";
import { CheckBox } from "@/components/report/CheckBox";
import { Vines } from "@/components/site/Vines";
import { PixelIcon, type PixelIconName } from "@/components/site/PixelIcon";
import { JsonLd } from "@/components/JsonLd";
import { BRAND, CHAIN } from "@/config/brand";
import { HOME_DESCRIPTION, HOME_TITLE, appLd, pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const ROWS = [
  {
    id: "market",
    n: "01",
    kick: "Market, from two sources",
    title: "Price and liquidity, with the pool behind each number.",
    body: "Pools where the token is the base side, liquidity, 24-hour volume and trades, the largest pool and the age of the oldest one, from the DexScreener API, checked against GeckoTerminal's pool list. Quote-side pools are counted, never mixed in: their prices belong to another token.",
    cta: { href: "/method#market", t: "How market lines are read" },
    section: 1 as const,
    frame: "Market",
  },
  {
    id: "contract",
    n: "02",
    kick: "Contract, read at one block",
    title: "What the code allows, before anyone tells you.",
    body: "Code size and hash, the three upgrade slots, owner() and admin(), paused(), and the admin functions found in the bytecode (mint, burn, pause, blocklist, fees, limits). One read-only lens call returns them all at the same block, so no line comes from a different moment.",
    cta: { href: "/method#contract", t: "Read the lens" },
    section: 2 as const,
    frame: "Contract",
  },
  {
    id: "holders",
    n: "03",
    kick: "Holders, as far as the chain shows",
    title: "Who holds the supply, and what is not known.",
    body: "Balances of the pools, the owner, the creator, the token contract itself and the burn address, read in the same lens call. The explorer's holder count and top-10 share are added when its API answers; when it does not, the report says so instead of guessing.",
    cta: { href: "/method#holders", t: "What counts as a holder" },
    section: 3 as const,
    frame: "Holders",
  },
  {
    id: "risk",
    n: "04",
    kick: "Risk indicators, each with its reason",
    title: "Indicators, not a verdict.",
    body: "Twelve plain rules (upgradeable code, mint present, pause or blocklist, changeable fees, thin liquidity, a new market, owner share, concentration, missing reads, unverified source, stock-token issuer controls). Each says flag, note, clear or not checked, and why.",
    cta: { href: "/method#risk", t: "See every rule and threshold" },
    section: 4 as const,
    frame: "Risk indicators",
  },
];

const PROMISES: { icon: PixelIconName; t: string; d: string }[] = [
  { icon: "eye", t: "Read-only", d: "Fluv reads the chain and public APIs. It never asks for a signature to make a report, and it never holds funds." },
  { icon: "flag", t: "No \"safe\" label", d: "An indicator that did not fire is not a promise. Every report ends with what was checked and what was not." },
  { icon: "book", t: "Open method", d: "Every rule, threshold and source is on the method page, and the report digest can be anchored on chain." },
];

export default function Home() {
  return (
    <>
      <JsonLd data={appLd} />
      <HeroStage />

      {/* Intro: kicker + H2 left, 2x2 index right (the reference's "01 UNDERSTAND …" block) */}
      <section className="pb-10 pt-14 sm:pt-24" aria-labelledby="intro-title">
        <div className="wrap grid gap-10 border-b border-[var(--line)] pb-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <p className="kick" data-reveal="">
              From scattered tabs to one file
            </p>
            <h2 id="intro-title" className="disp h-xl mt-5 max-w-[640px]" data-reveal="">
              One evidence file for every token.
            </h2>
            <p className="lead mt-5 max-w-[580px]" data-reveal="" data-dim="">
              Charts, explorers and promotion each show a piece. {BRAND.name} reads the pieces that can be checked, puts a source and a time on each one, and keeps a list of what is still missing.
            </p>
          </div>
          <ol className="grid grid-cols-2 gap-x-10 gap-y-6 px text-[15px]" data-rows="">
            {ROWS.map((r) => (
              <li key={r.id}>
                <a href={`#${r.id}`} className="hover:text-[var(--orange)]">
                  <span className="mr-3 text-[var(--orange)]">{r.n}</span>
                  {r.frame === "Risk indicators" ? "Risk" : r.frame}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <FeedTicker />

      {ROWS.map((r) => (
        <section key={r.id} id={r.id} className="scroll-mt-24 py-12 md:py-16 lg:py-20" aria-labelledby={`${r.id}-title`}>
          <div className="wrap grid items-center gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-[72px]">
            <div>
              <p className="kick" data-reveal="">
                <span className="n">{r.n} /</span>
                {r.kick}
              </p>
              <h2 id={`${r.id}-title`} className="disp h-md mt-5" data-reveal="">
                {r.title}
              </h2>
              <p className="lead mt-5" data-reveal="" data-dim="">
                {r.body}
              </p>
              <Link href={r.cta.href} className="pbtn or mt-8" data-reveal="">
                {r.cta.t}
              </Link>
            </div>
            <div data-reveal="">
              <SampleFrame section={r.section} title={r.frame} />
            </div>
          </div>
        </section>
      ))}

      {/* The reference's security block, used for what Fluv does not claim */}
      <section className="py-14 md:py-20" aria-labelledby="claims-title">
        <div className="wrap">
          <p className="pill" data-reveal="">
            What Fluv does not claim
          </p>
          <h2 id="claims-title" className="disp h-lg mt-7" data-reveal="">
            Evidence, not a verdict.
          </h2>
          <h3 className="disp h-sm mt-5 text-[var(--muted)]" data-reveal="">
            Built so you can check the checker.
          </h3>
          <p className="lead mt-5 max-w-[820px]" data-reveal="">
            A report is what {BRAND.name} could read at one block on {CHAIN.name}, with links to read it yourself. It does not know who is behind a token, it cannot see code that runs elsewhere, and it does not predict a price. The optional language model only rewords the summary; every fact and every status is computed by plain code first.
          </p>
          <div className="pframe mt-12" data-reveal="">
            <div className="grid gap-8 bg-[var(--panel)] p-6 sm:p-9 md:grid-cols-3">
              {PROMISES.map((p) => (
                <div key={p.t} className="flex gap-5">
                  <span className="grid h-[72px] w-[72px] shrink-0 place-items-center border-[3px] border-[var(--panel-3)] bg-[var(--panel-2)] text-[var(--ink)]">
                    <PixelIcon name={p.icon} size={34} />
                  </span>
                  <div>
                    <p className="px text-[15px] text-white">{p.t}</p>
                    <p className="mt-2 text-[14px] text-[var(--muted)]">{p.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* The reference's newsletter strip in a vine frame: here the address box (Fluv collects no emails) */}
      <section className="py-16" aria-labelledby="check-title">
        <div className="wrap max-w-[820px]">
          <Vines>
            <div className="border-[3px] border-[var(--orange)] bg-[var(--panel)] p-6 sm:p-9">
              <p id="check-title" className="kick">
                Check a token now
              </p>
              <div className="mt-5">
                <CheckBox compact />
              </div>
              <p className="small mt-4">No wallet, no account. Reports are rebuilt at most once a minute per token.</p>
            </div>
          </Vines>
        </div>
      </section>

      <section className="py-24 text-center" aria-labelledby="cta-title">
        <div className="wrap">
          <h2 id="cta-title" className="disp h-lg" data-reveal="">
            Follow the evidence, then decide yourself.
          </h2>
          <p className="lead mt-5" data-reveal="">
            Free, read-only, on {CHAIN.name}.
          </p>
          <div className="mx-auto mt-14 max-w-[640px]">
            <Vines>
              <div className="flex flex-col gap-4 border-[3px] border-[var(--panel-2)] bg-[var(--panel)] p-6 sm:flex-row">
                <Link href="/report" className="pbtn flex-1">
                  Check a token
                </Link>
                <Link href="/ledger" className="pbtn or flex-1">
                  See the ledger
                </Link>
              </div>
            </Vines>
          </div>
        </div>
      </section>
    </>
  );
}

import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { CheckBox } from "@/components/report/CheckBox";
import { CHAIN } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/report",
  title: "Check a token | Fluv",
  description: `Paste a ${CHAIN.name} token address and get an evidence report: market, contract, holders and risk indicators, each line with its source and check time.`,
});

export default function CheckPage() {
  return (
    <>
      <PageHead
        kicker="Check a token"
        title="Paste an address. Get the evidence file."
        lead={`Any ERC-20 contract on ${CHAIN.name}. One report per token per minute, no wallet, no account. What cannot be read is listed as not available, never guessed.`}
      />
      <div className="wrap max-w-[900px] pb-24">
        <div className="pframe">
          <div className="bg-[var(--panel)] p-6 sm:p-9">
            <CheckBox autoFocus />
          </div>
        </div>
        <ol className="mt-12 grid gap-4 text-[14px] text-[var(--muted)] sm:grid-cols-3">
          <li className="panel">
            <span className="px text-[var(--orange)]">01</span> The newest block is pinned; code, upgrade slots and the lens call all read that block.
          </li>
          <li className="panel">
            <span className="px text-[var(--orange)]">02</span> Market lines come from DexScreener, checked against GeckoTerminal; holders from the chain and the explorer.
          </li>
          <li className="panel">
            <span className="px text-[var(--orange)]">03</span> Twelve rules turn the lines into indicators. The report gets a digest you can anchor on chain.
          </li>
        </ol>
      </div>
    </>
  );
}

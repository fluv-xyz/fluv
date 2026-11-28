import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { CaBox } from "@/components/site/CaCopy";
import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} | Fluv`, description: `${BRAND.symbol} is the community token of Fluv on ${CHAIN.name}. Reports work without it; token features are Concepts.` });

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <PageHead kicker="Token" title={`${BRAND.symbol}, the community token.`} lead={`Token name ${BRAND.tokenName}, ticker ${BRAND.symbol}, on ${CHAIN.name} (gas ETH). Launchpad: ${TOKEN.isLive ? "Pons" : "TBA"}.`} />
      <div className="wrap grid max-w-[900px] gap-8 pb-28">
        <div className="panel grid gap-4">
          <div className="flex items-center gap-4">
            <img src="/brand/mark-tile.webp?v=fd4e5d7f" alt={`${BRAND.symbol} token logo`} width={56} height={56} data-testid="token-logo" />
            <div>
              <p className="text-white">{BRAND.tokenName}</p>
              <p className="small">{BRAND.symbol}</p>
            </div>
          </div>
          <p className="kick">Contract address</p>
          <CaBox testid="token-ca" />
          <p className="small">
            {TOKEN.isLive ? "This is the only address of the token. Anything else using the name is not it." : "Not published yet. Until it is, any address claiming to be the token is not it."} Fluv never sends direct messages first.
          </p>
          <div className="flex flex-wrap gap-3">
            <a className="pbtn or" href={buyUrl()} target="_blank" rel="noreferrer">
              {TOKEN.isLive ? "Open on the launchpad" : "At launch"}
            </a>
            {chart ? (
              <a className="pbtn" href={chart} target="_blank" rel="noreferrer">
                Chart on DEXTools
              </a>
            ) : null}
          </div>
        </div>
        <div className="panel" id="features">
          <p className="flex items-center gap-3">
            <span className="kick">Token features</span> <Tag kind="concept" />
          </p>
          <ul className="mt-4 grid list-disc gap-1 pl-5 text-[14px] text-[var(--muted)]">
            <li>Extra report quota above the free limit.</li>
            <li>Several tokens checked in one batch.</li>
            <li>API access with higher limits for scripts and assistants.</li>
          </ul>
          <p className="small mt-4">
            None of these is built. Reports, the feed, the ledger and the API at its normal limit work without {BRAND.symbol}. The value of {BRAND.name} is the accuracy of its sources and how openly it shows its limits. {BRAND.symbol} is a
            community token; nothing here is a promise of price, returns or any payout, and nothing here is advice.
          </p>
        </div>
      </div>
    </>
  );
}

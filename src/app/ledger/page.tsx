import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { LedgerApp } from "@/components/feed/LedgerApp";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/ledger", title: "Report ledger | Fluv", description: "Report digests anchored on FluvReportLedger on Robinhood Chain: versions, retractions and line proofs." });

export default function LedgerPage() {
  return (
    <>
      <PageHead
        kicker="Ledger"
        title="Reports that were anchored on chain."
        lead="Anyone can anchor a report's digest and the Merkle root of its lines. The author can publish a newer version or retract it with a reason; the old record stays. An anchor proves a report existed at a block, nothing more. Open a report by its id to read its lines and prove any of them on chain, without a wallet."
      />
      <div className="wrap pb-24">
        <LedgerApp />
      </div>
    </>
  );
}

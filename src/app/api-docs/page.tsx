import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/api-docs", title: "Report API | Fluv", description: "Read-only JSON endpoints of Fluv: evidence reports, feed, ledger, proof and chain facts." });

const ROUTES = [
  ["GET /api/report?address=0x…", "One evidence report (lines with source + checkedAt, counts, summary + who wrote it, readLog, digest, sourcesRoot, lensMode). 10 per minute per network; a token is rebuilt at most once a minute."],
  ["GET /api/feed", "Tokens checked on this site (newest first) and reports anchored on FluvReportLedger."],
  ["GET /api/ledger?token=0x…", "Anchored reports from ledger events, with versions, retractions and scan gaps."],
  ["GET /api/ledger/<id>", "One anchored report: the record getReport(id) read from FluvReportLedger, the report JSON whose lines it seals when this site holds it, and `match` (digest and sources root recomputed from those lines now, compared with the record)."],
  ["GET /api/proof", "Chain id and head block read live, Fluv's contract addresses and whether their code matches this build, ledger event counts, commit."],
  ["GET /api/health", "Short liveness answer: ok, chain id read live, commit. Details are at /api/proof."],
  ["GET /api/chain", "Head block, gas, Chainlink ETH/USD, which optional sources this server has (never their keys)."],
  ["POST /api/rpc", "Read-only JSON-RPC relay for the browser (limited methods and targets, never forwards signed transactions)."],
];

export default function ApiDocs() {
  return (
    <>
      <PageHead kicker="API" title="The same reports, as JSON." lead={`Every endpoint is read-only and free at its normal limit. Example: ${BRAND.url}/api/report?address=0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec`} />
      <div className="wrap max-w-[980px] pb-28">
        <div className="grid gap-3">
          {ROUTES.map(([r, d]) => (
            <div key={r} className="panel grid gap-2">
              <code className="text-[var(--orange-soft)]">{r}</code>
              <p className="text-[14px] text-[var(--muted)]">{d}</p>
            </div>
          ))}
        </div>
        <p className="small mt-8">FluvLens is a read-only view contract, so it emits no events: its use shows up as calls, not logs. Each report names the lens mode that ran (&quot;Lens: deployed FluvLens&quot;).</p>
        <p className="small mt-3">Extra quota, batch checks and change monitoring are Token features (Concept): not built.</p>
      </div>
    </>
  );
}

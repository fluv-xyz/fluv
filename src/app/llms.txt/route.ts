import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, ledgerLive, lensLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.tagline} Evidence reports for tokens on ${CHAIN.name}: market (DexScreener + GeckoTerminal), contract (code, EIP-1967 slots, owner/admin/paused probes and a bytecode selector scan, read at one pinned block through the FluvLens read-only contract), holders (named addresses on chain, explorer list when available) and 12 rule-based risk indicators. Every line has a source and a check time; what could not be checked is listed as not available. An optional language model may only reword the summary, and the report says which wrote it. No "safe" label, no advice. Prototype; no token needed. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas ETH`,
    `Check a token: ${BRAND.url}/report/<token address>`,
    `Report API: GET ${BRAND.url}/api/report?address=<token address> (JSON, 10 per minute per network)`,
    `Feed: ${BRAND.url}/feed · Ledger: ${BRAND.url}/ledger · One anchored report with its lines and a live digest check: ${BRAND.url}/ledger/<id> (JSON: ${BRAND.url}/api/ledger/<id>)`,
    `Proof: ${BRAND.url}/api/proof (chain id, head block, contract code vs build, event counts, commit)`,
    `Method: ${BRAND.url}/method · API notes: ${BRAND.url}/api-docs`,
    `FluvLens: ${lensLive() ? CONTRACTS.lens : "not deployed yet (same code runs in an eth_call state override)"}`,
    `FluvReportLedger: ${ledgerLive() ? CONTRACTS.ledger : "not deployed yet"}`,
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}

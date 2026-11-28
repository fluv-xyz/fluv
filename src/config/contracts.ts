import { isAddress } from "@/config/brand";

/*
 * Fluv's own contracts on Robinhood Chain (chain 4663). NOT DEPLOYED YET: the owner deploys them from /deploy (localhost
 * only), then pastes the addresses and blocks below. Check them with `npm run verify-deployment -- --lens <a> --lens-tx <tx>
 * --ledger <a> --ledger-tx <tx>` (prints MATCH).
 *   lens    FluvLens: read-only; many token facts in one eth_call at one block. No state, no owner.
 *   ledger  FluvReportLedger (+ internal library FluvEvidenceMath): report digests anchored by any wallet, versions,
 *           retractions, Merkle proof of single report lines. No funds, no owner, no fee, no upgrade.
 * Until the lens is deployed the site runs the same lens code inside eth_call with a state override (the code is placed
 * at a fixed scratch address for that one call), so reports work from day one. The ledger needs a deployment.
 */
const DEPLOYED = {
  lens: "",
  /** Block of the lens deployment transaction. */
  lensBlock: 0,
  ledger: "",
  /** Block of the ledger deployment transaction (log scans start here). */
  ledgerBlock: 0,
};

/**
 * Local tests only: NEXT_PUBLIC_FLUV_TEST_CONTRACTS='{"lens":"0x…","ledger":"0x…","ledgerBlock":1}' at build time points a
 * second build at contracts on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_FLUV_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    return { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const lensLive = () => isAddress(CONTRACTS.lens);
export const ledgerLive = () => isAddress(CONTRACTS.ledger);
export const LENS_NAME = "FluvLens" as const;
export const LEDGER_NAME = "FluvReportLedger" as const;
/** Scratch address that receives the lens runtime inside a state-override eth_call (never a real account). */
export const LENS_SCRATCH = "0x00000000000000000000000000000000f10fc0de";

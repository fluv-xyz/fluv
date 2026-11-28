import { isAddress } from "@/config/brand";

/*
 * Fluv's own contracts on Robinhood Chain (chain 4663), deployed 28 Nov 2026 by 0xc82c6a9d09d93d8dbc2b83a59612c0c41987780f and
 * verified on Blockscout. Check them with `npm run verify-deployment -- --lens <a> --lens-tx <tx> --ledger <a> --ledger-tx <tx>`
 * (prints MATCH).
 *   lens    FluvLens: read-only; many token facts in one eth_call at one block. No state, no owner.
 *           tx 0xbc497bb63b23afcee360aa4b6afb323cd7724cbed106c62186813045434368c9
 *   ledger  FluvReportLedger (+ internal library FluvEvidenceMath): report digests anchored by any wallet, versions,
 *           retractions, Merkle proof of single report lines. No funds, no owner, no fee, no upgrade.
 *           tx 0x0cd0a380fe2a87eec5279c39ea45dff85fa4849d1daeb698f798415bb64148f2
 * If the lens address is ever empty (test builds) the site runs the same lens code inside eth_call with a state override.
 */
const DEPLOYED = {
  lens: "0x3e9313f76e9a96e96a881a6dab49282c03e0046b",
  /** Block of the lens deployment transaction. */
  lensBlock: 124766455,
  ledger: "0x72be642fd580e597f57f31eb92b7274e3bc5076b",
  /** Block of the ledger deployment transaction (log scans start here). */
  ledgerBlock: 124766537,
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

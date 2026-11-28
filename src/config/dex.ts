/*
 * Robinhood Chain (4663) contracts Fluv reads. Each address was read on chain through the official RPC on 27 Nov 2026 (code
 * present; name/symbol/decimals as noted). None of them is a Fluv contract.
 */

/** Wrapped ether, 18 decimals (SwapRouter02 WETH9() returns it). */
export const WETH = { address: "0x0bd7d308f8e1639fab988df18a8011f41eacad73", symbol: "WETH", decimals: 18 } as const;

/** Global Dollar (USDG): name() "Global Dollar", symbol() "USDG", decimals() 6, ERC-1967 proxy. Many lookalikes use the same
 *  symbol; only this address is "USDG" on Fluv. */
export const USDG = { address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", symbol: "USDG", decimals: 6 } as const;

/** Uniswap v3 SwapRouter02 on Robinhood Chain. Used only by the E2E and fork tests to buy test USDG on a fork. */
export const SWAP_ROUTER_02 = "0xcaf681a66d020601342297493863e78c959e5cb2";

/** Chainlink ETH / USD standard proxy on Robinhood Chain, 8 decimals (description() "ETH / USD"). Fees in dollars. */
export const ETH_USD_FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";

/** Multicall3 at its usual address (code confirmed on Robinhood Chain). */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";

/** Robinhood stock-token proof (code hash of the beacon proxy + ERC-1967 beacon slot), see src/lib/check/stock.ts. */
export const STOCK_PROOF = {
  proxyCodehash: "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630",
  beacon: "0xe10b6f6b275de231345c20d14ab812db62151b00",
  beaconSlot: "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
} as const;

/** Uniswap v4 PoolManager on Robinhood Chain: every v4 pool (Pons pools after migration too) keeps its tokens in this one
 *  contract. Read 28 Nov 2026: 24,009 bytes of code, protocolFeeController() answers; it holds the v4 pool balances of
 *  HEY and OPTRA (both migrated from the Pons launchpad). Named as a holder so it is not counted as a wallet. */
export const V4_POOL_MANAGER = "0x8366a39cc670b4001a1121b8f6a443a643e40951";

/** GeckoTerminal venue ids of the Pons launchpad. "pons-v2" is the bonding curve before migration (the FLUV curve
 *  0x3ea0…1165 held 82% of supply on 28 Nov; the OPTRA curve 0x1831…9af7 holds 0 after its migration); "pons-v2-dex" is
 *  the v4 pool a token moves to when it migrates. */
export const PONS_CURVE_DEX = "pons-v2";
export const PONS_MIGRATED_DEX = "pons-v2-dex";

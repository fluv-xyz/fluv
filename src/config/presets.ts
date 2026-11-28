/*
 * One-click examples on the check page and the home page. Each address was read on Robinhood Chain on 28 Nov 2026 (code
 * present, symbol as listed). They are examples of different token shapes, not recommendations.
 */
export const PRESETS = [
  { address: "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec", label: "NVDA", note: "Stock token (beacon proxy)" },
  { address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", label: "USDG", note: "Stablecoin (upgradeable proxy)" },
  { address: "0x0bd7d308f8e1639fab988df18a8011f41eacad73", label: "WETH", note: "Wrapped ether" },
  { address: "0x94641b97010608c3827fb058074889f19868ff33", label: "VRAX", note: "Launchpad community token" },
] as const;

/** The report shown in the home page's live examples. */
export const HOME_SAMPLE = PRESETS[0];

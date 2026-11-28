/*
 * Function selectors found in a contract's runtime bytecode. A Solidity dispatcher compares the call's selector with PUSH4
 * constants, so a PUSH4 of a known selector means the function is very likely there. It is a heuristic: a selector can
 * appear for another reason, and a function can be reachable in ways this scan does not see (a delegatecall to other code).
 * The report says exactly that next to every capability it lists.
 */

export type Capability = "mint" | "burn" | "pause" | "blocklist" | "fees" | "limits" | "trading-switch" | "ownership" | "upgrade" | "roles";

export const SELECTORS: { sel: string; sig: string; cap: Capability }[] = [
  { sel: "40c10f19", sig: "mint(address,uint256)", cap: "mint" },
  { sel: "a0712d68", sig: "mint(uint256)", cap: "mint" },
  { sel: "9dc29fac", sig: "burn(address,uint256)", cap: "burn" },
  { sel: "06dd0419", sig: "adminBurn(address,uint256)", cap: "burn" },
  { sel: "8456cb59", sig: "pause()", cap: "pause" },
  { sel: "3f4ba83a", sig: "unpause()", cap: "pause" },
  { sel: "f9f92be4", sig: "blacklist(address)", cap: "blocklist" },
  { sel: "44337ea1", sig: "addToBlacklist(address)", cap: "blocklist" },
  { sel: "153b0d1e", sig: "setBlacklist(address,bool)", cap: "blocklist" },
  { sel: "fe575a87", sig: "isBlacklisted(address)", cap: "blocklist" },
  { sel: "fbac3951", sig: "isBlocked(address)", cap: "blocklist" },
  { sel: "ad2bb1b3", sig: "blockAddress(address)", cap: "blocklist" },
  { sel: "69fe0e2d", sig: "setFee(uint256)", cap: "fees" },
  { sel: "c4081a4c", sig: "setTaxFee(uint256)", cap: "fees" },
  { sel: "0b78f9c0", sig: "setFees(uint256,uint256)", cap: "fees" },
  { sel: "437823ec", sig: "excludeFromFee(address)", cap: "fees" },
  { sel: "ec28438a", sig: "setMaxTxAmount(uint256)", cap: "limits" },
  { sel: "ea1644d5", sig: "setMaxWalletSize(uint256)", cap: "limits" },
  { sel: "c2e5ec04", sig: "setTradingEnabled(bool)", cap: "trading-switch" },
  { sel: "8a8c523c", sig: "enableTrading()", cap: "trading-switch" },
  { sel: "c9567bf9", sig: "openTrading()", cap: "trading-switch" },
  { sel: "f2fde38b", sig: "transferOwnership(address)", cap: "ownership" },
  { sel: "715018a6", sig: "renounceOwnership()", cap: "ownership" },
  { sel: "3659cfe6", sig: "upgradeTo(address)", cap: "upgrade" },
  { sel: "4f1ef286", sig: "upgradeToAndCall(address,bytes)", cap: "upgrade" },
  { sel: "2f2ff15d", sig: "grantRole(bytes32,address)", cap: "roles" },
];

/** Every PUSH4 immediate in the code, walking opcodes so PUSH data is never read as an opcode. */
export function push4Set(codeHex: string): Set<string> {
  const hex = codeHex.startsWith("0x") ? codeHex.slice(2) : codeHex;
  const out = new Set<string>();
  const n = hex.length / 2;
  for (let i = 0; i < n; i++) {
    const op = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (op >= 0x60 && op <= 0x7f) {
      const len = op - 0x5f;
      if (op === 0x63 && i + 4 < n + 1) out.add(hex.slice((i + 1) * 2, (i + 5) * 2).toLowerCase());
      i += len;
    }
  }
  return out;
}

export function foundSelectors(codeHex: string | null) {
  if (!codeHex || codeHex === "0x") return [];
  const set = push4Set(codeHex);
  return SELECTORS.filter((s) => set.has(s.sel));
}

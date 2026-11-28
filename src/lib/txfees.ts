/*
 * Gas and fee fields for every transaction the site asks a wallet to send. Some wallets simulate a write on their own node
 * before signing and, when that simulation disagrees with the chain (Robinhood Chain's ArbSys precompile is missing from
 * MetaMask's simulator), they guess the gas or fees and the signed transaction may never be broadcast. The site therefore
 * estimates gas on its own read path, adds a buffer, and passes explicit EIP-1559 fields, so the wallet has nothing to guess.
 */

/** Gas limit = estimate + 30%. */
export const GAS_BUFFER_PCT = 30n;
/** Priority fee 0.001 gwei: non-zero, because some wallet fee editors reject 0. */
export const PRIORITY_FEE_WEI = 1_000_000n;
/** Lowest max fee offered, 0.05 gwei, so a quiet block's base fee cannot leave the transaction underpriced a moment later. */
export const MAX_FEE_FLOOR_WEI = 50_000_000n;

export type TxFees = { gas: string; maxFeePerGas: string; maxPriorityFeePerGas: string; type: "0x2" };

const hex = (n: bigint) => `0x${n.toString(16)}`;

const toBig = (v: string | bigint, name: string) => {
  if (typeof v === "bigint") return v;
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(v)) throw new Error(`${name} must be a hex quantity.`);
  return BigInt(v);
};

/** Builds the gas limit and EIP-1559 fees from a gas estimate and the latest block's base fee (hex or bigint). */
export function buildTxFees(estimate: string | bigint, baseFee: string | bigint): TxFees {
  const est = toBig(estimate, "Gas estimate");
  const base = toBig(baseFee, "Base fee");
  if (est <= 0n) throw new Error("Gas estimate must be positive.");
  const gas = est + (est * GAS_BUFFER_PCT + 99n) / 100n;
  const doubled = base * 2n;
  const maxFee = (doubled > MAX_FEE_FLOOR_WEI ? doubled : MAX_FEE_FLOOR_WEI) + PRIORITY_FEE_WEI;
  return { gas: hex(gas), maxFeePerGas: hex(maxFee), maxPriorityFeePerGas: hex(PRIORITY_FEE_WEI), type: "0x2" };
}

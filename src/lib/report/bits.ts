/* Reason bits of FluvReportLedger.checkAnchor / checkSupersede (contracts/src/FluvEvidenceMath.sol), in plain words. */
export const REASONS: [number, string][] = [
  [1 << 0, "The token address holds no contract code."],
  [1 << 1, "The report digest is zero."],
  [1 << 2, "The sources root is zero."],
  [1 << 3, "The report reads a block above the chain's current block."],
  [1 << 4, "The report's block is too old (more than 3,000,000 blocks, about 3.5 days, behind). Re-run the check."],
  [1 << 5, "Your wallet already anchored this exact digest."],
  [1 << 6, "The schema version is zero."],
  [1 << 7, "The report to replace does not exist."],
  [1 << 8, "Only the wallet that anchored that report can publish its next version."],
  [1 << 9, "That report was already replaced or retracted."],
  [1 << 10, "The new version reads an older block than the one it replaces."],
  [1 << 11, "The token is the zero address."],
];

export function reasonsOf(bits: bigint | number): string[] {
  const b = BigInt(bits);
  return REASONS.filter(([bit]) => (b & BigInt(bit)) !== 0n).map(([, t]) => t);
}

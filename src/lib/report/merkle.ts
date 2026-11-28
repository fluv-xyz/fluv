import { encodeAbiParameters, keccak256, stringToBytes, type Hex } from "viem";

/*
 * The same leaf and tree rules as contracts/src/FluvEvidenceMath.sol:
 *   leaf = keccak256(keccak256(abi.encode(uint8 section, bytes32 key, bytes32 value, bytes32 source, uint64 checkedAt)))
 *   pair = keccak256(sorted(a, b))   odd last node moves up unchanged
 * key / value / source are keccak256 of the UTF-8 strings shown in the report JSON.
 */

export const textHash = (s: string): Hex => keccak256(stringToBytes(s));

export function leafOf(section: number, key: string, value: string, source: string, checkedAt: number): Hex {
  const inner = keccak256(
    encodeAbiParameters(
      [{ type: "uint8" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint64" }],
      [section, textHash(key), textHash(value), textHash(source), BigInt(checkedAt)],
    ),
  );
  return keccak256(inner);
}

export function hashPair(a: Hex, b: Hex): Hex {
  const [lo, hi] = BigInt(a) < BigInt(b) ? [a, b] : [b, a];
  return keccak256(`0x${lo.slice(2)}${hi.slice(2)}` as Hex);
}

export function merkleRoot(leaves: Hex[]): Hex {
  if (leaves.length === 0) return `0x${"0".repeat(64)}`;
  let level = leaves;
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i + 1 < level.length; i += 2) next.push(hashPair(level[i], level[i + 1]));
    if (level.length % 2 === 1) next.push(level[level.length - 1]);
    level = next;
  }
  return level[0];
}

/** Sibling hashes from leaf `index` up to the root (what verifyLine expects). */
export function merkleProof(leaves: Hex[], index: number): Hex[] {
  const proof: Hex[] = [];
  let level = leaves;
  let i = index;
  while (level.length > 1) {
    const sib = i ^ 1;
    if (sib < level.length) proof.push(level[sib]);
    const next: Hex[] = [];
    for (let k = 0; k + 1 < level.length; k += 2) next.push(hashPair(level[k], level[k + 1]));
    if (level.length % 2 === 1) next.push(level[level.length - 1]);
    level = next;
    i = Math.floor(i / 2);
  }
  return proof;
}

export function verifyProof(proof: Hex[], root: Hex, leaf: Hex) {
  let h = leaf;
  for (const p of proof) h = hashPair(h, p);
  return h.toLowerCase() === root.toLowerCase();
}

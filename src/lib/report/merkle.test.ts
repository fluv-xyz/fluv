import assert from "node:assert/strict";
import { test } from "node:test";
import { leafOf, merkleProof, merkleRoot, verifyProof } from "./merkle";

// Values are UTF-8 strings even when they look like hex (an address is hashed as text, not as 20 bytes).
// Same vector as contracts/test/FluvReportLedger.t.sol test_vector_matchesSite (computed there by Solidity).
test("leaf and root match the Solidity library", () => {
  const a = leafOf(1, "market.liquidityUsd", "12345.67", "https://api.dexscreener.com", 1_790_000_000);
  const b = leafOf(2, "contract.owner", "0x0000000000000000000000000000000000000000", "rpc:eth_call:FluvLens.inspect", 1_790_000_001);
  const c = leafOf(4, "risk.R2", "flag", "rpc:eth_getStorageAt", 1_790_000_002);
  assert.equal(a, "0x9d9e75a89bd556cae61aacca8205d70eb086604b230e18b5979d298c5d728333");
  assert.equal(merkleRoot([a, b, c]), "0xd58b99624639cae6e54198397f45f5a2164cd377f61d41a3a945f2abed0833c3");
});

test("every proof verifies, tampered leaves do not", () => {
  for (const n of [1, 2, 3, 5, 8, 13, 31]) {
    const leaves = Array.from({ length: n }, (_, i) => leafOf(1 + (i % 4), `k${i}`, `v${i}`, "src", 1_790_000_000 + i));
    const root = merkleRoot(leaves);
    leaves.forEach((l, i) => {
      assert.ok(verifyProof(merkleProof(leaves, i), root, l), `n=${n} i=${i}`);
      assert.ok(!verifyProof(merkleProof(leaves, i), root, leafOf(1, `k${i}`, "changed", "src", 1)));
    });
  }
});

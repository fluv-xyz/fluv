import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyDeployment } from "./verify-lib.mjs";

const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const LENS = A(0x1e45);
const LEDGER = A(0x1ed9);
const TX1 = `0x${"ab".repeat(32)}`;
const TX2 = `0x${"cd".repeat(32)}`;
const word = (n) => `0x${BigInt(n).toString(16).padStart(64, "0")}`;

function chain(over = {}) {
  const codes = { [LENS]: ART.FluvLens.runtime, [LEDGER]: ART.FluvReportLedger.runtime, ...over.codes };
  const txs = {
    [TX1]: { input: over.lensInput ?? ART.FluvLens.creation, to: over.to ?? null, created: over.created ?? LENS, status: over.status ?? "0x1" },
    [TX2]: { input: ART.FluvReportLedger.creation, to: null, created: LEDGER, status: "0x1" },
  };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return params[0].to === LEDGER ? (over.maxLag ?? word(3000000)) : word(124_000_000);
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(`unexpected ${method}`);
  };
}
const both = [
  { name: "FluvLens", address: LENS, tx: TX1 },
  { name: "FluvReportLedger", address: LEDGER, tx: TX2 },
];
const run = (over = {}, targets = both) => verifyDeployment({ targets, rpc: chain(over), ART });

test("a true deployment of both contracts matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
});

test("wrong chain, wrong code, swapped addresses, wrong probe, no tx or no targets fail", async () => {
  assert.equal((await run({ chainId: "0x1" })).ok, false);
  assert.equal((await run({ codes: { [LENS]: "0x6000" } })).ok, false);
  assert.equal((await run({}, [{ name: "FluvLens", address: LEDGER, tx: TX2 }])).ok, false);
  assert.equal((await run({ maxLag: word(1) })).ok, false);
  assert.equal((await run({}, [{ name: "FluvLens", address: LENS, tx: undefined }])).ok, false);
  assert.equal((await run({}, [])).ok, false);
});

test("a creation tx that failed, created another address, had a recipient or other input fails", async () => {
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ created: A(7) })).ok, false);
  assert.equal((await run({ to: A(7) })).ok, false);
  assert.equal((await run({ lensInput: ART.FluvLens.creation + "00" })).ok, false);
});

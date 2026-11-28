// Checks behind scripts/verify-deployment.mjs, free of I/O so they can be tested with a fake chain.
//
// How it decides that an address runs this repository's FluvLens / FluvReportLedger:
//   - Neither contract has constructor arguments or immutables, so the runtime code on chain must equal
//     src/lib/contracts/artifacts.json byte for byte (`npm run contracts:artifacts -- --check` proves the file is a fresh
//     forge build).
//   - A behaviour probe: FluvLens.currentBlock() answers a number; FluvReportLedger.MAX_LAG() answers 3000000.
//   - The creation transaction is required (no tx => FAIL, never MATCH). It must have succeeded, created exactly the address
//     checked, have no recipient, and carry exactly this build's creation code.
// Every check fails closed: an RPC error, an empty or malformed answer is a FAIL, never a skip.

export const CHAIN_ID = 4663;
const PROBES = {
  FluvLens: { data: "0xe12ed13c", check: (r) => /^0x[0-9a-f]{64}$/i.test(r) && BigInt(r) > 0n, what: "currentBlock() answers a block number" },
  FluvReportLedger: { data: "0x14c1d37f", check: (r) => /^0x[0-9a-f]{64}$/i.test(r) && BigInt(r) === 3000000n, what: "MAX_LAG() answers 3000000" },
};

const isAddr = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
const isHex = (v) => typeof v === "string" && /^0x([0-9a-fA-F]{2})*$/.test(v);
const isTx = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** input: { targets: [{ name, address, tx }], rpc, ART, probes? }. Returns { ok, lines }. */
export async function verifyDeployment({ targets, rpc, ART, probes = PROBES }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });
  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID} (Robinhood Chain)`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!targets.length) {
    fail("give --lens <address> --lens-tx <tx> and/or --ledger <address> --ledger-tx <tx>");
    return done();
  }
  for (const { name, address, tx } of targets) {
    const a = ART[name];
    if (!a) {
      fail(`${name}: not in artifacts.json`);
      continue;
    }
    if (!isAddr(address)) {
      fail(`${name}: invalid address`);
      continue;
    }
    try {
      const c = await rpc("eth_getCode", [address, "latest"]);
      if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${address}`);
      if (same(c, a.runtime)) ok(`${name} at ${address}: runtime matches this build byte for byte`);
      else fail(`${name} at ${address}: runtime differs from this build`);
    } catch (e) {
      fail(`${name}: ${e.message}`);
    }
    try {
      const p = probes[name];
      const r = await rpc("eth_call", [{ to: address, data: p.data }, "latest"]);
      if (p.check(r)) ok(`${name}: ${p.what}`);
      else fail(`${name}: probe answered ${String(r).slice(0, 20)}, expected: ${p.what}`);
    } catch (e) {
      fail(`${name}: probe unreadable: ${e.message}`);
    }
    if (!isTx(tx)) {
      fail(`${name}: no valid creation tx given; runtime alone is not a full match`);
      continue;
    }
    try {
      const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [tx]), rpc("eth_getTransactionReceipt", [tx])]);
      if (!t || !rc) fail(`${name}: creation tx ${tx} not found`);
      else if (rc.status !== "0x1") fail(`${name}: creation tx failed`);
      else if (!same(rc.contractAddress, address)) fail(`${name}: tx created ${rc.contractAddress}, not ${address}`);
      else if (t.to) fail(`${name}: tx has a recipient, not a deployment`);
      else if (same(t.input, a.creation)) ok(`${name}: creation input is exactly this build's creation code (no constructor arguments)`);
      else fail(`${name}: creation input differs from this build`);
    } catch (e) {
      fail(`${name}: creation tx unreadable: ${e.message}`);
    }
  }
  return done();
}

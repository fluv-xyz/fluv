import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLines, clearReason, marketPools, countLines, notCheckedReason, ruleSummary, sealReport, type Raw } from "./rules";
import { isWebUrl, looksLikeReport, matchAnchored } from "./anchorMatch";
import { push4Set, foundSelectors } from "./selectors";

const word = (n: bigint | number) => `0x${BigInt(n).toString(16).padStart(64, "0")}`;
const addrWord = (a: string) => `0x${a.slice(2).padStart(64, "0")}`;
const NO = { ok: false, data: "0x" };
const T = "0x1111111111111111111111111111111111111111";
const OWNER = "0x2222222222222222222222222222222222222222";

function raw(over: Partial<Raw> = {}): Raw {
  return {
    token: T,
    chainId: 4663,
    block: 100,
    blockTime: 1_790_000_000,
    rpcAt: 1_790_000_010,
    lensMode: "override",
    lens: {
      codeSize: 3000,
      codeHash: `0x${"aa".repeat(32)}`,
      name: "Test",
      symbol: "TST",
      decimals: 18,
      totalSupply: 1000n * 10n ** 18n,
      owner: { ok: true, data: addrWord(OWNER) },
      getOwner: NO,
      admin: NO,
      paused: { ok: true, data: word(0) },
      implementation: NO,
      ownerBalance: 100n * 10n ** 18n,
      ownerCodeSize: 0,
      blockNumber: 100,
    },
    holdings: [{ holder: T, label: "self", ok: true, balance: 0n, codeSize: 3000 }],
    slots: { impl: word(0), admin: word(0), beacon: word(0) },
    code: "0x6340c10f1914", // PUSH4 mint(address,uint256)
    implCode: null,
    stock: { vetted: false, codehashMatch: false, beaconMatch: false, listedSymbol: null },
    ethUsd: { price: 1700, updatedAt: 1_790_000_000, feed: "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9" },
    market: { ok: true, readAt: 1_790_000_005, apiUrl: "https://api.dexscreener.com/x", pairs: [], quotePairs: 0 },
    gecko: { ok: false, readAt: 1_790_000_005, url: "https://api.geckoterminal.com/x", error: "HTTP 500.", pools: null, topReserveUsd: null, list: [] },
    explorer: { ok: false, readAt: 1_790_000_005, label: "Blockscout API", reason: "bot challenge", holdersCount: null, top: [], verified: null, creator: null, creationTx: null },
    readLog: [],
    ...over,
  };
}
const byId = (r: Raw) => Object.fromEntries(buildLines(r).map((l) => [l.id, l]));

test("address without code: one flag, nothing else checked", () => {
  const lines = buildLines(raw({ code: "0x", lens: null }));
  assert.deepEqual(lines.map((l) => l.id), ["contract.code", "risk.R0"]);
  assert.match(ruleSummary(null, null, lines).text, /not a token contract/);
});

test("owner wallet with 10% fires R8; mint selector fires R3; no pool fires R6", () => {
  const L = byId(raw());
  assert.equal(L["risk.R8"].status, "flag");
  assert.equal(L["risk.R3"].status, "flag");
  assert.equal(L["risk.R6"].status, "flag");
  assert.equal(L["risk.R1"].status, "note");
  assert.equal(L["risk.R9"].status, "na");
  assert.equal(L["holders.top10"].status, "na");
});

test("only quote-side pools is a note, not a flag", () => {
  const L = byId(raw({ market: { ok: true, readAt: 1, apiUrl: "https://x", pairs: [], quotePairs: 5 } }));
  assert.equal(L["risk.R6"].status, "note");
  assert.equal(L["market.pools"].status, "ok");
});

test("market API down: market indicators are not checked, never clear", () => {
  const L = byId(raw({ market: { ok: false, readAt: 1, apiUrl: "https://x", error: "HTTP 429.", pairs: [], quotePairs: 0 } }));
  assert.equal(L["risk.R6"].status, "na");
  assert.equal(L["risk.R7"].status, "na");
});

test("proven stock token adds the issuer-controls note; partial match does not", () => {
  const full = byId(raw({ stock: { vetted: true, codehashMatch: true, beaconMatch: true, listedSymbol: "NVDA" }, slots: { impl: word(0), admin: word(0), beacon: addrWord("0xe10b6f6b275de231345c20d14ab812db62151b00") } }));
  assert.equal(full["risk.R12"].status, "note");
  assert.equal(full["risk.R2"].status, "flag");
  const part = byId(raw({ stock: { vetted: false, codehashMatch: true, beaconMatch: true, listedSymbol: null } }));
  assert.equal(part["risk.R12"], undefined);
  assert.equal(part["identity.stockToken"].status, "note");
});

test("dirty owner word is not treated as an address", () => {
  const r = raw();
  r.lens!.owner = { ok: true, data: `0x${"ff".repeat(32)}` };
  const L = byId(r);
  assert.equal(L["contract.owner"].value, "Answer is not an address");
  assert.equal(L["risk.R1"].status, "clear");
});

test("digest and root are stable and change when any shown value changes", () => {
  const a = buildLines(raw());
  const s1 = sealReport({ token: T, chainId: 4663, block: 100 }, a);
  const s2 = sealReport({ token: T, chainId: 4663, block: 100 }, buildLines(raw()));
  assert.equal(s1.digest, s2.digest);
  const b = a.map((l) => (l.id === "identity.symbol" ? { ...l, value: "TSX" } : l));
  const s3 = sealReport({ token: T, chainId: 4663, block: 100 }, b);
  assert.notEqual(s1.digest, s3.digest);
  assert.notEqual(s1.sourcesRoot, s3.sourcesRoot);
  assert.equal(countLines(a).flag >= 3, true);
});

test("selector scan skips PUSH data and finds real PUSH4 constants", () => {
  // PUSH32 whose data contains 63 40c10f19 must not count; a real PUSH4 must.
  const hidden = `0x7f${"63" + "40c10f19" + "00".repeat(27)}`;
  assert.equal(push4Set(hidden).has("40c10f19"), false);
  assert.deepEqual(foundSelectors("0x638456cb5900").map((s) => s.cap), ["pause"]);
  assert.deepEqual(foundSelectors(null), []);
});

test("clear indicator rows state their firing condition as 'Fires when:', fired rows keep the plain reason", () => {
  const r = raw();
  r.lens!.owner = { ok: true, data: `0x${"ff".repeat(32)}` };
  const L = byId(r);
  assert.equal(L["risk.R1"].status, "clear");
  assert.match(L["risk.R1"].reason!, /^Fires when: owner\(\)/);
  assert.equal(L["risk.R5"].status, "clear");
  assert.match(L["risk.R5"].reason!, /^Fires when: functions that set taxes/);
  assert.equal(L["risk.R3"].status, "flag");
  assert.doesNotMatch(L["risk.R3"].reason!, /Fires when/);
  for (const l of buildLines(r)) if (l.section === 4 && l.status === "clear") assert.match(l.reason ?? "", /^Fires when: /, l.id);
  assert.equal(clearReason("The oldest pool is young."), "Fires when: the oldest pool is young.");
  assert.equal(clearReason("EIP-1967 slot set."), "Fires when: EIP-1967 slot set.");
});

test("not-checked indicator rows say why first and never print the firing condition as a finding", () => {
  // Only quote-side pools (the USDG case): R7 has no pool age to read.
  const L = byId(raw({ market: { ok: true, readAt: 1, apiUrl: "https://x", pairs: [], quotePairs: 5 } }));
  assert.equal(L["risk.R7"].status, "na");
  assert.equal(L["risk.R7"].value, "Not checked");
  assert.match(L["risk.R7"].reason!, /^Not checked: neither market source lists a pool with this token as its base side/);
  assert.match(L["risk.R7"].reason!, /Fires when: the oldest pool is younger than 72 hours/);
  // Market API down: the error is kept as detail, the condition is labelled.
  const D = byId(raw({ market: { ok: false, readAt: 1, apiUrl: "https://x", error: "HTTP 429.", pairs: [], quotePairs: 0 } }));
  assert.match(D["risk.R6"].reason!, /^Not checked: neither market source answered\. HTTP 429\. HTTP 500\. Fires when: no pool at all, or less than /);
  for (const r of [raw(), raw({ market: { ok: false, readAt: 1, apiUrl: "https://x", error: "HTTP 429.", pairs: [], quotePairs: 0 } }), raw({ market: { ok: true, readAt: 1, apiUrl: "https://x", pairs: [], quotePairs: 5 } })])
    for (const l of buildLines(r)) if (l.section === 4 && l.status === "na") assert.match(l.reason ?? "", /^Not checked: .+\. (.+ )?Fires when: /, l.id);
  assert.equal(notCheckedReason("The explorer did not answer", "Source not verified.", "Blockscout: HTTP 403"), "Not checked: the explorer did not answer. Blockscout: HTTP 403. Fires when: source not verified.");
});

test("reason text stays out of the digest: changing it does not change the seal", () => {
  const lines = buildLines(raw({ market: { ok: true, readAt: 1, apiUrl: "https://x", pairs: [], quotePairs: 5 } }));
  const a = sealReport({ token: T, chainId: 4663, block: 100 }, lines);
  const b = sealReport({ token: T, chainId: 4663, block: 100 }, lines.map((l) => ({ ...l, reason: "other text" })));
  assert.equal(a.digest, b.digest);
  assert.equal(a.sourcesRoot, b.sourcesRoot);
});

test("an anchored record matches its report JSON and nothing else", () => {
  const lines = buildLines(raw());
  const seal = sealReport({ token: T, chainId: 4663, block: 100 }, lines);
  const report = { token: T, chainId: 4663, block: 100, lines };
  const rec = { token: T, dataBlock: 100, digest: seal.digest, sourcesRoot: seal.sourcesRoot };
  assert.equal(matchAnchored(report, rec).all, true);
  // Reasons and labels are not hashed: rewording them keeps the match.
  assert.equal(matchAnchored({ ...report, lines: lines.map((l) => ({ ...l, reason: "x", label: "y" })) }, rec).all, true);
  // A changed value, a changed check time, another block or another token do not match.
  assert.equal(matchAnchored({ ...report, lines: lines.map((l, i) => (i === 0 ? { ...l, value: "1 bytes" } : l)) }, rec).digest, false);
  assert.equal(matchAnchored({ ...report, lines: lines.map((l, i) => (i === 0 ? { ...l, checkedAt: l.checkedAt + 1 } : l)) }, rec).sourcesRoot, false);
  const later = matchAnchored({ ...report, block: 101 }, rec);
  assert.equal(later.digest, false);
  assert.equal(later.block, false);
  assert.equal(matchAnchored(report, { ...rec, token: OWNER }).all, false);
  assert.equal(looksLikeReport({ ...report }), true);
  assert.equal(looksLikeReport({ token: T, lines: [{}] }), false);
});

test("a report JSON from outside the server is refused when a link or source is not http(s) (or an rpc: text source)", () => {
  const lines = buildLines(raw());
  const ok = { token: T, chainId: 4663, block: 100, lines };
  assert.equal(looksLikeReport(ok), true);
  const withSource = (url: string) => ({ ...ok, lines: lines.map((l, i) => (i === 0 ? { ...l, source: { ...l.source, url } } : l)) });
  const withHref = (href: string) => ({ ...ok, lines: lines.map((l, i) => (i === 0 ? { ...l, href } : l)) });
  assert.equal(looksLikeReport(withSource("javascript:alert(1)")), false);
  assert.equal(looksLikeReport(withSource("JavaScript:alert(1)")), false);
  assert.equal(looksLikeReport(withSource("data:text/html,x")), false);
  assert.equal(looksLikeReport(withSource("rpc:eth_call:FluvLens.inspect")), true);
  assert.equal(looksLikeReport(withSource("rpc:x<script>")), false);
  assert.equal(looksLikeReport(withHref("javascript:alert(1)")), false);
  assert.equal(looksLikeReport(withHref("https://robinhoodchain.blockscout.com/address/0x1")), true);
  assert.equal(looksLikeReport({ ...ok, token: "javascript:alert(1)" }), false);
  assert.equal(isWebUrl("https://x.y/a?b=1"), true);
  assert.equal(isWebUrl(" javascript:alert(1)"), false);
});

// A Pons token before migration: DexScreener lists nothing, GeckoTerminal lists the launchpad curve (the FLUV case, 28 Nov 2026).
const CURVE = "0x3ea0ee10b5fff96fe47b49e57a2e6fe87e221165";
const gtCurve = {
  address: CURVE,
  dexId: "pons-v2",
  name: "TST / WETH",
  baseIsToken: true,
  reserveUsd: 4018.62,
  priceUsd: 0.0000044,
  volume24: 2945,
  buys24: 32,
  sells24: 13,
  createdAt: 1_790_000_005_000 - 3 * 3_600_000,
  fdv: 4415.8,
};
const gecko = (list: Raw["gecko"]["list"]) => ({ ok: true, readAt: 1_790_000_005, url: "https://api.geckoterminal.com/y", pools: list.length, topReserveUsd: 4018.62, list });
const W1 = "0x4444444444444444444444444444444444444444";
const W2 = "0x5555555555555555555555555555555555555555";
const e18 = 10n ** 18n;

test("no DexScreener pair: the GeckoTerminal launchpad curve is the market, named as such, never 'No pool found'", () => {
  const L = byId(raw({ gecko: gecko([gtCurve, { ...gtCurve, address: "0x6666666666666666666666666666666666666666", baseIsToken: false, dexId: "uniswap-v2-robinhood" }]) }));
  assert.equal(L["market.pools"].value, "1");
  assert.equal(L["market.pools"].status, "ok");
  assert.equal(L["market.pools"].source.label, "GeckoTerminal API");
  assert.match(L["market.launchpad"].value, /^Pons launchpad curve, not yet migrated to a DEX pool · reserve \$4,018.62$/);
  assert.equal(L["market.liquidityUsd"].label, "Reserve in the launchpad curve");
  assert.match(L["market.topPool"].value, /^Pons launchpad curve · TST\/WETH$/);
  assert.equal(L["risk.R6"].value, "$4,018.62 (Pons launchpad curve only)");
  assert.equal(L["risk.R6"].status, "flag");
  assert.equal(L["risk.R6"].source.label, "GeckoTerminal API");
  assert.equal(L["risk.R7"].status, "note");
  assert.match(L["risk.R7"].value, /^3\.0 hours old/);
  for (const l of buildLines(raw({ gecko: gecko([gtCurve]) }))) assert.notEqual(l.value, "No pool found", l.id);
});

test("both sources: same address kept once, GeckoTerminal-only pools added, sources named; migration is reported", () => {
  const ds = { pairAddress: "0x7777777777777777777777777777777777777777", dexId: "uniswap", labels: ["v2"], url: "https://dexscreener.com/robinhood/0x77", quoteSymbol: "WETH", priceUsd: 1, liquidityUsd: 20_000, volume24: 1, buys24: 1, sells24: 1, createdAt: 1_780_000_000_000, fdv: null };
  const r = raw({
    market: { ok: true, readAt: 1_790_000_005, apiUrl: "https://api.dexscreener.com/x", pairs: [ds], quotePairs: 0 },
    gecko: gecko([{ ...gtCurve, reserveUsd: 0 }, { ...gtCurve, address: ds.pairAddress, dexId: "uniswap-v2-robinhood", reserveUsd: 19_999 }, { ...gtCurve, address: `0x${"ab".repeat(32)}`, dexId: "pons-v2-dex", reserveUsd: 5_000 }]),
  });
  const m = marketPools(r);
  assert.equal(m.pairs.length, 3);
  assert.equal(m.geckoOnly, 2);
  assert.equal(m.migrated, true);
  const L = byId(r);
  assert.equal(L["market.pools"].source.label, "DexScreener API + GeckoTerminal API");
  assert.equal(L["market.liquidityUsd"].value, "$25,000");
  assert.equal(L["market.launchpad"].value, "Migrated from the Pons launchpad curve to a DEX pool");
  assert.equal(L["risk.R6"].status, "clear");
  // DexScreener alone (GeckoTerminal down) keeps the old shape.
  const only = byId(raw({ market: { ok: true, readAt: 1_790_000_005, apiUrl: "https://api.dexscreener.com/x", pairs: [ds], quotePairs: 0 } }));
  assert.equal(only["market.pools"].source.label, "DexScreener API");
  assert.equal(only["market.launchpad"], undefined);
  // Migrated, curve not in GeckoTerminal's first page: still said.
  const gone = byId(raw({ gecko: gecko([{ ...gtCurve, address: `0x${"cd".repeat(32)}`, dexId: "pons-v2-dex", reserveUsd: 50_000 }]) }));
  assert.equal(gone["market.launchpad"].value, "Migrated from the Pons launchpad curve to a DEX pool");
  assert.equal(gone["market.topPool"].value, "Pons pool (Uniswap v4) · TST/WETH");
});

test("top 10 leaves out the launchpad curve, pools and the v4 PoolManager, and shows the share with them", () => {
  const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
  const r = raw({
    gecko: gecko([gtCurve]),
    holdings: [
      { holder: T, label: "self", ok: true, balance: 0n, codeSize: 3000 },
      { holder: CURVE, label: "curve0", ok: true, balance: 823n * e18, codeSize: 9000 },
      { holder: PM, label: "v4pm", ok: true, balance: 10n * e18, codeSize: 24009 },
    ],
    explorer: {
      ok: true,
      readAt: 1_790_000_005,
      label: "Blockscout PRO API",
      holdersCount: 4,
      top: [
        { address: CURVE, value: 823n * e18, isContract: true },
        { address: W1, value: 28n * e18, isContract: false },
        { address: PM, value: 10n * e18, isContract: true },
        { address: W2, value: 27n * e18, isContract: false },
      ],
      verified: false,
      creator: null,
      creationTx: null,
    },
  });
  const L = byId(r);
  assert.equal(L["holders.top10"].value, "5.50%");
  assert.equal(L["holders.top10"].label, "Top 10 holders (pools, launchpad curve and burn excluded)");
  assert.match(L["holders.top10"].reason!, /Pons launchpad curve 0x3ea0ee10b5fff96fe47b49e57a2e6fe87e221165/);
  assert.match(L["holders.top10"].reason!, /Uniswap v4 PoolManager 0x8366/);
  assert.match(L["holders.top10"].reason!, /Without excluding them the top 10 hold 88\.80%/);
  assert.equal(L["holders.curve0"].label, "Held by the Pons launchpad curve");
  assert.equal(L["holders.curve0"].value, "823 (82.30%)");
  assert.equal(L["holders.v4PoolManager"].label, "Held by the Uniswap v4 PoolManager (all v4 pools)");
  assert.equal(L["risk.R9"].status, "clear");
  // The curve (from the market list) and the PoolManager (fixed address) are excluded even when the lens call did not name them.
  const noLens = byId({ ...r, holdings: [] });
  assert.equal(noLens["holders.top10"].value, "5.50%");
});

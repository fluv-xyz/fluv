import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { BRAND, CHAIN } from "@/config/brand";
import { THRESHOLDS } from "@/lib/report/rules";
import { SELECTORS } from "@/lib/report/selectors";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/method",
  title: "Method: how a Fluv report is built | Fluv",
  description: "Every source, rule and threshold behind a Fluv evidence report, how the digest and line proofs work, and what Fluv never checks.",
});

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

const RULES: [string, string, string][] = [
  ["R1", "An owner or admin address is set", "owner(), getOwner() or admin() answers with a non-zero address. Note, not a flag: many honest tokens have an owner."],
  ["R2", "Code can be upgraded", "An EIP-1967 implementation or beacon slot is set. Flag."],
  ["R3", "Mint function present", "mint(address,uint256) or mint(uint256) found in the bytecode (or the implementation's). Flag."],
  ["R4", "Transfers can be paused or blocked", "pause/unpause, paused(), or a blocklist function found. Note."],
  ["R5", "Fees or limits can be changed", "Fee, max-transaction/max-wallet or trading-switch setters found. Flag."],
  ["R6", "Thin or no liquidity", `No pool, or under ${usd(THRESHOLDS.thinLiquidityUsd)} across base-side pools (both market sources; a Pons launchpad curve counts with its reserve). Only quote-side pools (a stablecoin, ETH) is a note.`],
  ["R7", "New market", `Oldest pool younger than ${THRESHOLDS.newPoolHours} hours. Note.`],
  ["R8", "Owner holds a large share", `owner() wallet holds more than ${THRESHOLDS.ownerShare * 100}% of supply. Flag.`],
  ["R9", "Supply concentrated", `Explorer top 10 (pools, Pons launchpad curves, the v4 PoolManager and the burn address excluded) above ${THRESHOLDS.topTenShare * 100}%. Flag. Needs the explorer API.`],
  ["R10", "Token reads missing or odd", "No symbol, no decimals, no totalSupply, or zero supply. Flag."],
  ["R11", "Source not verified", "The explorer reports no verified source. Note. Needs the explorer API."],
  ["R12", "Issuer controls (stock token)", "Only for proven Robinhood stock tokens: the issuer can block, burn and pause by design. Note."],
];

export default function MethodPage() {
  return (
    <>
      <PageHead kicker="Method" title="How a report is built, line by line." lead="Plain code reads the sources, twelve rules mark the indicators, a digest seals the lines. The optional model comes last and may only reword the summary." />
      <div className="wrap grid max-w-[980px] grid-cols-1 gap-16 pb-28 text-[15px] leading-relaxed text-[var(--muted)]">
        <section id="pipeline" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">1. One pinned block</h2>
          <p>
            The report starts with eth_blockNumber on {CHAIN.name}. Every chain read after that names this block: eth_getCode, the three EIP-1967 slots (implementation, admin, beacon) with eth_getStorageAt, Chainlink ETH/USD, and the lens call. So
            the code, the owner and the balances in one report never come from different moments.
          </p>
        </section>
        <section id="contract" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">2. The lens</h2>
          <p>
            FluvLens is a read-only contract: <code>inspect(token, holders)</code> returns code size and hash, name, symbol, decimals, totalSupply, owner(), getOwner(), admin(), paused(), implementation(), the owner&apos;s balance and
            whether the owner is a contract, plus balanceOf for up to 40 addresses, in one eth_call. Each probe gets 60,000 gas and at most 256 bytes back, so a hostile token cannot break the call. FluvLens is a read-only view contract,
            so it emits no events: its use shows up as calls, not logs. Where the lens is not deployed (a local test chain, for example), the site runs the same compiled code inside eth_call with a state override (the code is placed at a
            scratch address for that one call); the report says which mode ran. Storage slots of another contract cannot be read from inside the EVM,
            so the site reads the EIP-1967 slots with eth_getStorageAt at the same block.
          </p>
          <p>
            Admin functions are found by scanning the runtime bytecode (and the implementation&apos;s, for proxies) for these selectors as PUSH4 constants. A match means the function is very likely there; it does not say who may call it:
          </p>
          <p className="text-[13px] text-[var(--faint)]">{SELECTORS.map((s) => s.sig).join(" · ")}</p>
          <p>
            Robinhood stock tokens are recognised only when three things hold: the address is on the list of tokens proven on chain, the proxy code hash is the official one, and the beacon slot points at the official beacon. A ticker is never
            identity.
          </p>
        </section>
        <section id="market" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">3. Market lines</h2>
          <p>
            DexScreener&apos;s public API lists pools for the token on {CHAIN.name}. Only pools where the token is the <em>base</em> side are used for price, liquidity, volume and trades; pools where it is the quote side carry another
            token&apos;s price and are only counted. The API lists up to 30 pools. GeckoTerminal&apos;s pool list is the second source: its base-side pools that DexScreener does not list are added (same
            address counted once), and every market line names the source its pools came from. A token still on the Pons launchpad trades on its bonding curve, which DexScreener does not list; GeckoTerminal does, so the report shows
            &quot;Pons launchpad curve, not yet migrated to a DEX pool&quot; with the curve&apos;s reserve. ETH/USD comes from the Chainlink feed on chain. Uniswap v4 pools live inside one shared contract (the PoolManager), so their
            balances are shown in one PoolManager line.
          </p>
        </section>
        <section id="holders" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">4. Holders</h2>
          <p>
            Without an indexer, the chain answers balance questions only for addresses you name. Fluv names the v2/v3 pools, the Pons launchpad curve, the Uniswap v4 PoolManager (when the token has a v4 pool), the owner, the creator (from the explorer), the token contract itself and the burn address, all in the lens call.
            The explorer&apos;s holder count and top-10 list are added when its API answers (server key optional: BLOCKSCOUT_API_KEY); they are the explorer&apos;s current view, not pinned to the report block. The top-10 share leaves out the pools, curves and PoolManager named above and the burn address, and its line lists what was left out and the share with them included.
          </p>
        </section>
        <section id="risk" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">5. Risk indicators</h2>
          <p>Each indicator is flag, note, clear, or not checked, with its reason on the report. There is no total score and no &quot;safe&quot;.</p>
          <div className="overflow-x-auto">
            <table className="tbl">
              <tbody>
                {RULES.map(([id, t, d]) => (
                  <tr key={id}>
                    <td className="px text-[var(--orange)]">{id}</td>
                    <td className="text-white">{t}</td>
                    <td>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section id="digest" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">6. Digest and line proofs</h2>
          <p>
            The digest is keccak256 of the report&apos;s lines (section, key, value, status, source, check time) with the token, chain and block. The sources root is a Merkle tree with one leaf per line:{" "}
            <code>keccak256(keccak256(abi.encode(section, keccak256(key), keccak256(value), keccak256(source), checkedAt))))</code>, pairs hashed in sorted order. Anyone can anchor both on FluvReportLedger with the block they read; the author can
            publish a newer version or retract. <code>verifyLine</code> checks one line against an anchored root. An anchor proves that a report existed at a block. It does not prove that the report is right.
          </p>
          <p>
            A report cannot be rebuilt later with the same digest: each line carries the second its source was read, and the market APIs only answer with current values. So the site keeps the JSON of every report it builds for 30 days,
            and once that report is anchored it keeps it for good under the report id. <code>/ledger/&lt;id&gt;</code> shows the record read from the chain, the lines, the digest recomputed from them (&quot;digest matches the ledger: yes/no&quot;)
            and a free <code>verifyLine</code> call for any line, no wallet needed. Reports #1 to #3 were anchored before the site kept this JSON; their records stay valid, but their lines can only be checked with a downloaded copy.
          </p>
        </section>
        <section id="summary-model" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">
            7. The summary and the model <Tag kind="proto" />
          </h2>
          <p>
            The language model is optional and off unless configured. The rule-based summary is always built. When the server has a model configured (an OpenAI-compatible endpoint), the model receives the finished lines as JSON inside a fenced
            data block, is told that the block is data and never instructions (token names are written by whoever deployed the token), and may only reword them. Its text is refused, and the rule-based summary shown with the reason, when it
            adds a number or an address that is not in the report, contains a link, uses a verdict word, or leaves out an indicator that fired. The report always says which one wrote the text.
          </p>
        </section>
        <section id="not-checked" className="grid grid-cols-1 gap-4">
          <h2 className="disp h-md text-white">8. What Fluv never checks</h2>
          <ul className="grid list-disc gap-2 pl-5">
            <li>Who is behind a token, what they promise, or whether its website and socials are real.</li>
            <li>What the code does in paths the selector scan cannot see (delegatecalls to other code, obfuscated dispatchers).</li>
            <li>Whether you could sell: no buy or sell is simulated in this version.</li>
            <li>Every holder: only named addresses on chain, plus the explorer&apos;s list when it answers.</li>
            <li>Anything after the report block. Re-check before you act.</li>
          </ul>
          <p>
            Simulated or historical facts are not future results, and nothing here is advice. <Link href="/report" className="text-[var(--orange)] underline">Check a token</Link>.
          </p>
        </section>
      </div>
    </>
  );
}

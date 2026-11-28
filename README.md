# Fluv

Information about a token is spread over charts, explorers and promotion, and it is hard to tell a checked fact from a claim. Fluv turns a Robinhood Chain token address into one evidence report: market, contract, holders and risk indicators, where every line carries its source and the time it was read, and everything that could not be read is listed as not available. Plain code reads the chain and public APIs; an optional language model may only reword the summary.

Follow the evidence behind each token. Token research tools.

## Read this before anything else

This repository is the working code behind https://fluv.xyz.

- **What runs today.** Reports for any ERC-20 address on Robinhood Chain (no wallet, no account), a feed of tokens checked on the site, a read-only report API, per-line Merkle proofs, and anchoring a report's digest on chain from your own wallet.
- **What reads live data.** Every chain read of a report is pinned to one block: code, the three EIP-1967 slots, Chainlink ETH/USD and one `FluvLens.inspect` call (names, supply, owner/admin/paused probes, balances of named addresses). Market lines come from the DexScreener and GeckoTerminal public APIs; holder lists and verified-source status from Robinhood Chain's Blockscout API when it answers.
- **The contracts.** `FluvLens` (read-only lens) and `FluvReportLedger` (report digests, versions, retractions, `verifyLine`) are deployed on Robinhood Chain (28 Nov 2026), verified on Blockscout, and match this repository's build byte for byte (`verify-deployment` prints MATCH). Every report says whether the deployed lens ran.
- **Planned, not built.** Change monitoring and alerts, batch checks, higher API quota, buy/sell simulation. Token features are Concepts.
- **What nothing here claims.** A report is evidence, not a verdict: there is no "safe" label, an indicator that did not fire is not a promise, and nothing here is advice. No promised value for $FLUV.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/report`, `/report/[address]`, `/feed`, `/ledger`, `/ledger/[id]`, `/method`, `/api-docs`, `/token`) and API routes (`/api/report`, `/api/feed`, `/api/ledger`, `/api/ledger/[id]`, `/api/proof`, `/api/chain`, `/api/rpc`). |
| `src/lib/report/` | Pure report logic: the twelve indicator rules, the bytecode selector scan, the digest and Merkle tree (same formula as the contract), and the guard rails around the optional model. Unit tested. |
| `src/lib/server/` | Pinned-block chain reads, the lens call, market and explorer sources, the feed store, ledger event scans, the optional model call. |
| `src/components/` | Report view, anchor panel, feed and ledger tables, the pixel hero terminal, the wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed contract addresses), presets. |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`). |
| `scripts/` | `verify-deployment` and the contract artifact builder. |
| `public/` | Brand images and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
forge test --match-contract Fork --fork-url https://rpc.mainnet.chain.robinhood.com --evm-version cancun
```

### What was checked for this snapshot

28 Nov 2026 (UTC), Node.js 25, forge 1.5.1: typecheck exit 0; `npm test` 40 pass / 0 fail (report rules, selector scan, Merkle parity with Solidity, model guard rails including a hostile token name, relay, rate limits, deployment checks); `next build` 24 routes; `forge test` 41 passed (FluvLens unit + hostile tokens + fuzz, FluvReportLedger unit + fuzz, 5 invariants) and 4 fork tests on a Robinhood Chain fork. An end-to-end run on an anvil fork with chain id 4663 (both contracts deployed, injected test wallets) passed 9 of 9 browser steps, and `verify-deployment` printed MATCH for the true deployment and MISMATCH for swapped addresses. On Robinhood Chain itself (28 Nov 2026) both deployment receipts have status 1, `verify-deployment` printed MATCH for the two addresses above, and Blockscout verified both sources. Later the same day, after the `/ledger/<id>` change: `npm test` 47 pass / 0 fail (53 after the report page stopped linking to anchored versions whose lines are not held and gave not-checked indicators their own sentence), and a local run on an anvil fork with a Redis REST stand-in anchored a freshly built report, then `/api/ledger/1` returned it with digest and sources root matching and `verifyLine` answered true for all 29 lines. After the market lines started using GeckoTerminal's pools when DexScreener does not list them (a Pons launchpad curve before migration) and the top-10 share started leaving out launchpad curves and the Uniswap v4 PoolManager: `npm test` 56 pass / 0 fail, and live reports were checked for a token still on the Pons curve, a migrated Pons token, USDG and NVDA.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7040. Reports, the feed and the API work with no configuration. Without `BLOCKSCOUT_API_KEY` the holder and verified-source lines say "not available" when the public explorer refuses server requests; without `LLM_API_KEY` the summary is rule-based and says so.

## Contracts

| Contract | Address | Deploy block | Creation tx |
|---|---|---|---|
| FluvLens | [`0x3e9313f76e9a96e96a881a6dab49282c03e0046b`](https://robinhoodchain.blockscout.com/address/0x3e9313f76e9a96e96a881a6dab49282c03e0046b?tab=contract) | 124766455 | [`0xbc497bb6…`](https://robinhoodchain.blockscout.com/tx/0xbc497bb63b23afcee360aa4b6afb323cd7724cbed106c62186813045434368c9) |
| FluvReportLedger | [`0x72be642fd580e597f57f31eb92b7274e3bc5076b`](https://robinhoodchain.blockscout.com/address/0x72be642fd580e597f57f31eb92b7274e3bc5076b?tab=contract) | 124766537 | [`0x0cd0a380…`](https://robinhoodchain.blockscout.com/tx/0x0cd0a380fe2a87eec5279c39ea45dff85fa4849d1daeb698f798415bb64148f2) |

Both were deployed from `0xc82c6a9d09d93d8dbc2b83a59612c0c41987780f` with no constructor arguments and are verified on Blockscout (solc 0.8.28, standard JSON input).

`FluvLens` returns many facts about one token in a single `eth_call`; each probe is capped in gas and return size so a hostile token cannot break it. `FluvReportLedger` records report digests (token, data block, digest, sources root, schema), lets the author publish a newer version or retract one, and checks a single line against an anchored root with `verifyLine`. Neither contract has an owner, an admin, a fee or an upgrade path, and neither holds funds. An anchor proves that a report existed at a block; it does not prove that the report is right. A report cannot be rebuilt later with the same digest (each line carries the second its source was read), so the site keeps the JSON of each report it builds and pins it to its anchor: `/ledger/<id>` shows the record, the lines, the digest recomputed against the ledger and a free `verifyLine` for any line. Reports #1 to #3 were anchored before the site kept that JSON; their records stay valid, but their lines can only be checked with a downloaded copy.

## Verify a deployment

```
npm run verify-deployment -- --lens 0x3e9313f76e9a96e96a881a6dab49282c03e0046b --lens-tx 0xbc497bb63b23afcee360aa4b6afb323cd7724cbed106c62186813045434368c9 --ledger 0x72be642fd580e597f57f31eb92b7274e3bc5076b --ledger-tx 0x0cd0a380fe2a87eec5279c39ea45dff85fa4849d1daeb698f798415bb64148f2
```

The script compares the bytecode and creation input on Robinhood Chain with the build in this repository and prints MATCH or the first difference.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- Robinhood Chain JSON-RPC (server: `ROBINHOOD_RPC_URL`, else public endpoints). A report is rebuilt at most once a minute per token; failed reads are never cached.
- DexScreener public API: pools where the token is the base side (up to 30 listed). Quote-side pools are counted, never used for price.
- GeckoTerminal public API: pool count and largest reserve, as a second market source.
- Robinhood Chain Blockscout API: holder count, top holders, verified source, creator. Its current view, not pinned to the report block.
- Chainlink ETH/USD on Robinhood Chain.
- Anything a source did not return is a "not available" line with the reason.

## Token

$FLUV is the community token of Fluv on Robinhood Chain. Contract address: `0xc455a8de1f22eb4b2f81064df492a36b542b90bf` (launched on Pons, https://fluv.xyz/token). It has no promised value. Extra report quota, batch checks and API access are planned token features; reports work without the token.

## Deploy your own

Import the repository into a Next.js host (framework preset Next.js, root `./`). Every variable is optional:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Private Robinhood Chain RPC for server reads | `https://…` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Public RPC override for the browser | `https://…` |
| `BLOCKSCOUT_API_KEY` | Holder lists and verified-source status through the Blockscout PRO API | starts with `proapi_` |
| `LLM_API_KEY` | Optional model that rewords the summary | the provider's API key |
| `LLM_API_URL` | OpenAI-compatible chat completions URL (default OpenRouter) | `https://…/chat/completions` |
| `LLM_MODEL` | Model id at that endpoint | provider model id |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared store for rate limits and the feed | Redis REST URL and token |
| `STORE_KEY_PREFIX` | Key prefix in that store | default `fluv:` |

After the deploy, check that `/` answers 200 and `/api/chain` and `/api/proof` return JSON. For your own contracts: no constructor arguments, any order (for example `forge create`); put the addresses and deploy blocks into `src/config/contracts.ts`, then run `npm run verify-deployment` with your addresses.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contracts, the API routes, the report rules and the model guard rails are in scope; wallets, RPC providers, explorers, market APIs and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted fonts: Instrument Serif and Pixelify Sans (SIL Open Font License 1.1) and Departure Mono by Helena Zhang (SIL Open Font License 1.1); license texts are in `src/fonts/`. Wallet logos belong to their projects and are used only to identify the wallet. Fluv is not affiliated with Robinhood; "Robinhood Chain" is used only as a network name. The Fluv name, logo and artwork belong to the project and are not licensed for reuse as a brand.

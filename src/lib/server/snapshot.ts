import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { ETH_USD_FEED, USDG } from "@/config/dex";
import { CONTRACTS, ledgerLive, lensLive } from "@/config/contracts";
import { FEED_ABI } from "@/lib/abi";
import { rpcBatch } from "@/lib/server/chainread";

/* Light live facts for every page: head block and its time, average block time over the last 100,000 blocks, gas price,
 * base fee of the last 24 blocks (eth_feeHistory), Chainlink ETH/USD, USDG supply and code, and whether Fluv's lens and ledger have code. */

export type ChainSnapshot = {
  block: number | null;
  time: number | null;
  blockSeconds: number | null;
  gasPriceWei: string | null;
  baseFees: { block: number; wei: string }[];
  ethUsd: { price: number; updatedAt: number; feed: string } | null;
  lensCode: boolean | null;
  ledgerCode: boolean | null;
  usdg: { address: string; hasCode: boolean; supply: string | null } | null;
  /** Which optional sources this server has (never their values). */
  config: { explorerKey: boolean; model: string | null };
  readAt: number;
};

const SPAN = 100_000;

export async function readSnapshot(): Promise<ChainSnapshot> {
  const head = await rpcBatch<unknown>([{ method: "eth_getBlockByNumber", params: ["latest", false] }]).catch(() => [null]);
  const blk = head[0] as { number?: string; timestamp?: string } | null;
  const n = blk?.number ? Number(BigInt(blk.number)) : null;
  const calls = [
    { method: "eth_gasPrice", params: [] },
    { method: "eth_call", params: [{ to: ETH_USD_FEED, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, "latest"] },
    { method: "eth_getBlockByNumber", params: [`0x${Math.max(0, (n ?? SPAN) - SPAN).toString(16)}`, false] },
    { method: "eth_getCode", params: [USDG.address, "latest"] },
    { method: "eth_call", params: [{ to: USDG.address, data: "0x18160ddd" }, "latest"] },
    { method: "eth_feeHistory", params: ["0x18", "latest", []] },
    { method: "eth_getCode", params: [lensLive() ? CONTRACTS.lens : USDG.address, "latest"] },
    { method: "eth_getCode", params: [ledgerLive() ? CONTRACTS.ledger : USDG.address, "latest"] },
  ];
  const r = await rpcBatch<unknown>(calls).catch(() => calls.map(() => null));
  const time = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
  let ethUsd: ChainSnapshot["ethUsd"] = null;
  try {
    if (typeof r[1] === "string" && r[1].length > 2) {
      const [, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r[1] as `0x${string}` });
      if (answer > 0n) ethUsd = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt), feed: ETH_USD_FEED };
    }
  } catch {
    ethUsd = null;
  }
  const old = n !== null ? (r[2] as { timestamp?: string } | null) : null;
  const blockSeconds = time !== null && old?.timestamp ? (time - Number(BigInt(old.timestamp))) / SPAN : null;
  const has = (x: unknown) => typeof x === "string" && x.length > 2;
  const fh = r[5] as { oldestBlock?: string; baseFeePerGas?: string[] } | null;
  const baseFees =
    fh?.oldestBlock && Array.isArray(fh.baseFeePerGas)
      ? fh.baseFeePerGas.slice(0, 24).map((w, i) => ({ block: Number(BigInt(fh.oldestBlock!)) + i, wei: BigInt(w).toString() }))
      : [];
  return {
    block: n,
    time,
    blockSeconds,
    gasPriceWei: typeof r[0] === "string" ? BigInt(r[0]).toString() : null,
    baseFees,
    ethUsd,
    usdg: { address: USDG.address, hasCode: has(r[3]), supply: has(r[4]) ? BigInt(r[4] as string).toString() : null },
    lensCode: lensLive() ? has(r[6]) : null,
    ledgerCode: ledgerLive() ? has(r[7]) : null,
    config: { explorerKey: Boolean(process.env.BLOCKSCOUT_API_KEY?.trim()), model: process.env.LLM_API_KEY?.trim() ? process.env.LLM_MODEL?.trim() || "openai/gpt-4o-mini" : null },
    readAt: Date.now(),
  };
}

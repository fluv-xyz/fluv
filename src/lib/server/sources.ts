import "server-only";
import { CHAIN } from "@/config/brand";
import { readCappedResponse } from "@/lib/server/capped";
import type { Pair, Raw } from "@/lib/report/rules";

/*
 * Off-chain sources for a report: DexScreener (pools, liquidity, volume), GeckoTerminal (second market source) and the
 * Robinhood Chain Blockscout API (holders, verified source, creator). Each answer says when it was read; a failure becomes
 * a "not available" reason, never an empty result that looks like data.
 */

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const now = () => Math.floor(Date.now() / 1000);

async function getJson(url: string, ms = 6_000, max = 1_500_000): Promise<{ ok: true; body: unknown } | { ok: false; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { cache: "no-store", signal: ctrl.signal, headers: { accept: "application/json", "user-agent": UA } });
    if (res.status === 402 || res.status === 401) return { ok: false, error: `The API asked for a key (HTTP ${res.status}).` };
    if (res.status === 403) return { ok: false, error: "The API answered with a bot challenge (HTTP 403)." };
    if (res.status === 429) return { ok: false, error: "The API is rate limiting (HTTP 429)." };
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}.` };
    const text = await readCappedResponse(res, max);
    if (text === null) return { ok: false, error: "Answer too large." };
    try {
      return { ok: true, body: JSON.parse(text) };
    } catch {
      return { ok: false, error: "The answer was not JSON (likely a bot challenge page)." };
    }
  } catch (e) {
    return { ok: false, error: (e as Error).name === "AbortError" ? `No answer within ${ms / 1000} s.` : "Network error." };
  } finally {
    clearTimeout(timer);
  }
}

/** One retry after a short pause for answers that may pass on a second try (timeouts, 429, network). */
async function getJsonRetry(url: string, ms = 6_000) {
  const a = await getJson(url, ms);
  if (a.ok || /key|challenge|not JSON/.test(a.error)) return a;
  await new Promise((r) => setTimeout(r, 700));
  return getJson(url, ms);
}

const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

type DsPair = {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  labels?: string[];
  baseToken?: { address?: string };
  quoteToken?: { address?: string; symbol?: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  pairCreatedAt?: number;
  fdv?: number;
};

export async function readMarket(token: string): Promise<Raw["market"]> {
  const apiUrl = `https://api.dexscreener.com/token-pairs/v1/robinhood/${token}`;
  const a = await getJsonRetry(apiUrl);
  const readAt = now();
  if (!a.ok) return { ok: false, readAt, apiUrl, error: `DexScreener: ${a.error}`, pairs: [], quotePairs: 0 };
  const list = (Array.isArray(a.body) ? a.body : []) as DsPair[];
  const mine = list.filter((p) => p.chainId === "robinhood");
  // A token also shows up as the QUOTE side of other pools; those rows carry another token's price, so they are counted, not used.
  const base = mine.filter((p) => p.baseToken?.address?.toLowerCase() === token);
  const pairs: Pair[] = base.slice(0, 30).map((p) => ({
    pairAddress: (p.pairAddress ?? "").toLowerCase(),
    dexId: p.dexId ?? "dex",
    labels: Array.isArray(p.labels) ? p.labels.slice(0, 3) : [],
    url: p.url ?? `https://dexscreener.com/robinhood/${p.pairAddress}`,
    quoteSymbol: p.quoteToken?.symbol ?? "?",
    priceUsd: num(p.priceUsd),
    liquidityUsd: num(p.liquidity?.usd),
    volume24: num(p.volume?.h24),
    buys24: num(p.txns?.h24?.buys),
    sells24: num(p.txns?.h24?.sells),
    createdAt: num(p.pairCreatedAt),
    fdv: num(p.fdv),
  }));
  return { ok: true, readAt, apiUrl, pairs, quotePairs: mine.length - base.length };
}

type GtPool = {
  attributes?: {
    address?: string;
    name?: string;
    reserve_in_usd?: string;
    base_token_price_usd?: string;
    pool_created_at?: string;
    fdv_usd?: string;
    volume_usd?: { h24?: string };
    transactions?: { h24?: { buys?: number; sells?: number } };
  };
  relationships?: { base_token?: { data?: { id?: string } }; dex?: { data?: { id?: string } } };
};

export async function readGecko(token: string): Promise<Raw["gecko"]> {
  const url = `https://api.geckoterminal.com/api/v2/networks/robinhood/tokens/${token}/pools?page=1`;
  const a = await getJsonRetry(url);
  const readAt = now();
  if (!a.ok) return { ok: false, readAt, url, error: `GeckoTerminal: ${a.error}`, pools: null, topReserveUsd: null, list: [] };
  const data = ((a.body as { data?: GtPool[] }).data ?? []) as GtPool[];
  const reserves = data.map((d) => num(d.attributes?.reserve_in_usd)).filter((x): x is number => x != null);
  // Every pool with its venue, so a pool DexScreener does not list (a launchpad curve, a new v4 pool) still counts.
  const list = data
    .filter((d) => /^0x([0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(d.attributes?.address ?? ""))
    .slice(0, 30)
    .map((d) => {
      const at = d.attributes!;
      const created = at.pool_created_at ? Date.parse(at.pool_created_at) : NaN;
      const baseId = d.relationships?.base_token?.data?.id ?? "";
      return {
        address: at.address!.toLowerCase(),
        dexId: d.relationships?.dex?.data?.id ?? "dex",
        name: String(at.name ?? "").slice(0, 80),
        baseIsToken: baseId.toLowerCase() === `robinhood_${token}`,
        reserveUsd: num(at.reserve_in_usd),
        priceUsd: num(at.base_token_price_usd),
        volume24: num(at.volume_usd?.h24),
        buys24: num(at.transactions?.h24?.buys),
        sells24: num(at.transactions?.h24?.sells),
        createdAt: Number.isFinite(created) ? created : null,
        fdv: num(at.fdv_usd),
      };
    });
  return { ok: true, readAt, url, pools: data.length, topReserveUsd: reserves.length ? Math.max(...reserves) : null, list };
}

/**
 * Blockscout for Robinhood Chain. With BLOCKSCOUT_API_KEY ("proapi_…", server only) the PRO API answers server requests;
 * without it the public explorer API is asked, which may answer bots with a challenge: then holders are "not available".
 */
export async function readExplorer(token: string): Promise<Raw["explorer"]> {
  const key = process.env.BLOCKSCOUT_API_KEY?.trim() || "";
  const base = key ? `https://api.blockscout.com/${CHAIN.id}/api/v2` : `${CHAIN.explorer}/api/v2`;
  const label = key ? "Blockscout PRO API" : "Blockscout API";
  const q = key ? `?apikey=${encodeURIComponent(key)}` : "";
  const empty = { holdersCount: null, top: [], verified: null, creator: null, creationTx: null };
  const [t, h, ad] = await Promise.all([getJsonRetry(`${base}/tokens/${token}${q}`), getJsonRetry(`${base}/tokens/${token}/holders${q}`), getJsonRetry(`${base}/addresses/${token}${q}`)]);
  const readAt = now();
  if (!t.ok && !h.ok && !ad.ok) {
    const why = t.ok ? "" : t.error;
    return { ok: false, readAt, label, reason: `${label}: ${why}${key ? "" : " Holder lists need BLOCKSCOUT_API_KEY on the server."}`, ...empty };
  }
  const tb = (t.ok ? t.body : {}) as { holders_count?: string; holders?: string };
  const hb = (h.ok ? h.body : {}) as { items?: { address?: { hash?: string; is_contract?: boolean }; value?: string }[] };
  const ab = (ad.ok ? ad.body : {}) as { is_verified?: boolean; creator_address_hash?: string; creation_transaction_hash?: string; creation_tx_hash?: string };
  const top = (hb.items ?? [])
    .filter((i) => /^0x[0-9a-fA-F]{40}$/.test(i.address?.hash ?? "") && /^\d+$/.test(i.value ?? ""))
    .slice(0, 25)
    .map((i) => ({ address: i.address!.hash!.toLowerCase(), value: BigInt(i.value!), isContract: Boolean(i.address!.is_contract) }));
  return {
    ok: true,
    readAt,
    label,
    holdersCount: num(tb.holders_count ?? tb.holders),
    top,
    verified: ad.ok ? Boolean(ab.is_verified) : null,
    creator: ab.creator_address_hash?.toLowerCase() ?? null,
    creationTx: ab.creation_transaction_hash ?? ab.creation_tx_hash ?? null,
  };
}

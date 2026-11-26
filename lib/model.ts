// Token Radar, model radar-2: one sealed snapshot of the protocol universe in, one ranked board out.
//
// Coverage. The board scores EVERY protocol in the snapshot that records no token (both gecko_id and
// symbol null in DefiLlama's record): 342 of the 758. The house watchlist (40 slugs at or above the
// $50M floor, with its exclusions) is a floor, never a ceiling: 132 of the scored protocols sit at or
// above the floor and 210 more between $5M and $50M. The other 416 protocols record a token already;
// they are never ranked, but they are not ignored either: they are the peer set the value model and
// the launch odds are estimated from, and the dashboard accounts for every one of them (144 carry a
// market cap in the snapshot, 272 record a token DefiLlama prices at nothing here).
//
// Language. A scored protocol "records no token". The snapshot is one index's record on one day; it
// cannot prove a token does not exist, and this model never claims it does.
//
// Implied value (what a launch would plausibly be worth, from the snapshot's own figures only):
//
//   multiple(cat) = median mcap/TVL of the category's token-bearing peers that carry a market cap,
//                   shrunk toward the global median (0.1691) when the category has fewer than 8 such
//                   peers: (n x median + (8 - n) x global) / 8, then clamped to [0.03, 2.5]; a
//                   category with no priced peers uses the global median.
//   growthMult    = 1 + clamp(change_7d, -60, 120) / 100 x 0.4
//   maturityMult  = 0.75 + 0.35 x min(age_days, 1095) / 1095     (unknown age: 365 days)
//   breadthMult   = 1 + 0.04 x min(chains - 1, 5)
//   implied_fdv   = max(1, round(tvl x multiple x growthMult x maturityMult x breadthMult))
//
// Launch odds (the chance this protocol is one that issues a token of its own, estimated from peers):
//
//   base rate     = share of protocols recording a token inside the same category x TVL band cell,
//                   smoothed: (k + 8 x prior) / (n + 8), where prior is the average of the category's
//                   own token share and the band's own token share, each smoothed toward the global
//                   share (416/758 = 0.549) with weight 4. Bands: <$10M, $10-50M, $50-200M, $200M-$1B,
//                   $1B and up.
//   age factor    = 1.0 under a year tracked, easing linearly to 0.55 at four years: a protocol that
//                   has run four years with no token on record is likelier to stay that way (0.9 when
//                   the listing date is unknown).
//   growth factor = 1 + clamp(change_7d, -50, 50) / 250, inside [0.8, 1.2]; no reported change: 1.0.
//   odds          = clamp(base rate x age factor x growth factor, 0.02, 0.97)
//
// Expected value (printed on the page with its assumption; the dashboard's farm picks lead with it):
//
//   EV = odds x implied_fdv x 0.05
//
//   0.05 is an ASSUMED community-allocation share: the fraction of a launch's value a points or
//   airdrop programme of this kind typically routes to early users. It is an assumption, stated
//   here and on the page, not a figure from the snapshot. EV is the expected size of that community
//   pool, before it is divided among however many wallets farm it.
//
// No protocol name is ever special-cased: one function scores every row. Protocols whose record
// marks them as an exchange, a wrapped/staked/bridged product of another token, or a versioned pool
// of another protocol are scored like the rest (the gate wants coverage) but carry a flag, because a
// launch of their own, if one ever came, would not be a community farm of the usual kind; the
// dashboard's default view can hide them, and its coverage view lists each with its reason.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** Assumed community-allocation share of a launch's implied value (stated assumption, see header). */
export const ALLOC_PCT = 0.05;

/** Board rows up to this rank (by implied value) carry the full six-step plan; the rest a light one. */
export const FULL_PLAN_ROWS = 200;

/** How many priced live-token protocols the dashboard's set-aside view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The model's numeric constants, as the dashboard's methodology section states them. */
export interface ModelConstants {
  alloc_pct: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_extra: number;
  mult_floor: number;
  mult_cap: number;
  mult_shrink_peers: number;
  odds_min: number;
  odds_max: number;
  global_multiple: number;
  global_token_share: number;
}

export const MODEL: ModelConstants = {
  alloc_pct: ALLOC_PCT,
  growth_weight: 0.4,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.75,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0.04,
  breadth_max_extra: 5,
  mult_floor: 0.03,
  mult_cap: 2.5,
  mult_shrink_peers: 8,
  odds_min: 0.02,
  odds_max: 0.97,
  global_multiple: 0, // filled from the snapshot in buildRadar
  global_token_share: 0, // filled from the snapshot in buildRadar
};

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    breadth_multiplier: number;
    launch_odds: number;
    expected_value_usd: number;
    plan_cost_usd: number;
  };
  farm_steps: string[];
}

/** The dashboard's full view of one scored row: every factor, the odds, the EV and the plan. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  implied_value_usd: number;
  launch_odds: number;
  expected_value_usd: number;
  plan_cost_usd: number;
  plan_chain: string | null;
  tier: 'full' | 'light';
  flag: string | null;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's peer statistics, as the methodology section prints them. */
export interface CategoryStat {
  category: string;
  protocols: number;
  pre_token: number;
  priced_peers: number;
  multiple: number;
  token_share: number;
}

/** Everything the dashboard needs: the board, the set-aside live set, the accounting, the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  counts: {
    total: number;
    scored: number;
    watchlist: number;
    at_floor: number;
    below_floor: number;
    token_recorded: number;
    token_priced: number;
    token_unpriced: number;
    flagged: number;
  };
  categories: CategoryStat[];
  chain_costs: Record<string, number>;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all in the snapshot. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Exchange names the field guide lists: a name starting with one is an exchange's own product. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/**
 * Why a scored protocol is flagged, or null. Flags never change a score; they tell the reader that a
 * launch of this protocol's own, if one ever came, would not be a community farm of the usual kind.
 */
export function flagOf(p: SnapshotProtocol): string | null {
  const c = p.category ?? '';
  if (c === 'CEX' || EXCHANGE_PREFIX.test(p.name)) return 'exchange';
  if (c === 'Liquid Staking' || c === 'Liquid Restaking' || c === 'Restaked BTC' || c === 'Stablecoin Wrapper' || /\b(wrapped|staked|staking)\b/i.test(p.name)) return 'wrapped-staked';
  if (c === 'Bridge' || c === 'Canonical Bridge' || c === 'Cross Chain Bridge') return 'bridge';
  if (VERSIONED.test(p.name)) return 'versioned';
  return null;
}

/** The TVL band a protocol's launch-odds cell uses. */
export function bandOf(tvl: number): number {
  if (tvl < 10_000_000) return 0;
  if (tvl < 50_000_000) return 1;
  if (tvl < 200_000_000) return 2;
  if (tvl < 1_000_000_000) return 3;
  return 4;
}

export const BAND_LABELS = ['under $10M', '$10-50M', '$50-200M', '$200M-$1B', '$1B and up'];

/** Peer statistics estimated from the snapshot itself: multiples, token shares, odds cells. */
export interface PeerStats {
  globalMultiple: number;
  globalShare: number;
  multipleOf: Map<string, number>;
  categoryStats: CategoryStat[];
  oddsOf: (p: SnapshotProtocol) => number;
}

/** The median of a non-empty list. */
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Estimate every peer statistic from the snapshot: no constant here comes from outside it. */
export function peerStats(snapshot: Snapshot, model: ModelConstants): PeerStats {
  const ps = snapshot.protocols;
  const tokenShare = ps.filter((p) => !isPreToken(p)).length / ps.length;

  // Category multiples from the priced peers (a recorded token with a market cap in the snapshot).
  const priced = ps.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const globalMultiple = median(priced.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCat = new Map<string, SnapshotProtocol[]>();
  for (const p of ps) {
    const c = p.category ?? 'Uncategorized';
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c)!.push(p);
  }
  const multipleOf = new Map<string, number>();
  const categoryStats: CategoryStat[] = [];
  for (const [c, arr] of byCat) {
    const peers = arr.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
    let multiple = globalMultiple;
    if (peers.length > 0) {
      const med = median(peers.map((p) => p.mcap_usd! / p.tvl_usd));
      const k = model.mult_shrink_peers;
      multiple = peers.length >= k ? med : (peers.length * med + (k - peers.length) * globalMultiple) / k;
    }
    multiple = round4(clamp(multiple, model.mult_floor, model.mult_cap));
    multipleOf.set(c, multiple);
    categoryStats.push({
      category: c,
      protocols: arr.length,
      pre_token: arr.filter(isPreToken).length,
      priced_peers: peers.length,
      multiple,
      token_share: round4(arr.filter((p) => !isPreToken(p)).length / arr.length),
    });
  }
  categoryStats.sort((a, b) => b.protocols - a.protocols);

  // Launch-odds cells: category x TVL band token shares, smoothed toward a category/band prior.
  const cell = new Map<string, { n: number; k: number }>();
  const catCount = new Map<string, { n: number; k: number }>();
  const bandCount = new Map<number, { n: number; k: number }>();
  const bump = (m: Map<string | number, { n: number; k: number }>, key: string | number, has: boolean) => {
    const e = m.get(key as never) ?? { n: 0, k: 0 };
    e.n += 1;
    if (has) e.k += 1;
    m.set(key as never, e);
  };
  for (const p of ps) {
    const has = !isPreToken(p);
    bump(cell as never, `${p.category ?? 'Uncategorized'}|${bandOf(p.tvl_usd)}`, has);
    bump(catCount as never, p.category ?? 'Uncategorized', has);
    bump(bandCount as never, bandOf(p.tvl_usd), has);
  }
  const smoothed = (e: { n: number; k: number } | undefined, prior: number, w: number): number =>
    e === undefined ? prior : (e.k + w * prior) / (e.n + w);
  const oddsOf = (p: SnapshotProtocol): number => {
    const c = p.category ?? 'Uncategorized';
    const catRate = smoothed(catCount.get(c), tokenShare, 4);
    const bandRate = smoothed(bandCount.get(bandOf(p.tvl_usd)), tokenShare, 4);
    const prior = (catRate + bandRate) / 2;
    return smoothed(cell.get(`${c}|${bandOf(p.tvl_usd)}`), prior, 8);
  };
  return { globalMultiple: round4(globalMultiple), globalShare: round4(tokenShare), multipleOf, categoryStats, oddsOf };
}

/**
 * Assumed cost, in USD, of one simple on-chain action (a deposit, a swap, a stake) on each chain,
 * at ordinary congestion. These are planning assumptions, stated on the page; they are not in the
 * snapshot. A chain the table does not name is planned at DEFAULT_ACTION_COST.
 */
export const CHAIN_ACTION_COST: Record<string, number> = {
  Ethereum: 6, Bitcoin: 2.5, Tron: 1, 'BNB Chain': 0.2, Binance: 0.2, Solana: 0.05, Base: 0.1,
  Arbitrum: 0.15, Optimism: 0.15, Polygon: 0.05, Avalanche: 0.3, 'zkSync Era': 0.15, Linea: 0.15,
  Scroll: 0.2, Mantle: 0.1, Sui: 0.05, xDai: 0.02, Gnosis: 0.02, Celo: 0.05, Sonic: 0.05,
  Unichain: 0.1, Metis: 0.1, Blast: 0.1, Near: 0.05, Aptos: 0.05, Cosmos: 0.1,
};
export const DEFAULT_ACTION_COST = 1;

/** The cheapest chain a protocol runs on, by the cost table; ties keep the record's own order. */
export function farmChain(p: SnapshotProtocol): { chain: string; cost: number } | null {
  let best: { chain: string; cost: number } | null = null;
  for (const chain of p.chains) {
    const cost = CHAIN_ACTION_COST[chain] ?? DEFAULT_ACTION_COST;
    if (best === null || cost < best.cost) best = { chain, cost };
  }
  return best;
}

/** The three capital tiers every plan is costed at; the written plan follows the middle one. */
export const TIERS = [500, 2500, 10000];

/** How long to stay active, from the protocol's age: younger protocols get a longer window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  if (age < 730) return 45;
  return 30;
}

/** The playbook a category farms by: the activity pattern, its fee model and its main risk. */
export interface Playbook {
  key: string;
  open: string; // the core position, with {name} and {chain} filled in
  weekly: string; // the recurring qualifying activity
  feeNote: (capital: number, weeks: number) => number; // non-gas cost of the plan at a tier
  feeText: string;
  risk: string;
}

const PLAYBOOKS: { match: (c: string) => boolean; book: Playbook }[] = [
  {
    match: (c) => c === 'Dexs',
    book: {
      key: 'dex',
      open: 'Provide liquidity to {name}\'s deepest stable or blue-chip pool on {chain}, split evenly across both sides, and make two swaps through the same pool so the wallet shows both sides of the venue.',
      weekly: 'Swap a small amount through {name} and rebalance the LP position if it drifts out of range.',
      feeNote: (capital, weeks) => capital * 1.5 * 0.0015 + weeks * capital * 0.1 * 0.0015,
      feeText: 'swap fees on about 1.5x the capital turned over once, at a 0.15% average pool fee',
      risk: 'impermanent loss if the pool pair moves apart, and volume farmed through a falling pair costs more than the points are worth',
    },
  },
  {
    match: (c) => c.includes('Lending') || c === 'CDP' || c === 'CDP Manager' || c === 'Collateral Markets',
    book: {
      key: 'lending',
      open: 'Supply USDC to {name} on {chain}, then borrow about 40% of it back against the position and re-supply the borrowed amount once, keeping the health factor above 2.0.',
      weekly: 'Touch the position on {name}: repay a slice and re-borrow, or add a small top-up deposit, so the wallet is active in more than one week.',
      feeNote: (capital, weeks) => capital * 0.4 * 0.05 * (weeks / 52),
      feeText: 'borrow interest near 5% APR on the 40% looped slice, for the weeks held',
      risk: 'liquidation if the collateral asset drops and the health factor is left unwatched; keep the loop at 40% or unwind it',
    },
  },
  {
    match: (c) => c === 'Derivatives' || c === 'Options' || c === 'Options Vault' || c === 'Synthetics' || c === 'Interest Rate Derivatives',
    book: {
      key: 'derivatives',
      open: 'Deposit USDC as margin on {name} ({chain}) and open one small hedged position: a long and a short of near-equal size on two liquid markets, so the wallet trades without carrying market direction.',
      weekly: 'Roll or resize one leg of the hedge on {name} so the account trades in most weeks of the window.',
      feeNote: (capital, weeks) => weeks * capital * 0.2 * 0.0006,
      feeText: 'taker fees near 0.06% on a weekly trade of about 20% of the capital',
      risk: 'an unhedged leg left open through a fast move; the hedge only works while both legs are on',
    },
  },
  {
    match: (c) => c === 'RWA',
    book: {
      key: 'rwa',
      open: 'Complete {name}\'s own onboarding on {chain} first (identity checks are normal for real-world-asset issuers, and some products are region-restricted), then mint or buy the smallest lot of its yield asset the platform allows.',
      weekly: 'Hold the asset and check {name}\'s attestations page; RWA programmes reward duration and completed onboarding more than transaction count.',
      feeNote: (capital) => capital * 0.0025,
      feeText: 'a mint or subscription fee near 0.25% of the amount, where the issuer charges one',
      risk: 'redemption windows and KYC eligibility: the asset may not be sellable on demand, and some jurisdictions are excluded outright',
    },
  },
  {
    match: (c) => c === 'Bridge' || c === 'Canonical Bridge' || c === 'Cross Chain Bridge',
    book: {
      key: 'bridge',
      open: 'Bridge USDC through {name} to a chain where it can be put to work, then use the bridged funds in one app on the far side so the crossing is not the whole story.',
      weekly: 'Bridge a smaller amount in the other direction or to a second destination chain through {name}, keeping each crossing modest.',
      feeNote: (capital, weeks) => capital * 0.001 * Math.min(weeks, 6),
      feeText: 'bridge fees near 0.1% of each crossing, on up to six crossings',
      risk: 'bridge contracts are the most-attacked contracts in the industry; cross small amounts and never leave the whole stake sitting in the bridge',
    },
  },
  {
    match: (c) => c.includes('Staking') || c.includes('Restaking') || c === 'Anchor BTC' || c === 'Decentralized BTC',
    book: {
      key: 'staking',
      open: 'Stake the chain\'s base asset through {name} on {chain} and keep the liquid receipt token in the same wallet, unstaked further, so the position is easy to prove and unwind.',
      weekly: 'Claim and restake rewards on {name} when they pass a dollar, or add a small top-up stake.',
      feeNote: () => 0,
      feeText: 'no fee beyond gas in the plan\'s own model',
      risk: 'unstaking queues and slashing: the exit can take days and a validator fault can cost part of the stake',
    },
  },
  {
    match: (c) => c === 'Prediction Market',
    book: {
      key: 'prediction',
      open: 'Fund an account on {name} ({chain}) and take small positions on two or three of its most liquid markets, sized so no single market holds more than 10% of the capital.',
      weekly: 'Trade one position on {name}: close a settled market or open a new one on the week\'s most liquid question.',
      feeNote: (capital, weeks) => weeks * capital * 0.1 * 0.02,
      feeText: 'spread and price impact near 2% on a weekly trade of about 10% of the capital',
      risk: 'positions can settle at zero; this playbook spends a slice of the capital by design, so size it as a cost, not an investment',
    },
  },
  {
    match: (c) => c === 'Chain',
    book: {
      key: 'chain',
      open: 'Bridge a working balance to {name}\'s chain ({chain}) and use two of its native apps, a swap and a lending market, so the wallet reads as a resident, not a passer-by.',
      weekly: 'Make two or three ordinary transactions on the chain each week: a swap, a deposit, a vote where one is open.',
      feeNote: () => 0,
      feeText: 'no fee beyond gas in the plan\'s own model',
      risk: 'a young chain\'s bridge and apps are its weakest points; keep the resident balance small until the chain has a track record',
    },
  },
  {
    match: (c) => c === 'Payments' || c === 'Crypto Card Issuer',
    book: {
      key: 'payments',
      open: 'Open an account with {name}, complete its identity checks, and route one ordinary payment or card spend a week through it rather than farming artificial volume.',
      weekly: 'Make one genuine payment through {name}; programmes of this kind score account age and real usage, not transaction spam.',
      feeNote: (capital) => capital * 0.01,
      feeText: 'card or payment fees near 1% of the amount routed',
      risk: 'accounts opened only to farm are the first closed at distribution; keep the usage ordinary and documented',
    },
  },
  {
    match: () => true,
    book: {
      key: 'vault',
      open: 'Deposit USDC into {name}\'s main vault or strategy on {chain} and keep the vault shares in the depositing wallet for the whole window.',
      weekly: 'Check the position on {name} and compound or top up a small amount when rewards or a new vault in the same strategy appear.',
      feeNote: () => 0,
      feeText: 'no fee beyond gas in the plan\'s own model',
      risk: 'the vault\'s strategy risk sits under the deposit: read what the vault holds before the deposit, not after',
    },
  },
];

/** The playbook for a category (the vault book is the default for deposit-taking categories). */
export function playbookOf(category: string | null): Playbook {
  const c = category ?? '';
  return PLAYBOOKS.find((p) => p.match(c))!.book;
}

/**
 * The plan's cost at one capital tier: moving the stake onto the farm chain and back, gas on that
 * chain, the playbook's fee model, and the carry of the stake itself, priced at a 4% annual rate
 * for the days it sits in the position. The round trip is priced at $0 when the farm chain is
 * Ethereum itself, $2 to and from Solana (an exchange withdrawal each way), $8 anywhere else.
 */
export function planCost(p: SnapshotProtocol, capital: number, holdDays: number): { cost: number; chain: string; perAction: number; weeks: number } {
  const fc = farmChain(p);
  const perAction = fc?.cost ?? DEFAULT_ACTION_COST;
  const chain = fc?.chain ?? 'its main chain';
  const weeks = Math.max(1, Math.ceil(holdDays / 7));
  const book = playbookOf(p.category);
  const transfer = chain === 'Ethereum' ? 0 : chain === 'Solana' ? 2 : 8;
  const gas = perAction * (3 + weeks); // open, one weekly touch a week, close
  const carry = capital * 0.04 * (holdDays / 365);
  return { cost: Math.max(1, Math.round(transfer + gas + book.feeNote(capital, weeks) + carry)), chain, perAction, weeks };
}

const fill = (s: string, p: SnapshotProtocol, chain: string): string => s.split('{name}').join(p.name).split('{chain}').join(chain);

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan, written for the $2,500 tier. Full plans (the top FULL_PLAN_ROWS rows) run
 * six steps; light plans three. Every figure in a step comes from the protocol's own record: its
 * category's playbook, its cheapest chain, its age's hold window and the cost model above.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, tier: 'full' | 'light'): FarmStep[] {
  const hold = holdDaysFor(age);
  const { cost, chain, perAction, weeks } = planCost(p, TIERS[1]!, hold);
  const book = playbookOf(p.category);
  const gasText = perAction < 1 ? `about $${perAction.toFixed(2)} a transaction on ${chain}` : `about $${perAction} a transaction on ${chain}`;
  const openStep: FarmStep = {
    text: fill(book.open, p, chain),
    cost: `$2,500 of capital, ${gasText}`,
    time: '20 minutes to set up',
  };
  const weeklyStep: FarmStep = {
    text: fill(book.weekly, p, chain),
    cost: `${gasText}, plus ${book.feeText}`,
    time: `10 minutes a week for ${weeks} weeks`,
  };
  const riskStep: FarmStep = {
    text: `Main risk: ${book.risk}. Unwind by reversing the opening steps, and never pay a third party to claim anything for you.`,
    cost: `the whole plan at the $2,500 tier comes to about $${cost} all-in (transfer, gas, fees and the stake's carry at 4% a year); the $500 tier to about $${planCost(p, TIERS[0]!, hold).cost} and the $10,000 tier to about $${planCost(p, TIERS[2]!, hold).cost}`,
    time: `${hold} days in the position`,
  };
  if (tier === 'light') return [openStep, weeklyStep, riskStep];
  return [
    {
      text: `Use a fresh wallet funded only with the farming stake, keep its seed phrase offline, and fund it on ${chain}, the cheapest chain ${p.name} runs on by this model's cost table.`,
      cost: `${gasText} for the funding transaction`,
      time: '10 minutes',
    },
    openStep,
    weeklyStep,
    {
      text: `Stay active for at least ${hold} days. Programmes score duration as well as transactions, and a position opened and closed inside one week is the pattern sybil filters remove first.`,
      cost: 'the $2,500 stays in the position for the window',
      time: `${hold} days`,
    },
    {
      text: `Check ${p.name}'s own site and announcements monthly for a points page, a testnet or a governance vote; claim only from links the protocol itself publishes, and never pay to claim.`,
      cost: 'nothing to check',
      time: '10 minutes a month',
    },
    riskStep,
  ];
}

/** One protocol's full score under the model. */
export interface Score {
  multiple: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  age: number | null;
  odds: number;
  implied: number;
  ev: number;
  cost: number;
  chain: string | null;
}

/** Score one protocol from its record and the peer statistics. */
export function scoreOf(p: SnapshotProtocol, asOf: string, stats: PeerStats, model: ModelConstants): Score {
  const age = ageDays(asOf, p.listed_at);
  const multiple = stats.multipleOf.get(p.category ?? 'Uncategorized') ?? stats.globalMultiple;
  const growthPct = clamp(finite(p.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(p.chains.length - 1, 0), model.breadth_max_extra);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult * breadthMult));
  const base = stats.oddsOf(p);
  const ageFactor = age === null ? 0.9 : age <= 365 ? 1 : clamp(1 - (0.45 * (age - 365)) / 1095, 0.55, 1);
  const growthFactor = p.change_7d === null ? 1 : 1 + clamp(p.change_7d, -50, 50) / 250;
  const odds = round4(clamp(base * ageFactor * growthFactor, model.odds_min, model.odds_max));
  const ev = Math.round(odds * implied * model.alloc_pct);
  const { cost, chain } = planCost(p, TIERS[1]!, holdDaysFor(age));
  return { multiple, growthPct, growthMult, maturityMult, breadthMult, age, odds, implied, ev, cost, chain: farmChain(p)?.chain ?? null };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/**
 * The board: every protocol that records no token, ranked by implied value (the gate checks the
 * order). The watchlist's 40 are all here (the gate checks), inside a board of 342. Ranks are
 * 1..n in implied-value order. Expected value rides on every row, and the dashboard leads with
 * the best of it: its farm-target picks are the unflagged rows with the highest expected value.
 */
export function buildBoard(snapshot: Snapshot, stats: PeerStats, model: ModelConstants): BoardRow[] {
  const scored = snapshot.protocols
    .filter(isPreToken)
    .map((p) => ({ p, s: scoreOf(p, snapshot.as_of, stats, model) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
      breadth_multiplier: round4(s.breadthMult),
      launch_odds: s.odds,
      expected_value_usd: s.ev,
      plan_cost_usd: s.cost,
    },
    farm_steps: farmSteps(p, s.age, i < FULL_PLAN_ROWS ? 'full' : 'light').map(stepText),
  }));
}

/** The priced live-token protocols, by market cap, for the dashboard's set-aside view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, baseModel: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const stats = peerStats(snapshot, baseModel);
  const model: ModelConstants = { ...baseModel, global_multiple: stats.globalMultiple, global_token_share: stats.globalShare };
  const board = buildBoard(snapshot, stats, model);
  const watch = new Set(snapshot.watchlist);
  const index = bySlug(snapshot.protocols);
  const rows: RadarRow[] = board.map((r) => {
    const p = index.get(r.slug)!;
    return {
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      category_multiple: r.model.base_multiple,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      breadth_multiplier: r.model.breadth_multiplier,
      implied_value_usd: r.implied_value_usd,
      launch_odds: r.model.launch_odds,
      expected_value_usd: r.model.expected_value_usd,
      plan_cost_usd: r.model.plan_cost_usd,
      plan_chain: farmChain(p)?.chain ?? null,
      tier: r.rank <= FULL_PLAN_ROWS ? 'full' : 'light',
      flag: flagOf(p),
      watchlist: watch.has(r.slug),
      farm_steps: r.farm_steps,
    };
  });
  const tokenRecorded = snapshot.protocols.filter((p) => !isPreToken(p));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    counts: {
      total: snapshot.protocols.length,
      scored: board.length,
      watchlist: snapshot.watchlist.length,
      at_floor: board.filter((r) => r.tvl_usd >= snapshot.floor_usd).length,
      below_floor: board.filter((r) => r.tvl_usd < snapshot.floor_usd).length,
      token_recorded: tokenRecorded.length,
      token_priced: tokenRecorded.filter((p) => p.mcap_usd !== null).length,
      token_unpriced: tokenRecorded.filter((p) => p.mcap_usd === null).length,
      flagged: rows.filter((r) => r.flag !== null).length,
    },
    categories: stats.categoryStats,
    chain_costs: CHAIN_ACTION_COST,
    rows,
    live: liveRows(snapshot),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/eliadwi123/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/eliadwi123/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — a token launch radar over the sealed DefiLlama snapshot

An entry for make.fun's **token-radar-01** bounty ("Build the best token launch radar").
A Node 22 program (standard library only, no network) that reads the sealed snapshot of
758 DefiLlama protocols, scores **every protocol that records no token — all 342 of them**,
and writes a ranked board plus a static dashboard that answers one question:
*which pre-token protocol is worth farming next, and what do I do about it?*

## Run it

```
node main.ts --input <path-to-snapshot.json>          # writes /output
MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json   # writes ./out
```

Output: `board.json` (the ranked board), `data.js` (the dashboard's dataset),
`dashboard/` (the page), `screenshots/` (board, detail, filtered view) and
`dossier.json` (built with the vendored `vendor/makefun-board.ts`, copied byte-for-byte).

## Coverage

The house watchlist is a floor, not a ceiling: its 40 protocols (≥ $50M TVL, minus its
exclusions) are all on the board — inside a board of **342**: 132 protocols at or above the
floor and 210 more between $5M and $50M. The other 416 protocols record a token already;
they are never ranked, but they are the peer set every statistic below is estimated from,
and the dashboard's Coverage view accounts for each group (144 priced peers, 272 recorded
but unpriced). 147 scored rows carry a flag — exchange, wrapped/staked product, bridge
product, versioned pool — because a launch of their own, if one ever came, would not be a
community farm of the usual kind. Flags never change a score; the board can hide them.

A scored protocol **records no token**. That is what the snapshot says; it is not proof
that no token exists, and nothing here claims otherwise.

## The model (radar-2)

All constants are derived from the snapshot itself and printed on the dashboard's
Methodology view, which also carries the full per-category peer table.

- **Category multiple** — median mcap/TVL of the category's token-bearing peers that carry
  a market cap, shrunk toward the global median (0.1691) when fewer than 8 peers are
  priced, clamped to [0.03, 2.5]. A category with no priced peers uses the global median.
- **Implied FDV** = TVL × multiple × growth multiplier (1 + clamp(7d change, −60, 120)/100
  × 0.4) × maturity multiplier (0.75 + 0.35 × min(age, 1095d)/1095) × breadth multiplier
  (1 + 0.04 × min(chains − 1, 5)).
- **Launch odds** — the token share inside the protocol's category × TVL-band cell,
  smoothed toward its category and band shares (global share 54.9%), then adjusted by age
  (1.0 under a year, easing to 0.55 at four years; 0.9 if the listing date is unknown) and
  by 7-day growth (1 + clamp(change, −50, 50)/250), clamped to [2%, 97%].
- **Expected value** = odds × implied FDV × **5% assumed community allocation** — an
  assumption, stated wherever the number appears: the expected size of a launch's
  community pool, before division among farmers.

## Farm plans

Every row carries a plan from its category's playbook (DEXs: LP + swap volume; Lending:
supply/borrow loops; vault categories: deposits; RWA: onboarding/KYC first; bridges:
small crossings; and so on), run on the cheapest chain the protocol itself runs on, held
for a window set by its age. Costs are all-in at three capital tiers ($500 / $2,500 /
$10,000): the stake's round trip, gas at a stated per-chain action price, the playbook's
fee model, and the stake's carry at 4% a year. The top 200 rows of the board carry
full six-step plans; the remaining 142 carry light three-step plans.

## Layout

- `main.ts` — the IO contract: snapshot in, board + data + dashboard + dossier out.
- `lib/model.ts` — the model: peer statistics, scoring, farm plans, the gate check.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied unchanged.
- `dashboard/` — the static page (board, methodology, coverage; detail view recomputes
  each row's maths in the open). No framework, no network; it reads `../data.js`.
- `screenshots/` — the board, a detail view, and a filtered view, rendered from the page.

MIT licensed (see `LICENSE`).

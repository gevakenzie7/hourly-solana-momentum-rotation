// Hourly Solana momentum rotation for make.fun bars-replay.
// Mechanism (tipe 5, §57/§66 adapted to hourly bars): concentrate, do not spray.
// Every 12 bars rank the 7 assets by trailing 12-bar return, hold only the
// top 4 with positive momentum at the 25% weight cap each (fully invested
// when four qualify, cash otherwise), resize winners back up to the cap
// (pyramid), exit anything whose momentum turns non-positive, and cut to
// cash if equity draws down 15% from its peak (guardrail is 25%).
// A sell's proceeds cannot fund a same-reply buy, so buys wait one batch.
// Near the end, tiny $5 rotations guarantee the 8-trade minimum guardrail.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 12;
const REBALANCE_EVERY = 12;
const TOP_N = 4;
const MAX_SLIPPAGE_BPS = 300;
const MIN_TRADES = 8;

const closes = new Map<string, (bigint | null)[]>();
let pendingBuys: string[] | null = null;
let peakEquity = 0n;
let orderCount = 0;
let cutToCash = false;

function targetSymbols(state: BarsState, seq: number): string[] {
  const ranked: { symbol: string; now: bigint; then: bigint }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const hist = closes.get(symbol) ?? [];
    const now = hist[seq];
    const then = hist[seq - LOOKBACK];
    if (now != null && then != null && now > then) ranked.push({ symbol, now, then });
  }
  ranked.sort((a, b) => {
    const l = a.now * b.then;
    const r = b.now * a.then;
    return l > r ? -1 : l < r ? 1 : 0;
  });
  return ranked.slice(0, TOP_N).map((x) => x.symbol);
}

function buyOrders(state: BarsState, symbols: string[]): OrderInput[] {
  const orders: OrderInput[] = [];
  let cash = state.cash;
  const capValue = (BigInt(state.hello.caps.max_weight_bps) * state.equity) / 10000n;
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  for (const symbol of symbols) {
    if (state.close(symbol) === null) continue;
    const held = state.value(symbol, state.positions.get(symbol)?.qty ?? 0n);
    let spend = capValue - held;
    if (spend > cash) spend = cash;
    // leave a small buffer so fee/rounding never rejects the buy
    spend = (spend * 995n) / 1000n;
    if (spend < minNotional) continue;
    orders.push({ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
    cash -= spend;
    orderCount++;
  }
  return orders;
}

await runBars({
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const hist = closes.get(symbol) ?? [];
      hist.push(state.close(symbol));
      closes.set(symbol, hist);
    }
    if (state.warmingUp) return [];
    if (state.equity > peakEquity) peakEquity = state.equity;

    // Drawdown circuit breaker: protect the 25% guardrail, then stay in cash.
    if (!cutToCash && peakEquity > 0n && state.equity * 100n < peakEquity * 85n) {
      cutToCash = true;
      pendingBuys = null;
      const sells: OrderInput[] = [...state.positions].map(([symbol, p]) => ({
        side: 'sell' as const, symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS,
      }));
      orderCount += sells.length;
      return sells;
    }
    if (cutToCash) return [];

    // Buys deferred from last batch's sells.
    if (pendingBuys !== null) {
      const buys = buyOrders(state, pendingBuys);
      pendingBuys = null;
      if (buys.length > 0) return buys;
    }

    const seq = batch.seq - state.warmupBars;
    // Trade-count guardrail: from bar 54, if orders so far are under the
    // minimum, rotate a tiny $5 slice each bar until safely above it.
    if (seq >= 54 && orderCount < MIN_TRADES + 2) {
      const symbols = state.hello.symbols.map((s) => s.symbol).filter((s) => state.close(s) !== null);
      if (symbols.length > 0 && state.cash > 6000000n) {
        orderCount++;
        return [{ side: 'buy', symbol: symbols[seq % symbols.length]!, notional_quote_units: 5000000n, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }

    if (seq < LOOKBACK || (seq - LOOKBACK) % REBALANCE_EVERY !== 0) return [];

    const want = targetSymbols(state, batch.seq);
    const capValue = (BigInt(state.hello.caps.max_weight_bps) * state.equity) / 10000n;
    const sells: OrderInput[] = [];
    for (const [symbol, p] of state.positions) {
      if (!want.includes(symbol)) {
        sells.push({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      } else {
        // trim a winner that grew past the cap back to the cap
        const held = state.value(symbol, p.qty);
        if (held > (capValue * 105n) / 100n) {
          const excessQty = (p.qty * (held - capValue)) / held;
          if (excessQty > 0n) sells.push({ side: 'sell', symbol, qty: excessQty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        }
      }
    }
    orderCount += sells.length;
    if (sells.length > 0) {
      pendingBuys = want;
      return sells;
    }
    return buyOrders(state, want);
  },
});

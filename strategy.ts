import type { Bot, BotState, Batch, OrderInput } from './vendor/makefun-bot.ts';

export const defaultParams = {
  minReserve: 5, minBuyers: 4, minNet: 1, flowRatio: 1.45,
  target: 1.6, trail: 0.30, stop: 0.22, maxHold: 15000,
  short: 100, medium: 450, exposure: 0.44, tranche: 0.35,
  dip: true, minAge: 20, cooldown: 3000, organicTrades: 30,
  highLookback: 1500, reversal: 20, stale: 2500, accel: 0.15,
  addGain: 1.02, addDelay: 10, flush: 0.65, reserveCeiling: 85,
  buyHigh: 0.85, creatorExit: 5, minLowGain: 0, minBuySlots: 3,
};
type Params = typeof defaultParams;
type Tick = { slot: number; buy: boolean; sol: number; user: string; price: number; creator: boolean };
type Coin = {
  born: number; creator: string; tape: Tick[]; last: number; high: number; reserveHigh: number; positionReserveHigh: number;
  entry: number; exit: number; lastOrder: number; best: number; sleeve: string;
  bought: number; entries: number; exits: number; creatorBuys: number; creatorSells: number;
};
const SOL = 1e9;
export function createStrategy(overrides: Partial<Params> = {}): Bot {
  const p = { ...defaultParams, ...overrides };
  const coins = new Map<string, Coin>();
  const completed = new Set<string>();
  let peak = 10, firstSlot = -1, firstTime = 0, time = 0;
  function make(slot: number): Coin {
    return { born: slot, creator: '', tape: [], last: slot, high: 0, reserveHigh: 0, positionReserveHigh: 0,
      entry: 0, exit: -10000, lastOrder: -10000, best: 0, sleeve: '', bought: 0,
      entries: 0, exits: 0, creatorBuys: 0, creatorSells: 0 };
  }
  function flow(c: Coin, slot: number) {
    let buy = 0, sell = 0, mediumBuy = 0, mediumSell = 0, largeSell = 0, dump = 0, high = 0, low = Infinity;
    const buyers = new Set<string>(), sellers = new Set<string>(), buySlots = new Set<number>();
    for (const t of c.tape) {
      if (slot - t.slot <= p.highLookback) { high = Math.max(high, t.price); low = Math.min(low, t.price); }
      if (slot - t.slot <= p.medium) { if (t.buy) mediumBuy += t.sol; else mediumSell += t.sol; }
      if (slot - t.slot <= p.short) {
        if (t.buy) { buy += t.sol; buyers.add(t.user); buySlots.add(t.slot); }
        else { sell += t.sol; sellers.add(t.user); largeSell = Math.max(largeSell, t.sol); if (t.creator) dump += t.sol; }
      }
    }
    return { buy, sell, net: buy - sell, mediumNet: mediumBuy - mediumSell,
      buyers: buyers.size, buySlots: buySlots.size, sellers: sellers.size, largeSell, dump, high, low };
  }
  function liquidation(s: BotState, mint: string): number {
    const h = s.positions.get(mint), c = s.curves.get(mint);
    if (!h || !c) return 0;
    const gross = c.virtual_quote_reserves * h.token_amount / (c.virtual_token_reserves + h.token_amount);
    const capped = gross < c.real_quote_reserves ? gross : c.real_quote_reserves;
    const fee = s.hello.fees.protocol_bps_fallback + s.hello.fees.creator_bps_fallback;
    return Math.max(0, Number(capped) / SOL * (1 - fee / 10000) - Number(s.txFeeLamports()) / SOL);
  }
  return {
    onHello(s) { peak = Number(s.cash) / SOL; },
    onBatch(s: BotState, b: Batch) {
      if (firstSlot < 0) firstSlot = b.slot;
      const touched = new Set<string>();
      for (const e of b.events) {
        if (e.block_time) { time = Math.max(time, e.block_time); if (!firstTime) firstTime = time; }
        let c = coins.get(e.mint);
        if (!c) { c = make(e.slot); coins.set(e.mint, c); }
        touched.add(e.mint);
        if (e.event === 'CreateEvent') { c.born = e.slot; c.creator = e.creator; }
        if (e.event === 'TradeEvent') {
          if (!c.creator) c.creator = e.creator;
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          const sol = Number(e.sol_amount) / SOL;
          const creator = e.user === c.creator;
          c.last = e.slot; c.high = Math.max(c.high, price);
          c.reserveHigh = Math.max(c.reserveHigh, Number(e.real_quote_reserves) / SOL);
          if (creator) { if (e.is_buy) c.creatorBuys += sol; else c.creatorSells += sol; }
          c.tape.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price, creator });
          // Bound history by both time and count. No full-universe scan per batch.
          while (c.tape.length && (e.slot - c.tape[0].slot > 2400 || c.tape.length > 900)) c.tape.shift();
        }
      }
      for (const f of b.fills) {
        const c = coins.get(f.mint); if (!c) continue;
        if (f.status === 'filled' && f.side === 'buy') {
          c.bought += Number(f.quote_lamports) / SOL; c.entries++;
          if (!c.entry) c.entry = f.slot;
        }
        if (f.status === 'filled' && f.side === 'sell' && !s.positions.has(f.mint)) {
          if (c.bought >= 0.01) completed.add(f.mint);
          c.exit = b.slot; c.entry = 0; c.best = 0; c.bought = 0; c.exits++;
        }
        if (f.status !== 'filled') c.lastOrder = b.slot + 15;
      }
      const busy = new Set<string>();
      let exposure = 0, equity = Number(s.cash) / SOL;
      for (const [m, h] of s.positions) { exposure += Number(h.cost_lamports) / SOL; equity += liquidation(s, m); }
      for (const x of s.pending.values()) { busy.add(x.order.mint); if (x.order.side === 'buy') exposure += Number(x.order.quote_lamports) / SOL; }
      peak = Math.max(peak, equity);
      const dd = 1 - equity / peak;
      const orders: OrderInput[] = [];
      // Liquidation exits always precede allocation and use unrestricted sell slippage.
      for (const [mint, h] of s.positions) {
        const c = coins.get(mint), curve = s.curves.get(mint);
        if (!c || !curve || busy.has(mint)) continue;
        c.positionReserveHigh = Math.max(c.positionReserveHigh, Number(curve.real_quote_reserves) / SOL);
        const value = liquidation(s, mint), cost = Number(h.cost_lamports) / SOL;
        const ratio = cost > 0 ? value / cost : 1;
        c.best = Math.max(c.best, ratio);
        const f = flow(c, b.slot), hold = b.slot - c.entry;
        const dip = c.sleeve === 'dip', probe = c.sleeve === 'probe';
        const exit = ratio < 1 - (dip ? 0.15 : p.stop)
          || (c.best > 1.1 && ratio < c.best * (1 - p.trail))
          || (dip && ratio > 1.24) || (probe && hold > 65)
          || f.dump > p.creatorExit || (f.net < -p.reversal && f.sell > f.buy * 1.5)
          || Number(curve.real_quote_reserves) / SOL < c.positionReserveHigh * 0.45
          || b.slot - c.last > p.stale || hold > (dip ? 850 : p.maxHold);
        if (exit && !curve.complete) { orders.push({ side: 'sell', mint, token_amount: h.token_amount, max_slippage_bps: 10000 }); busy.add(mint); c.lastOrder = b.slot; }
      }
      const elapsed = firstTime && time ? time - firstTime : (b.slot - firstSlot) * 0.4;
      const lag = completed.size < Math.min(24, Math.max(4, elapsed / 21600 * 30));
      const candidates: { mint: string; score: number; sleeve: string }[] = [];
      for (const mint of touched) {
        const c = coins.get(mint)!, curve = s.curves.get(mint)!;
        if (curve.complete || busy.has(mint) || b.slot - c.born < p.minAge || b.slot - c.lastOrder < 20 || b.slot - c.exit < p.cooldown) continue;
        const reserve = Number(curve.real_quote_reserves) / SOL;
        if (reserve < 3 || reserve > p.reserveCeiling) continue;
        const f = flow(c, b.slot), price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        if (f.dump > 0.3 || f.largeSell > reserve * 0.2) continue;
        const momentum = (p.flush === 0 || reserve < c.reserveHigh * p.flush) && f.buySlots >= p.minBuySlots && curve.trades >= p.organicTrades && reserve >= p.minReserve && f.net > f.mediumNet * p.accel && f.buyers >= p.minBuyers && f.net > p.minNet && f.mediumNet > 0 && price > f.low * (1 + p.minLowGain)
          && f.buy > f.sell * p.flowRatio && price >= f.high * p.buyHigh;
        const dip = p.dip && reserve >= 8 && price < f.high * 0.78 && price > f.high * 0.55 && f.buyers >= 4 && f.net > 0.4 && f.buy > f.sell * 1.25;
        const probe = lag && !completed.has(mint) && !s.positions.has(mint) && reserve > 8 && f.buyers >= 3 && f.net > 0.2;
        if (momentum || dip || probe) candidates.push({ mint, score: (momentum ? 20 : dip ? 10 : 0) + Math.min(f.net, 12) + Math.min(f.buyers, 20) * 0.3 + reserve / 30,
          sleeve: momentum ? 'momentum' : dip ? 'dip' : 'probe' });
      }
      candidates.sort((a, b) => b.score - a.score || a.mint.localeCompare(b.mint));
      let cash = Number(s.freeCashLamports()) / SOL, count = s.committedPositionCount();
      for (const { mint, score, sleeve } of candidates) {
        if (orders.length >= s.hello.caps.max_orders_per_batch) break;
        const held = s.positions.get(mint), c = coins.get(mint)!, curve = s.curves.get(mint)!;
        if (!held && count >= s.hello.caps.max_open_positions) continue;
        if (dd > 0.4 && sleeve !== 'probe') continue;
        const reserve = Number(curve.real_quote_reserves) / SOL;
        const cost = held ? Number(held.cost_lamports) / SOL : 0;
        if (held && (sleeve !== 'momentum' || liquidation(s, mint) < cost * p.addGain || b.slot - c.lastOrder < p.addDelay)) continue;
        const scale = dd > 0.3 ? 0.5 : 1;
        const target = (sleeve === 'probe' ? 0.02 : sleeve === 'dip' ? 0.65 : p.target) * scale;
        const tranche = sleeve === 'probe' ? 0.02 : reserve >= 20 ? p.tranche : reserve >= 5 ? 0.18 : 0.06;
        const amount = Math.min(Number(s.maxBuyLamports(mint)) / SOL * 0.97, tranche * scale, target - cost,
          cash - Number(s.txFeeLamports()) / SOL, Math.min(equity * 0.65, peak * p.exposure) - exposure);
        if (amount < 0.01) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * SOL)), max_slippage_bps: sleeve === 'dip' ? 800 : 1200 });
        if (!held) c.positionReserveHigh = reserve;
        c.sleeve = held ? c.sleeve : sleeve; c.lastOrder = b.slot;
        exposure += amount; cash -= amount + Number(s.txFeeLamports()) / SOL; if (!held) count++;
      }
      if (b.seq % 2000 === 0) {
        for (const [mint, c] of coins) if (b.slot - c.last > 6000 && !s.positions.has(mint) && !busy.has(mint)) { coins.delete(mint); s.curves.delete(mint); }
      }
      return orders;
    },
  };
}

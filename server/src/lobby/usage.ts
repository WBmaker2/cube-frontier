/** Request counter that protects the free plan (design §6.4). Requests = HTTP requests + incoming WebSocket messages ÷ 20. */
export type UsageCfg = { plan: 'free' | 'paid'; dailyFree: number; monthlyPaid: number; warnPct: number; blockPct: number };
export const DEFAULT_USAGE_CFG: UsageCfg = { plan: 'free', dailyFree: 100_000, monthlyPaid: 1_000_000, warnPct: 80, blockPct: 90 };
export interface UsageStore { load(): string | null; save(v: string): void }
type State = { day: string; today: number; month: string; monthTotal: number };

const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10);
const monthKey = (now: number) => new Date(now).toISOString().slice(0, 7);

export class Usage {
  private s: State;
  constructor(private store: UsageStore) {
    let s: State | null = null;
    try { s = JSON.parse(store.load() ?? 'null'); } catch { s = null; }
    this.s = s ?? { day: '', today: 0, month: '', monthTotal: 0 };
  }
  private roll(now: number) {
    const d = dayKey(now), m = monthKey(now);
    if (this.s.day !== d) { this.s.day = d; this.s.today = 0; }
    if (this.s.month !== m) { this.s.month = m; this.s.monthTotal = 0; }
  }
  record(requests: number, now: number) {
    if (!(requests > 0)) return;
    this.roll(now);
    this.s.today += requests; this.s.monthTotal += requests;
    this.store.save(JSON.stringify(this.s));
  }
  recordWsMessages(messages: number, now: number) { this.record(messages / 20, now); }
  /** A world's periodic report: its WebSocket messages (÷ 20), the lobby calls it made, and the report call itself. */
  recordWorldReport(messages: number, calls: number, now: number) { this.record(messages / 20 + Math.max(0, calls) + 1, now); }
  today(now: number) { this.roll(now); return Math.round(this.s.today); }
  month(now: number) { this.roll(now); return Math.round(this.s.monthTotal); }
  status(cfg: UsageCfg, now: number): 'ok' | 'warn' | 'block' {
    const used = cfg.plan === 'free' ? this.today(now) : this.month(now);
    const cap = cfg.plan === 'free' ? cfg.dailyFree : cfg.monthlyPaid;
    if (used >= (cap * cfg.blockPct) / 100) return 'block';
    if (used >= (cap * cfg.warnPct) / 100) return 'warn';
    return 'ok';
  }
}

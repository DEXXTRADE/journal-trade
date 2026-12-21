import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardSummary,
  computeGoalProgress,
  computeTodayPerformance,
  currencyToIdr,
  DEFAULT_JOURNAL_TRADES,
  formatIdr,
  formatMoney,
  formatShortDateLabel,
  getLocalDateKey,
  idrToCurrency,
} from './tradingEngine';
import type { CashflowEntry, TradeEntry } from '../types/journal';

test('formatIdr and formatShortDateLabel format Indonesian currency and dates accurately', () => {
  assert.equal(formatIdr(200000), 'Rp200.000');
  assert.equal(formatIdr(18000, true), '+Rp18.000');
  assert.equal(formatIdr(-12000), '-Rp12.000');
  assert.equal(formatShortDateLabel('2026-11-20'), '20 Nov 2026');
});

test('computeDashboardSummary aggregates KPIs and ranks best vs worst trading method', () => {
  const summary = computeDashboardSummary(200000, DEFAULT_JOURNAL_TRADES, []);

  assert.equal(summary.totalTrades, 10);
  assert.equal(summary.winCount, 5);
  assert.equal(summary.lossCount, 4);
  assert.equal(summary.beCount, 1);
  assert.equal(summary.winRatePct, 50);

  // Net PnL: 18000 - 12000 + 15000 + 24000 - 9000 - 14000 + 0 + 19500 + 22000 - 8500 = +55000
  assert.equal(summary.pureTradingPnLIdr, 55000);
  assert.equal(summary.currentBalanceIdr, 255000);
  assert.equal(summary.pureTradingReturnPct, 27.5);

  // Best method should be Breakout Structure (+64000, 100% win rate)
  assert.equal(summary.bestMethod?.method, 'Breakout Structure');
  assert.equal(summary.bestMethod?.netPnLIdr, 64000);
  assert.equal(summary.bestMethod?.winRatePct, 100);

  // Worst method should be Counter-Trend Scalping (-34500, 0% win rate)
  assert.equal(summary.worstMethod?.method, 'Counter-Trend Scalping');
  assert.equal(summary.worstMethod?.netPnLIdr, -34500);
  assert.equal(summary.worstMethod?.winRatePct, 0);
});

test('computeDashboardSummary separates deposited cashflows from pure trading PnL', () => {
  const cashflows: CashflowEntry[] = [
    {
      id: 'cf-1',
      dateKey: '2026-11-15',
      dateLabel: '15 Nov 2026',
      type: 'deposit',
      amountIdr: 100000,
      note: 'Tambah modal akun',
      createdAt: '2026-11-15T10:00:00Z',
    },
  ];
  const summary = computeDashboardSummary(200000, DEFAULT_JOURNAL_TRADES, cashflows);

  assert.equal(summary.totalDepositedIdr, 300000);
  assert.equal(summary.pureTradingPnLIdr, 55000);
  assert.equal(summary.currentBalanceIdr, 355000);
});

test('computeDashboardSummary filters metrics, curve, and method rankings by date range', () => {
  const periodSummary = computeDashboardSummary(200000, DEFAULT_JOURNAL_TRADES, [], {
    startDate: '2026-11-16',
    endDate: '2026-11-20',
  });

  // Prior trades (Nov 10-14): +18k -12k +15k +24k -9k = +36k => starting period balance = 236,000
  assert.equal(periodSummary.isPeriodFiltered, true);
  assert.equal(periodSummary.initialCapitalIdr, 236000);
  assert.equal(periodSummary.totalTrades, 5);
  assert.equal(periodSummary.winCount, 2);
  assert.equal(periodSummary.lossCount, 2);
  assert.equal(periodSummary.beCount, 1);
  assert.equal(periodSummary.winRatePct, 40);

  // Period PnL (Nov 16-20): -14k +0 +19.5k +22k -8.5k = +19,000
  assert.equal(periodSummary.pureTradingPnLIdr, 19000);
  assert.equal(periodSummary.currentBalanceIdr, 255000);
  assert.equal(periodSummary.bestMethod?.method, 'Breakout Structure');
  assert.equal(periodSummary.bestMethod?.netPnLIdr, 22000);
  assert.equal(periodSummary.worstMethod?.method, 'Counter-Trend Scalping');
  assert.equal(periodSummary.worstMethod?.netPnLIdr, -22500);

  // Empty future range preserves balance and reports zero trades cleanly
  const emptyPeriod = computeDashboardSummary(200000, DEFAULT_JOURNAL_TRADES, [], {
    startDate: '2026-12-01',
    endDate: '2026-12-07',
  });
  assert.equal(emptyPeriod.totalTrades, 0);
  assert.equal(emptyPeriod.pureTradingPnLIdr, 0);
  assert.equal(emptyPeriod.currentBalanceIdr, 255000);
  assert.equal(emptyPeriod.equityCurve.length, 1);
});

test('computeDashboardSummary detects Circuit Breaker warning at 2 losses and triggers at 3+ losses in a day', () => {
  const today = getLocalDateKey();
  const makeLoss = (idx: number, dateKey: string): TradeEntry => ({
    id: `loss-${idx}`,
    dateKey,
    session: 'London',
    dateLabel: formatShortDateLabel(dateKey),
    pair: 'XAUUSD',
    position: 'Buy',
    method: 'Scalping',
    riskPercent: 2,
    outcome: 'Loss',
    pnlIdr: -10000,
    note: '',
    createdAt: `${dateKey}T10:0${idx}:00Z`,
  });

  // 2 losses today => warning state, not yet triggered
  const warningSummary = computeDashboardSummary(200000, [makeLoss(1, today), makeLoss(2, today)], []);
  assert.equal(warningSummary.circuitBreaker.todayLossCount, 2);
  assert.equal(warningSummary.circuitBreaker.isWarning, true);
  assert.equal(warningSummary.circuitBreaker.isTodayTriggered, false);
  assert.equal(warningSummary.circuitBreaker.hasAnyTriggeredDay, false);

  // 3 losses today => Circuit Breaker triggered
  const triggeredSummary = computeDashboardSummary(
    200000,
    [makeLoss(1, today), makeLoss(2, today), makeLoss(3, today)],
    []
  );
  assert.equal(triggeredSummary.circuitBreaker.todayLossCount, 3);
  assert.equal(triggeredSummary.circuitBreaker.todayLossIdr, 30000);
  assert.equal(triggeredSummary.circuitBreaker.isTodayTriggered, true);
  assert.equal(triggeredSummary.circuitBreaker.isWarning, false);
  assert.equal(triggeredSummary.circuitBreaker.hasAnyTriggeredDay, true);
  assert.equal(triggeredSummary.circuitBreaker.triggeredDays.length, 1);
  assert.equal(triggeredSummary.circuitBreaker.triggeredDays[0].lossCount, 3);
});

test('currency conversion and formatMoney support custom USD/IDR rate and 1 USD = 100 Cent', () => {
  const customRate = 16500;
  assert.equal(currencyToIdr(10, 'USD', customRate), 165000);
  assert.equal(currencyToIdr(100, 'CENT', customRate), 16500);
  assert.equal(currencyToIdr(150, 'CENT', customRate), 24750);

  assert.equal(idrToCurrency(16500, 'USD', customRate), 1);
  assert.equal(idrToCurrency(16500, 'CENT', customRate), 100);

  assert.equal(formatMoney(16500, 'IDR', customRate), 'Rp16.500');
  assert.equal(formatMoney(16500, 'USD', customRate, true), '+$1.00');
  assert.equal(formatMoney(-24750, 'USD', customRate), '-$1.50');
  assert.equal(formatMoney(16500, 'CENT', customRate, true), '+100 USC');
  assert.equal(formatMoney(-8250, 'CENT', customRate), '-50 USC');
});

test('computeGoalProgress calculates achieved percentage, remaining percentage, and surplus accurately', () => {
  const partial = computeGoalProgress(255000, 1000000);
  assert.equal(partial.progressPct, 25.5);
  assert.equal(partial.remainingPct, 74.5);
  assert.equal(partial.remainingIdr, 745000);
  assert.equal(partial.surplusIdr, 0);
  assert.equal(partial.isAchieved, false);

  const negative = computeGoalProgress(-50000, 500000);
  assert.equal(negative.progressPct, 0);
  assert.equal(negative.remainingPct, 100);
  assert.equal(negative.remainingIdr, 550000);
  assert.equal(negative.isAchieved, false);

  const achieved = computeGoalProgress(1250000, 1000000);
  assert.equal(achieved.progressPct, 100);
  assert.equal(achieved.remainingPct, 0);
  assert.equal(achieved.remainingIdr, 0);
  assert.equal(achieved.surplusIdr, 250000);
  assert.equal(achieved.isAchieved, true);
});

test('computeTodayPerformance aggregates today profit, loss, BE, and win rate accurately', () => {
  const today = '2026-12-21';
  const yesterday = '2026-12-20';
  const sampleTrades: TradeEntry[] = [
    {
      id: 't1',
      dateKey: today,
      session: 'London',
      dateLabel: '21 Des 2026',
      pair: 'XAUUSD',
      position: 'Buy',
      method: 'Breakout',
      riskPercent: 1,
      outcome: 'Win',
      pnlIdr: 50000,
      note: '',
      createdAt: '2026-12-21T08:00:00Z',
    },
    {
      id: 't2',
      dateKey: today,
      session: 'New York',
      dateLabel: '21 Des 2026',
      pair: 'EURUSD',
      position: 'Sell',
      method: 'Pullback',
      riskPercent: 1,
      outcome: 'Loss',
      pnlIdr: -20000,
      note: '',
      createdAt: '2026-12-21T10:00:00Z',
    },
    {
      id: 't3',
      dateKey: today,
      session: 'New York',
      dateLabel: '21 Des 2026',
      pair: 'GBPUSD',
      position: 'Buy',
      method: 'Pullback',
      riskPercent: 1,
      outcome: 'BE',
      pnlIdr: 0,
      note: '',
      createdAt: '2026-12-21T11:00:00Z',
    },
    {
      id: 't4',
      dateKey: yesterday,
      session: 'Asia',
      dateLabel: '20 Des 2026',
      pair: 'USDJPY',
      position: 'Buy',
      method: 'Breakout',
      riskPercent: 1,
      outcome: 'Win',
      pnlIdr: 99999,
      note: '',
      createdAt: '2026-12-20T05:00:00Z',
    },
  ];

  const stats = computeTodayPerformance(sampleTrades, today);
  assert.equal(stats.totalTrades, 3);
  assert.equal(stats.winCount, 1);
  assert.equal(stats.lossCount, 1);
  assert.equal(stats.beCount, 1);
  assert.equal(stats.netPnLIdr, 30000);
  assert.equal(stats.winRatePct, 33.3);

  const empty = computeTodayPerformance(sampleTrades, '2026-12-25');
  assert.equal(empty.totalTrades, 0);
  assert.equal(empty.netPnLIdr, 0);
  assert.equal(empty.winRatePct, 0);
});

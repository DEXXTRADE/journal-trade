export type TradeDirection = 'Buy' | 'Sell';
export type TradeOutcome = 'Win' | 'Loss' | 'BE';
export type TradingSession = 'Asia' | 'London' | 'New York';
export type ThemeMode = 'light' | 'dark';
export type DisplayCurrency = 'IDR' | 'USD' | 'CENT';

export interface TradeEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD
  session: TradingSession;
  dateLabel: string; // e.g., "18 Nov 2026"
  pair: string;
  position: TradeDirection;
  method: string; // Trading strategy / setup method
  riskPercent: number;
  outcome: TradeOutcome;
  pnlIdr: number;
  note: string;
  hasScreenshot?: boolean;
  screenshotThumb?: string;
  screenshotCount?: number;
  createdAt: string;
}

export interface TradePhoto {
  id: string;
  tradeId: string;
  label: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  imageDataUrl: string;
  thumbDataUrl: string;
  order: number;
  createdAt: string;
}

export interface AiImageAttachment {
  id: string;
  label: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  base64: string;
  previewUrl: string;
}

export interface CashflowEntry {
  id: string;
  dateKey: string;
  dateLabel: string;
  type: 'deposit' | 'withdraw';
  amountIdr: number;
  note: string;
  createdAt: string;
}

export interface ComputedTradeRow extends TradeEntry {
  no: number;
  endingBalanceIdr: number;
  pureTradingBalanceIdr: number;
}

export interface EquityPoint {
  step: number;
  label: string;
  eventType: 'initial' | 'trade' | 'cashflow';
  totalBalanceIdr: number;
  depositedCapitalIdr: number;
  pureTradingEquityIdr: number;
  pureTradingPnLIdr: number;
  outcome?: TradeOutcome;
  pair?: string;
  method?: string;
  pnlIdr?: number;
}

export interface MethodStats {
  method: string;
  totalTrades: number;
  winCount: number;
  lossCount: number;
  beCount: number;
  winRatePct: number;
  netPnLIdr: number;
  avgPnLIdr: number;
  grossProfitIdr: number;
  grossLossIdr: number;
  profitFactor: number | null; // null when grossLossIdr === 0 and grossProfitIdr > 0
  bestTradePnLIdr: number;
  worstTradePnLIdr: number;
  topPair: string;
}

export interface PairStats {
  pair: string;
  totalTrades: number;
  winRatePct: number;
  netPnLIdr: number;
}

export interface DateRangeFilter {
  startDate: string; // YYYY-MM-DD or ''
  endDate: string;   // YYYY-MM-DD or ''
}

export interface DailyCircuitBreakerDay {
  dateKey: string;
  dateLabel: string;
  lossCount: number;
  totalLossIdr: number;
  totalTrades: number;
}

export interface CircuitBreakerStatus {
  dailyLossLimit: number;
  todayDateKey: string;
  todayLossCount: number;
  todayLossIdr: number;
  isTodayTriggered: boolean;
  isWarning: boolean;
  triggeredDays: DailyCircuitBreakerDay[];
  hasAnyTriggeredDay: boolean;
}

export interface DashboardSummary {
  initialCapitalIdr: number;
  accountInitialCapitalIdr: number;
  totalDepositedIdr: number;
  netCashflowIdr: number;
  currentBalanceIdr: number;
  pureTradingPnLIdr: number;
  pureTradingReturnPct: number;
  isPeriodFiltered: boolean;
  totalTrades: number;
  winCount: number;
  lossCount: number;
  beCount: number;
  winRatePct: number;
  profitFactor: number | null;
  avgWinIdr: number;
  avgLossIdr: number;
  bestTrade: ComputedTradeRow | null;
  worstTrade: ComputedTradeRow | null;
  methodStats: MethodStats[];
  bestMethod: MethodStats | null;
  worstMethod: MethodStats | null;
  pairStats: PairStats[];
  availableMethods: string[];
  computedRows: ComputedTradeRow[];
  equityCurve: EquityPoint[];
  circuitBreaker: CircuitBreakerStatus;
}

export interface FinancialGoal {
  id: string;
  title: string;
  targetAmountIdr: number;
  note: string;
  hasPhoto?: boolean;
  photoThumb?: string;
  createdAt: string;
}

export interface GoalProgress {
  progressPct: number;
  remainingPct: number;
  remainingIdr: number;
  surplusIdr: number;
  isAchieved: boolean;
}

export type NoteMood =
  | 'Disiplin'
  | 'Tenang'
  | 'Percaya Diri'
  | 'Ragu'
  | 'Emosi'
  | 'Netral';

export interface DailyNote {
  id: string;
  dateKey: string;
  dateLabel: string;
  title: string;
  content: string;
  mood: NoteMood;
  createdAt: string;
}

export interface TodayPerformance {
  dateKey: string;
  dateLabel: string;
  totalTrades: number;
  winCount: number;
  lossCount: number;
  beCount: number;
  netPnLIdr: number;
  winRatePct: number;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export interface JournalState {
  journalName: string;
  initialCapitalIdr: number;
  trades: TradeEntry[];
  cashflows: CashflowEntry[];
}

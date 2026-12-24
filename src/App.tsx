import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Check,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Layers,
  Lock,
  Menu,
  Moon,
  NotebookPen,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Sun,
  Table2,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import {
  addAiMessageInDb,
  addCashflowInDb,
  addDailyNoteInDb,
  addGoalInDb,
  addTradeInDb,
  addTradePhotosInDb,
  attachOrReplaceGoalPhotoInDb,
  batchAddTradesInDb,
  clearAiMessagesInDb,
  deleteCashflowInDb,
  deleteDailyNoteInDb,
  deleteGoalInDb,
  deleteTradeInDb,
  deleteTradePhotoInDb,
  ensureJournalSettings,
  getGoalPhotoFromDb,
  getTradePhotosFromDb,
  removeGoalPhotoInDb,
  subscribeAiMessages,
  subscribeCashflows,
  subscribeDailyNotes,
  subscribeGoals,
  subscribeJournalSettings,
  subscribeTrades,
  updateAccessLockInDb,
  updateDailyNoteInDb,
  updateDisplayCurrencyInDb,
  updateGoalInDb,
  updateInitialCapitalInDb,
  updateJournalNameInDb,
  updateThemeInDb,
  updateTradeInDb,
  updateUsdToIdrRateInDb,
  type ScreenshotPayload,
  type TradeScreenshotAction,
} from './services/firestoreJournal';
import { AddGoalModal } from './components/AddGoalModal';
import { AddNoteModal } from './components/AddNoteModal';
import { AddTradeModal } from './components/AddTradeModal';
import { AiMentorSection, type PendingAiAttachments } from './components/AiMentorSection';
import { CapitalModal } from './components/CapitalModal';
import { CircuitBreakerBanner } from './components/CircuitBreakerBanner';
import { ConfirmDeleteGoalModal } from './components/ConfirmDeleteGoalModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ConfirmDeleteNoteModal } from './components/ConfirmDeleteNoteModal';
import { DailyNotesSection } from './components/DailyNotesSection';
import { DateRangeBar } from './components/DateRangeBar';
import { EquityCurveChart } from './components/EquityCurveChart';
import { GoalPhotoLightboxModal } from './components/GoalPhotoLightboxModal';
import { GoalDashboardStrip, GoalsSection } from './components/GoalsSection';
import { JournalLogTable } from './components/JournalLogTable';
import { MethodAnalyticsSection } from './components/MethodAnalyticsSection';
import { PinLockScreen } from './components/PinLockScreen';
import { ScreenshotLightboxModal } from './components/ScreenshotLightboxModal';
import { SecurityLockModal } from './components/SecurityLockModal';
import { isAccessLockConfigured, type AccessLockConfig } from './utils/accessLock';
import type {
  AiChatMessage,
  AiImageAttachment,
  CashflowEntry,
  ComputedTradeRow,
  DailyNote,
  DateRangeFilter,
  DisplayCurrency,
  FinancialGoal,
  JournalState,
  ThemeMode,
  TradeDirection,
  TradeEntry,
  TradeOutcome,
  TradePhoto,
  TradingSession,
} from './types/journal';
import {
  BLUEPRINT_LIMITS,
  CENTS_PER_USD,
  computeDashboardSummary,
  computeTodayPerformance,
  DEFAULT_INITIAL_CAPITAL_IDR,
  DEFAULT_JOURNAL_NAME,
  DEFAULT_USD_TO_IDR_RATE,
  formatIdr,
  formatMoney,
  formatShortDateLabel,
  getCurrencyShortLabel,
  getLocalDateKey,
  normalizeTradePnl,
} from './utils/tradingEngine';

type ActiveView = 'dashboard' | 'methods' | 'journal' | 'goals' | 'notes' | 'ai';

function sanitizeDirection(val: string): TradeDirection {
  return String(val).toLowerCase().includes('sell') ? 'Sell' : 'Buy';
}

function sanitizeSession(val: string): TradingSession {
  const lower = String(val).toLowerCase();
  if (lower.includes('asia')) return 'Asia';
  if (lower.includes('new')) return 'New York';
  return 'London';
}

function sanitizeOutcome(val: string, pnl: number): TradeOutcome {
  const lower = String(val).toLowerCase();
  if (lower === 'be' || lower.includes('break')) return 'BE';
  if (lower.includes('loss') || pnl < 0) return 'Loss';
  return 'Win';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>('IDR');
  const [usdToIdrRate, setUsdToIdrRate] = useState<number>(DEFAULT_USD_TO_IDR_RATE);
  const [journalState, setJournalState] = useState<JournalState>({
    journalName: DEFAULT_JOURNAL_NAME,
    initialCapitalIdr: DEFAULT_INITIAL_CAPITAL_IDR,
    trades: [],
    cashflows: [],
  });
  const [isLoadingJournal, setIsLoadingJournal] = useState(true);
  const [fatalSyncError, setFatalSyncError] = useState<Error | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [dateRange, setDateRange] = useState<DateRangeFilter>({ startDate: '', endDate: '' });

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftJournalName, setDraftJournalName] = useState('');

  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isAddTradeOpen, setIsAddTradeOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<ComputedTradeRow | null>(null);
  const [deleteTargetTrade, setDeleteTargetTrade] = useState<ComputedTradeRow | null>(null);
  const [isDeletingTrade, setIsDeletingTrade] = useState(false);
  const [isCapitalOpen, setIsCapitalOpen] = useState(false);

  const [isImportingAi, setIsImportingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Multi-screenshot gallery lightbox & cache state
  const [activeScreenshotTradeId, setActiveScreenshotTradeId] = useState<string | null>(null);
  const [tradePhotosCache, setTradePhotosCache] = useState<Record<string, TradePhoto[]>>({});
  const [isLoadingScreenshot, setIsLoadingScreenshot] = useState(false);
  const [screenshotLoadError, setScreenshotLoadError] = useState<string | null>(null);

  // Financial goals / wishlist state
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [deleteTargetGoal, setDeleteTargetGoal] = useState<FinancialGoal | null>(null);
  const [isDeletingGoal, setIsDeletingGoal] = useState(false);
  const [activeGoalPhotoId, setActiveGoalPhotoId] = useState<string | null>(null);
  const [goalPhotoCache, setGoalPhotoCache] = useState<Record<string, string>>({});
  const [isLoadingGoalPhoto, setIsLoadingGoalPhoto] = useState(false);
  const [goalPhotoLoadError, setGoalPhotoLoadError] = useState<string | null>(null);

  // Free-form daily notes state
  const [notes, setNotes] = useState<DailyNote[]>([]);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<DailyNote | null>(null);
  const [deleteTargetNote, setDeleteTargetNote] = useState<DailyNote | null>(null);
  const [isDeletingNote, setIsDeletingNote] = useState(false);

  // Persisted AI Analis chat messages & one-click trade screenshot handoff
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [pendingAiAttachments, setPendingAiAttachments] = useState<PendingAiAttachments | null>(
    null
  );

  // Synced PIN / password access lock (unlock state strictly in memory — never persisted)
  const [isSettingsReady, setIsSettingsReady] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [accessLockConfig, setAccessLockConfig] = useState<AccessLockConfig>({
    enabled: false,
    saltHex: '',
    hashHex: '',
  });
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);

  // Local privacy mode: blur equity / balance amounts while keeping charts & analytics visible
  const [isBalanceBlurred, setIsBalanceBlurred] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('jurnalfx_blur_balance') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleBalanceBlur = () => {
    setIsBalanceBlurred((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('jurnalfx_blur_balance', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Apply .dark class to <html> root whenever theme changes
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Step 1: Always sync lightweight journal settings (including hashed PIN lock config)
  useEffect(() => {
    let isCancelled = false;
    let unsubSettings: (() => void) | null = null;

    const startSettingsSync = async () => {
      try {
        await ensureJournalSettings();
        if (isCancelled) return;

        unsubSettings = subscribeJournalSettings(
          (settings) => {
            setJournalState((prev) => ({
              ...prev,
              journalName: settings.journalName,
              initialCapitalIdr: settings.initialCapitalIdr,
            }));
            setTheme(settings.theme);
            setDisplayCurrency(settings.displayCurrency);
            setUsdToIdrRate(settings.usdToIdrRate);
            setAccessLockConfig({
              enabled: settings.accessLockEnabled,
              saltHex: settings.accessLockSalt,
              hashHex: settings.accessLockHash,
            });
            setIsSettingsReady(true);
          },
          (err) => {
            if (!isCancelled) setFatalSyncError(err);
          }
        );
      } catch (err) {
        if (!isCancelled) {
          setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };

    void startSettingsSync();

    return () => {
      isCancelled = true;
      unsubSettings?.();
    };
  }, []);

  // Step 2: Subscribe to trades, cashflows, goals, notes, and AI chat ONLY after PIN unlock
  useEffect(() => {
    if (!isSettingsReady || !isUnlocked) {
      setJournalState((prev) => ({ ...prev, trades: [], cashflows: [] }));
      setGoals([]);
      setNotes([]);
      setAiMessages([]);
      setPendingAiAttachments(null);
      setTradePhotosCache({});
      setGoalPhotoCache({});
      setActiveScreenshotTradeId(null);
      setActiveGoalPhotoId(null);
      setIsLoadingJournal(true);
      return;
    }

    let isCancelled = false;
    let tradesLoaded = false;
    let cashflowsLoaded = false;
    let goalsLoaded = false;
    let notesLoaded = false;
    let aiMessagesLoaded = false;

    setIsLoadingJournal(true);

    const markReadyIfAllLoaded = () => {
      if (
        tradesLoaded &&
        cashflowsLoaded &&
        goalsLoaded &&
        notesLoaded &&
        aiMessagesLoaded &&
        !isCancelled
      ) {
        setIsLoadingJournal(false);
      }
    };

    const unsubTrades = subscribeTrades(
      (trades) => {
        setJournalState((prev) => ({ ...prev, trades }));
        tradesLoaded = true;
        markReadyIfAllLoaded();
      },
      (err) => {
        if (!isCancelled) setFatalSyncError(err);
      }
    );

    const unsubCashflows = subscribeCashflows(
      (cashflows) => {
        setJournalState((prev) => ({ ...prev, cashflows }));
        cashflowsLoaded = true;
        markReadyIfAllLoaded();
      },
      (err) => {
        if (!isCancelled) setFatalSyncError(err);
      }
    );

    const unsubGoals = subscribeGoals(
      (nextGoals) => {
        setGoals(nextGoals);
        goalsLoaded = true;
        markReadyIfAllLoaded();
      },
      (err) => {
        if (!isCancelled) setFatalSyncError(err);
      }
    );

    const unsubNotes = subscribeDailyNotes(
      (nextNotes) => {
        setNotes(nextNotes);
        notesLoaded = true;
        markReadyIfAllLoaded();
      },
      (err) => {
        if (!isCancelled) setFatalSyncError(err);
      }
    );

    const unsubAiMessages = subscribeAiMessages(
      (nextMessages) => {
        setAiMessages(nextMessages);
        aiMessagesLoaded = true;
        markReadyIfAllLoaded();
      },
      (err) => {
        if (!isCancelled) setFatalSyncError(err);
      }
    );

    return () => {
      isCancelled = true;
      unsubTrades();
      unsubCashflows();
      unsubGoals();
      unsubNotes();
      unsubAiMessages();
    };
  }, [isSettingsReady, isUnlocked]);

  useEffect(() => {
    document.title = `${journalState.journalName} — Dashboard Jurnal Trading Forex`;
  }, [journalState.journalName]);

  if (fatalSyncError) {
    throw fatalSyncError;
  }

  const overallSummary = useMemo(
    () =>
      computeDashboardSummary(
        journalState.initialCapitalIdr,
        journalState.trades,
        journalState.cashflows
      ),
    [journalState.initialCapitalIdr, journalState.trades, journalState.cashflows]
  );

  const summary = useMemo(
    () =>
      computeDashboardSummary(
        journalState.initialCapitalIdr,
        journalState.trades,
        journalState.cashflows,
        dateRange
      ),
    [journalState.initialCapitalIdr, journalState.trades, journalState.cashflows, dateRange]
  );

  const todayStats = useMemo(
    () => computeTodayPerformance(journalState.trades),
    [journalState.trades]
  );

  const handleToggleTheme = async () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    try {
      await updateThemeInDb(nextTheme);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const startEditingJournalName = () => {
    setDraftJournalName(journalState.journalName);
    setIsEditingName(true);
  };

  const handleSaveJournalName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftJournalName.trim().slice(0, BLUEPRINT_LIMITS.JOURNAL_NAME_MAX);
    if (!trimmed) return;
    setIsEditingName(false);
    try {
      await updateJournalNameInDb(trimmed);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleCancelEditJournalName = () => {
    setIsEditingName(false);
    setDraftJournalName('');
  };

  const handleChangeDisplayCurrency = async (nextCurrency: DisplayCurrency) => {
    setDisplayCurrency(nextCurrency);
    try {
      await updateDisplayCurrencyInDb(nextCurrency);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleUpdateUsdToIdrRate = async (nextRate: number) => {
    setUsdToIdrRate(nextRate);
    try {
      await updateUsdToIdrRateInDb(nextRate);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleAddManualTrade = async (
    tradeData: Omit<TradeEntry, 'id' | 'createdAt'>,
    screenshots?: ScreenshotPayload[]
  ) => {
    try {
      await addTradeInDb(tradeData, screenshots);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleAiImport = async (payload: {
    rawText: string;
    imageBase64?: string;
    imageMimeType?: string;
    screenshots?: ScreenshotPayload[];
  }): Promise<boolean> => {
    setIsImportingAi(true);
    setAiError(null);

    try {
      const response = await fetch('/api/analyze-trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: payload.rawText,
          imageBase64: payload.imageBase64,
          imageMimeType: payload.imageMimeType,
          referenceDate: getLocalDateKey(),
          usdToIdrRate,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal mengekstrak data trade.');
      }

      const rawParsed = Array.isArray(data.parsedTrades) ? data.parsedTrades : [];
      if (rawParsed.length === 0) {
        throw new Error('Tidak ditemukan transaksi yang jelas pada catatan atau gambar.');
      }

      const newTrades: Array<Omit<TradeEntry, 'id' | 'createdAt'>> = rawParsed.map(
        (item: Record<string, unknown>) => {
          const rawPnl = Number(item.pnlIdr ?? 0);
          const outcome = sanitizeOutcome(String(item.outcome ?? 'Win'), rawPnl);
          const pnlIdr = normalizeTradePnl(outcome, rawPnl);
          const dateKey =
            typeof item.dateKey === 'string' && BLUEPRINT_LIMITS.DATE_KEY_PATTERN.test(item.dateKey)
              ? item.dateKey
              : getLocalDateKey();

          return {
            dateKey,
            session: sanitizeSession(String(item.session || 'London')),
            dateLabel: formatShortDateLabel(dateKey),
            pair: String(item.pair || 'EURUSD')
              .toUpperCase()
              .slice(0, BLUEPRINT_LIMITS.PAIR_MAX),
            position: sanitizeDirection(String(item.position || 'Buy')),
            method: (String(item.method || 'Setup Umum').trim() || 'Setup Umum').slice(
              0,
              BLUEPRINT_LIMITS.METHOD_MAX
            ),
            riskPercent: Math.max(0.1, Math.min(100, Number(item.riskPercent ?? 1.5))),
            outcome,
            pnlIdr,
            note: String(item.note || '').slice(0, BLUEPRINT_LIMITS.NOTE_MAX),
          };
        }
      );

      await batchAddTradesInDb(newTrades, payload.screenshots);
      return true;
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menghubungi server.');
      return false;
    } finally {
      setIsImportingAi(false);
    }
  };

  const handleLoadTradePhotos = useCallback(
    async (tradeId: string, legacyThumb?: string): Promise<TradePhoto[]> => {
      const photos = await getTradePhotosFromDb(tradeId, legacyThumb);
      setTradePhotosCache((prev) => ({ ...prev, [tradeId]: photos }));
      return photos;
    },
    []
  );

  const handleConsumePendingAttachments = useCallback(() => {
    setPendingAiAttachments(null);
  }, []);

  const handleCloseSecurityModal = useCallback(() => {
    setIsSecurityModalOpen(false);
  }, []);

  const handleOpenScreenshot = async (row: ComputedTradeRow) => {
    setActiveScreenshotTradeId(row.id);
    setScreenshotLoadError(null);
    if (tradePhotosCache[row.id] && tradePhotosCache[row.id].length > 0) return;

    setIsLoadingScreenshot(true);
    try {
      const photos = await getTradePhotosFromDb(row.id, row.screenshotThumb);
      setTradePhotosCache((prev) => ({ ...prev, [row.id]: photos }));
    } catch (err) {
      setScreenshotLoadError(
        err instanceof Error ? err.message : 'Gagal memuat galeri screenshot.'
      );
    } finally {
      setIsLoadingScreenshot(false);
    }
  };

  const handleAddTradePhotos = async (
    tradeId: string,
    screenshots: ScreenshotPayload[]
  ) => {
    const legacyThumb =
      journalState.trades.find((t) => t.id === tradeId)?.screenshotThumb ?? undefined;
    const updated = await addTradePhotosInDb(tradeId, screenshots, legacyThumb);
    setTradePhotosCache((prev) => ({ ...prev, [tradeId]: updated }));
  };

  const handleRemoveTradePhoto = async (tradeId: string, photoId: string) => {
    const legacyThumb =
      journalState.trades.find((t) => t.id === tradeId)?.screenshotThumb ?? undefined;
    const remaining = await deleteTradePhotoInDb(tradeId, photoId, legacyThumb);
    setTradePhotosCache((prev) => ({ ...prev, [tradeId]: remaining }));
    if (remaining.length === 0 && activeScreenshotTradeId === tradeId) {
      setActiveScreenshotTradeId(null);
    }
  };

  const handleAnalyzeTradeInAi = (trade: ComputedTradeRow, photos: TradePhoto[]) => {
    const images: AiImageAttachment[] = photos
      .slice(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE)
      .map((p, idx) => {
        const commaIdx = p.imageDataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? p.imageDataUrl.slice(commaIdx + 1) : p.imageDataUrl;
        return {
          id: `trade-photo-${trade.id}-${p.id}-${idx}`,
          label: p.label || `Chart ${idx + 1}`,
          mimeType: p.mimeType,
          base64,
          previewUrl: p.thumbDataUrl || p.imageDataUrl,
        };
      });

    const suggestedPrompt = `Analisa setup & eksekusi trade #${trade.no} ${trade.pair} (${trade.position}, ${trade.outcome}, metode: ${trade.method}, risiko: ${trade.riskPercent.toFixed(1)}%) dari screenshot chart terlampir.`;
    setPendingAiAttachments({
      nonce: Date.now(),
      images,
      suggestedPrompt,
    });
    setActiveScreenshotTradeId(null);
    setActiveView('ai');
  };

  const handleOpenAddTrade = () => {
    setEditingTrade(null);
    setIsAddTradeOpen(true);
  };

  const handleOpenEditTrade = (row: ComputedTradeRow) => {
    setEditingTrade(row);
    setIsAddTradeOpen(true);
  };

  const handleCloseTradeModal = useCallback(() => {
    setIsAddTradeOpen(false);
    setEditingTrade(null);
  }, []);

  const handleSubmitEditTrade = async (
    tradeId: string,
    tradeData: Omit<TradeEntry, 'id' | 'createdAt'>,
    screenshotAction: TradeScreenshotAction
  ) => {
    await updateTradeInDb(tradeId, tradeData, screenshotAction);
    if (screenshotAction.mode !== 'keep') {
      setTradePhotosCache((prev) => {
        if (!(tradeId in prev)) return prev;
        const next = { ...prev };
        delete next[tradeId];
        return next;
      });
    }
  };

  const handleConfirmDeleteTrade = async (trade: ComputedTradeRow) => {
    if (isDeletingTrade) return;
    setIsDeletingTrade(true);
    try {
      await deleteTradeInDb(trade.id, Boolean(trade.hasScreenshot));
      setTradePhotosCache((prev) => {
        if (!(trade.id in prev)) return prev;
        const next = { ...prev };
        delete next[trade.id];
        return next;
      });
      if (activeScreenshotTradeId === trade.id) {
        setActiveScreenshotTradeId(null);
      }
      setDeleteTargetTrade(null);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsDeletingTrade(false);
    }
  };

  const handleUpdateInitialCapital = async (amountIdr: number) => {
    try {
      await updateInitialCapitalInDb(amountIdr);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleAddCashflow = async (entry: Omit<CashflowEntry, 'id' | 'createdAt'>) => {
    try {
      await addCashflowInDb(entry);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteCashflow = async (id: string) => {
    try {
      await deleteCashflowInDb(id);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDownloadBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      journalName: journalState.journalName,
      initialCapitalIdr: journalState.initialCapitalIdr,
      displayCurrency,
      usdToIdrRate,
      trades: journalState.trades,
      cashflows: journalState.cashflows,
      goals,
      notes,
      aiMessages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `backup-jurnalfx-${getLocalDateKey()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleOpenAddGoal = () => {
    setEditingGoal(null);
    setIsGoalModalOpen(true);
  };

  const handleOpenEditGoal = (goal: FinancialGoal) => {
    setEditingGoal(goal);
    setIsGoalModalOpen(true);
  };

  const handleCloseGoalModal = () => {
    setIsGoalModalOpen(false);
    setEditingGoal(null);
  };

  const handleCreateGoal = async (
    goalData: Omit<FinancialGoal, 'id' | 'createdAt' | 'hasPhoto' | 'photoThumb'>,
    photo?: ScreenshotPayload
  ) => {
    await addGoalInDb(goalData, photo);
  };

  const handleUpdateGoal = async (
    goalId: string,
    goalData: Omit<FinancialGoal, 'id' | 'createdAt' | 'hasPhoto' | 'photoThumb'>,
    photoAction: TradeScreenshotAction
  ) => {
    await updateGoalInDb(goalId, goalData, photoAction);
    if (photoAction.mode === 'replace') {
      setGoalPhotoCache((prev) => ({
        ...prev,
        [goalId]: photoAction.screenshot.fullDataUrl,
      }));
    } else if (photoAction.mode === 'remove') {
      setGoalPhotoCache((prev) => {
        if (!(goalId in prev)) return prev;
        const next = { ...prev };
        delete next[goalId];
        return next;
      });
    }
  };

  const handleConfirmDeleteGoal = async (goal: FinancialGoal) => {
    if (isDeletingGoal) return;
    setIsDeletingGoal(true);
    try {
      await deleteGoalInDb(goal.id, Boolean(goal.hasPhoto));
      setGoalPhotoCache((prev) => {
        if (!(goal.id in prev)) return prev;
        const next = { ...prev };
        delete next[goal.id];
        return next;
      });
      if (activeGoalPhotoId === goal.id) {
        setActiveGoalPhotoId(null);
      }
      setDeleteTargetGoal(null);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsDeletingGoal(false);
    }
  };

  const handleOpenGoalPhoto = async (goal: FinancialGoal) => {
    setActiveGoalPhotoId(goal.id);
    setGoalPhotoLoadError(null);
    if (goalPhotoCache[goal.id]) return;

    setIsLoadingGoalPhoto(true);
    try {
      const fullUrl = await getGoalPhotoFromDb(goal.id);
      if (fullUrl) {
        setGoalPhotoCache((prev) => ({ ...prev, [goal.id]: fullUrl }));
      }
    } catch (err) {
      setGoalPhotoLoadError(
        err instanceof Error ? err.message : 'Gagal memuat foto target resolusi penuh.'
      );
    } finally {
      setIsLoadingGoalPhoto(false);
    }
  };

  const handleAttachOrReplaceGoalPhoto = async (
    goalId: string,
    photo: ScreenshotPayload
  ) => {
    await attachOrReplaceGoalPhotoInDb(goalId, photo);
    setGoalPhotoCache((prev) => ({ ...prev, [goalId]: photo.fullDataUrl }));
  };

  const handleRemoveGoalPhoto = async (goalId: string) => {
    await removeGoalPhotoInDb(goalId);
    setGoalPhotoCache((prev) => {
      const next = { ...prev };
      delete next[goalId];
      return next;
    });
  };

  const handleOpenAddNote = () => {
    setEditingNote(null);
    setIsNoteModalOpen(true);
  };

  const handleOpenEditNote = (note: DailyNote) => {
    setEditingNote(note);
    setIsNoteModalOpen(true);
  };

  const handleCloseNoteModal = () => {
    setIsNoteModalOpen(false);
    setEditingNote(null);
  };

  const handleCreateNote = async (noteData: Omit<DailyNote, 'id' | 'createdAt'>) => {
    await addDailyNoteInDb(noteData);
  };

  const handleUpdateNote = async (
    noteId: string,
    noteData: Omit<DailyNote, 'id' | 'createdAt'>
  ) => {
    await updateDailyNoteInDb(noteId, noteData);
  };

  const handleConfirmDeleteNote = async (note: DailyNote) => {
    if (isDeletingNote) return;
    setIsDeletingNote(true);
    try {
      await deleteDailyNoteInDb(note.id);
      setDeleteTargetNote(null);
    } catch (err) {
      setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsDeletingNote(false);
    }
  };

  const navItems: Array<{ id: ActiveView; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'goals', label: 'Target & Wishlist', icon: Target },
    { id: 'notes', label: 'Catatan Harian', icon: NotebookPen },
    { id: 'ai', label: 'AI Analis', icon: Sparkles },
    { id: 'methods', label: 'Analisa Metode', icon: Layers },
    { id: 'journal', label: 'Log Jurnal', icon: Table2 },
  ];

  const activeViewTitle =
    activeView === 'dashboard'
      ? 'Dashboard Ringkasan'
      : activeView === 'goals'
      ? 'Target Keuangan & Wishlist'
      : activeView === 'notes'
      ? 'Catatan Harian Bebas'
      : activeView === 'ai'
      ? 'AI Analis & Mentor Trading'
      : activeView === 'methods'
      ? 'Analisa Metode Terbaik & Terburuk'
      : 'Log Jurnal Transaksi';

  const handleSaveAccessLock = async (saltHex: string, hashHex: string) => {
    await updateAccessLockInDb(true, saltHex, hashHex);
    setAccessLockConfig({
      enabled: true,
      saltHex,
      hashHex,
    });
  };

  const handleLockJournal = () => {
    setIsMobileNavOpen(false);
    setIsAddTradeOpen(false);
    setIsCapitalOpen(false);
    setIsGoalModalOpen(false);
    setIsNoteModalOpen(false);
    setIsSecurityModalOpen(false);
    setDeleteTargetTrade(null);
    setDeleteTargetGoal(null);
    setDeleteTargetNote(null);
    setIsUnlocked(false);
  };

  if (!isSettingsReady) {
    return (
      <div className="min-h-screen bg-[#060A14] text-slate-200 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-11 h-11 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-sm text-slate-300">Memeriksa kunci akses...</p>
        </div>
      </div>
    );
  }

  if (!isUnlocked) {
    const mustUnlock = accessLockConfig.enabled || isAccessLockConfigured(accessLockConfig);
    return (
      <PinLockScreen
        mode={mustUnlock ? 'unlock' : 'setup'}
        journalName={journalState.journalName}
        lockConfig={accessLockConfig}
        onUnlock={() => setIsUnlocked(true)}
        onSetupComplete={handleSaveAccessLock}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#090E1A] text-slate-900 dark:text-slate-100 flex transition-colors duration-200">
      {/* Deep Obsidian Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0B1120] dark:bg-[#060A14] dark:border-r dark:border-slate-800/80 text-slate-300 px-5 py-6 justify-between">
        <div className="space-y-8">
          <div className="px-2">
            {isEditingName ? (
              <form onSubmit={handleSaveJournalName} className="space-y-2">
                <label htmlFor="sidebar-journal-name-input" className="sr-only">
                  Nama jurnal
                </label>
                <input
                  id="sidebar-journal-name-input"
                  type="text"
                  value={draftJournalName}
                  onChange={(e) => setDraftJournalName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') handleCancelEditJournalName();
                  }}
                  maxLength={BLUEPRINT_LIMITS.JOURNAL_NAME_MAX}
                  autoFocus
                  required
                  className="w-full px-2.5 py-1.5 text-sm font-semibold text-white bg-slate-900 border border-teal-500/70 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    aria-label="Simpan nama jurnal"
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-teal-700 hover:bg-teal-600 rounded-md transition-colors"
                  >
                    <Check className="w-3 h-3" aria-hidden="true" />
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditJournalName}
                    aria-label="Batal edit nama jurnal"
                    className="px-2 py-1 text-[11px] font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors"
                  >
                    Batal
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold tracking-tight text-white truncate">
                  {journalState.journalName}
                </span>
                <button
                  type="button"
                  onClick={startEditingJournalName}
                  aria-label="Edit nama jurnal"
                  title="Edit nama jurnal"
                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <nav aria-label="Navigasi utama" className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap text-left ${
                    isActive
                      ? 'bg-slate-800/90 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-teal-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account Summary, Theme & Data Utilities */}
        <div className="space-y-4">
          <div className="p-4 bg-[#111827] dark:bg-slate-900/90 border border-transparent dark:border-slate-800/80 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-medium text-slate-400">Ringkasan Akun</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleBalanceBlur}
                  aria-label={isBalanceBlurred ? 'Tampilkan saldo' : 'Blur saldo'}
                  aria-pressed={isBalanceBlurred}
                  title={isBalanceBlurred ? 'Tampilkan saldo' : 'Blur saldo'}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
                >
                  {isBalanceBlurred ? (
                    <EyeOff className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <span className="text-[10px] font-mono text-teal-400">
                  {getCurrencyShortLabel(displayCurrency)}
                </span>
              </div>
            </div>
            <div
              className={`text-lg font-bold font-mono tabular-nums text-white transition-all duration-200 ${
                isBalanceBlurred ? 'blur-md select-none pointer-events-none' : ''
              }`}
              aria-hidden={isBalanceBlurred}
            >
              {formatMoney(overallSummary.currentBalanceIdr, displayCurrency, usdToIdrRate)}
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
              <span className="text-slate-400">Profit/Loss</span>
              <span
                className={`font-mono tabular-nums font-semibold transition-all duration-200 ${
                  overallSummary.pureTradingPnLIdr > 0
                    ? 'text-emerald-400'
                    : overallSummary.pureTradingPnLIdr < 0
                    ? 'text-rose-400'
                    : 'text-slate-300'
                } ${isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''}`}
                aria-hidden={isBalanceBlurred}
              >
                {formatMoney(overallSummary.pureTradingPnLIdr, displayCurrency, usdToIdrRate, true)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950/60 rounded-lg" role="group" aria-label="Pilih mata uang">
              {(['IDR', 'USD', 'CENT'] as DisplayCurrency[]).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => void handleChangeDisplayCurrency(cur)}
                  className={`py-1 text-[10px] font-semibold rounded transition-colors ${
                    displayCurrency === cur
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {getCurrencyShortLabel(cur)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIsCapitalOpen(true)}
              className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              Modal &amp; Kurs USD
            </button>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setIsSecurityModalOpen(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800/90 rounded-lg transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              Ganti Sandi / PIN
            </button>
            <button
              type="button"
              onClick={handleDownloadBackupJson}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-medium text-teal-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800/90 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Unduh Backup JSON
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {isMobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setIsMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B1120] dark:bg-[#060A14] text-slate-200 h-full p-5 flex flex-col justify-between z-10">
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-white truncate">
                  {journalState.journalName}
                </span>
                <button
                  type="button"
                  onClick={() => setIsMobileNavOpen(false)}
                  aria-label="Tutup menu"
                  className="p-2 text-slate-400 hover:text-white rounded-lg"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Navigasi seluler" className="space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveView(item.id);
                        setIsMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg text-left ${
                        isActive ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setIsMobileNavOpen(false);
                  setIsCapitalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-white bg-slate-800 rounded-lg"
              >
                <Wallet className="w-4 h-4 text-teal-400" aria-hidden="true" />
                Atur Modal Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMobileNavOpen(false);
                  setIsSecurityModalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg"
              >
                <KeyRound className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                Ganti Sandi / PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadBackupJson();
                  setIsMobileNavOpen(false);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-teal-300 bg-slate-900 border border-slate-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Unduh Backup JSON
              </button>
              <button
                type="button"
                onClick={handleLockJournal}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded-lg"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Kunci Jurnal
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-b border-slate-200/90 dark:border-slate-800 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5 min-w-0">
              {isEditingName ? (
                <form
                  onSubmit={handleSaveJournalName}
                  className="lg:hidden flex items-center gap-1.5 min-w-0"
                >
                  <label htmlFor="mobile-journal-name-input" className="sr-only">
                    Nama jurnal
                  </label>
                  <input
                    id="mobile-journal-name-input"
                    type="text"
                    value={draftJournalName}
                    onChange={(e) => setDraftJournalName(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.JOURNAL_NAME_MAX}
                    required
                    className="w-32 sm:w-44 px-2 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-teal-600 rounded-md focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Simpan nama jurnal"
                    className="p-1 text-white bg-teal-700 rounded-md shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditJournalName}
                    aria-label="Batal edit nama jurnal"
                    className="p-1 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <>
                  <span className="lg:hidden font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {journalState.journalName}
                  </span>
                  <button
                    type="button"
                    onClick={startEditingJournalName}
                    aria-label="Edit nama jurnal"
                    className="lg:hidden p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 rounded-md shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
              <span className="hidden lg:inline font-semibold text-slate-900 dark:text-slate-100">
                {activeViewTitle}
              </span>
              <span className="hidden sm:inline mx-1 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span className="hidden sm:inline font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {summary.totalTrades} Trade · Win Rate {summary.winRatePct}%
              </span>
              {summary.circuitBreaker.hasAnyTriggeredDay && (
                <span className="hidden md:inline-flex items-center gap-1 ml-2 text-xs font-semibold text-rose-700 dark:text-rose-400">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Rem Darurat Terpicu
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleLockJournal}
              data-testid="lock-journal-button"
              aria-label="Kunci jurnal"
              title="Kunci jurnal sekarang"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
              <span className="hidden sm:inline">Kunci</span>
            </button>

            <button
              type="button"
              onClick={handleToggleBalanceBlur}
              data-testid="balance-blur-toggle-button"
              aria-label={isBalanceBlurred ? 'Tampilkan saldo dan equity' : 'Blur saldo dan equity'}
              aria-pressed={isBalanceBlurred}
              title={isBalanceBlurred ? 'Tampilkan saldo' : 'Blur saldo'}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isBalanceBlurred
                  ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800'
                  : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {isBalanceBlurred ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Saldo Diblur</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Blur Saldo</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              data-testid="theme-toggle-button"
              aria-label={theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
              title={theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span className="hidden sm:inline">Mode Terang</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                  <span className="hidden sm:inline">Mode Gelap</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsCapitalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Wallet className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" aria-hidden="true" />
              Modal
            </button>

            <button
              type="button"
              onClick={handleOpenAddTrade}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Catat Trade
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-7 space-y-6">
          {isLoadingJournal ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-600 dark:text-slate-300">
              Menyinkronkan data jurnal dari Firestore...
            </div>
          ) : (
            <>
              {/* Date Range Filter & Currency Switcher Strip */}
              <div className="space-y-3">
                <DateRangeBar dateRange={dateRange} onChange={setDateRange} />
                <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Mata Uang:
                    </span>
                    <div
                      className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800/90 rounded-lg"
                      role="group"
                      aria-label="Ubah mata uang tampilan"
                    >
                      {(
                        [
                          { id: 'IDR', label: 'IDR (Rp)' },
                          { id: 'USD', label: 'USD ($)' },
                          { id: 'CENT', label: 'Cent (USC)' },
                        ] as Array<{ id: DisplayCurrency; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void handleChangeDisplayCurrency(opt.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            displayCurrency === opt.id
                              ? 'bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-400 shadow-sm font-semibold'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCapitalOpen(true)}
                    className="inline-flex items-center gap-2 px-3 py-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 rounded-lg transition-colors"
                    title="Ubah kurs kustom 1 USD ke Rupiah"
                  >
                    <span>1 USD = {formatIdr(usdToIdrRate)}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span>{CENTS_PER_USD} Cent = $1</span>
                    <Pencil className="w-3 h-3 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Circuit Breaker (Rem Darurat 3x Loss Sehari) Monitoring */}
              <CircuitBreakerBanner
                status={summary.circuitBreaker}
                displayCurrency={displayCurrency}
                usdToIdrRate={usdToIdrRate}
              />

              {/* 5-Column KPI Summary Strip (including Profit / Loss Hari Ini) */}
              <section
                aria-label="Statistik utama"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4"
              >
                <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 transition-colors">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {summary.isPeriodFiltered ? 'Saldo Akhir Periode' : 'Saldo Akun Saat Ini'}
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5 break-all transition-all duration-200 ${
                      isBalanceBlurred ? 'blur-md select-none pointer-events-none' : ''
                    }`}
                    aria-hidden={isBalanceBlurred}
                  >
                    {formatMoney(summary.currentBalanceIdr, displayCurrency, usdToIdrRate)}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1.5">
                    {summary.isPeriodFiltered ? 'Saldo awal periode ' : 'Modal disetor '}
                    <span
                      className={`inline-block transition-all duration-200 ${
                        isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                      }`}
                      aria-hidden={isBalanceBlurred}
                    >
                      {formatMoney(
                        summary.isPeriodFiltered
                          ? summary.initialCapitalIdr
                          : summary.totalDepositedIdr,
                        displayCurrency,
                        usdToIdrRate
                      )}
                    </span>
                  </div>
                </div>

                <div
                  className={`bg-white dark:bg-[#111827] border rounded-xl p-5 transition-colors ${
                    todayStats.netPnLIdr > 0
                      ? 'border-emerald-200/90 dark:border-emerald-900/70'
                      : todayStats.netPnLIdr < 0
                      ? 'border-rose-200/90 dark:border-rose-900/70'
                      : 'border-slate-200/90 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Profit / Loss Hari Ini</span>
                    <span className="font-mono text-[10px] text-slate-400">{todayStats.dateLabel}</span>
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-1.5 break-all transition-all duration-200 ${
                      todayStats.netPnLIdr > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : todayStats.netPnLIdr < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                    } ${isBalanceBlurred ? 'blur-md select-none pointer-events-none' : ''}`}
                    aria-hidden={isBalanceBlurred}
                  >
                    {formatMoney(todayStats.netPnLIdr, displayCurrency, usdToIdrRate, true)}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1.5">
                    {todayStats.totalTrades === 0
                      ? 'Belum ada trade hari ini'
                      : `${todayStats.totalTrades} trade · ${todayStats.winCount}W · ${todayStats.lossCount}L · ${todayStats.beCount}BE`}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 transition-colors">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {summary.isPeriodFiltered ? 'Profit / Loss Periode' : 'Profit / Loss Bersih'}
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-1.5 break-all transition-all duration-200 ${
                      summary.pureTradingPnLIdr > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : summary.pureTradingPnLIdr < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                    } ${isBalanceBlurred ? 'blur-md select-none pointer-events-none' : ''}`}
                    aria-hidden={isBalanceBlurred}
                  >
                    {formatMoney(summary.pureTradingPnLIdr, displayCurrency, usdToIdrRate, true)}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1.5">
                    Return{' '}
                    {summary.pureTradingReturnPct >= 0
                      ? `+${summary.pureTradingReturnPct}%`
                      : `${summary.pureTradingReturnPct}%`}{' '}
                    {summary.isPeriodFiltered ? 'di periode ini' : 'dari modal awal'}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 transition-colors">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Win Rate</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                    {summary.winRatePct.toFixed(1)}%
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1.5">
                    {summary.winCount} Win · {summary.lossCount} Loss · {summary.beCount} BE
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 transition-colors">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Profit Factor</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                    {summary.profitFactor === null ? '∞' : summary.profitFactor.toFixed(2)}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1.5">
                    Avg Win{' '}
                    <span
                      className={`inline-block transition-all duration-200 ${
                        isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                      }`}
                      aria-hidden={isBalanceBlurred}
                    >
                      {formatMoney(summary.avgWinIdr, displayCurrency, usdToIdrRate)}
                    </span>{' '}
                    · Avg Loss{' '}
                    <span
                      className={`inline-block transition-all duration-200 ${
                        isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                      }`}
                      aria-hidden={isBalanceBlurred}
                    >
                      {formatMoney(summary.avgLossIdr, displayCurrency, usdToIdrRate)}
                    </span>
                  </div>
                </div>
              </section>

              {activeView === 'dashboard' && (
                <>
                  {/* Synced Financial Goal / Wishlist Highlight */}
                  <GoalDashboardStrip
                    goals={goals}
                    currentBalanceIdr={overallSummary.currentBalanceIdr}
                    displayCurrency={displayCurrency}
                    usdToIdrRate={usdToIdrRate}
                    isBalanceBlurred={isBalanceBlurred}
                    onOpenGoalsView={() => setActiveView('goals')}
                    onOpenAddGoal={handleOpenAddGoal}
                    onOpenPhoto={handleOpenGoalPhoto}
                  />

                  {/* Equity Curve + Pair Breakdown Split */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
                    <div className="xl:col-span-8">
                      <EquityCurveChart
                        equityCurve={summary.equityCurve}
                        initialCapitalIdr={summary.initialCapitalIdr}
                        displayCurrency={displayCurrency}
                        usdToIdrRate={usdToIdrRate}
                        isPeriodFiltered={summary.isPeriodFiltered}
                        isBalanceBlurred={isBalanceBlurred}
                      />
                    </div>

                    <aside className="xl:col-span-4 bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5 transition-colors">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                          <div>
                            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                              Performa per Pair
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Kontribusi hasil bersih tiap instrumen
                            </p>
                          </div>
                          <BarChart3 className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                        </div>

                        {summary.pairStats.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                            Belum ada data pair tercatat.
                          </p>
                        ) : (
                          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                            {summary.pairStats.map((ps) => (
                              <li
                                key={ps.pair}
                                className="py-3 flex items-center justify-between gap-3"
                              >
                                <div>
                                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {ps.pair}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                    {ps.totalTrades} trade · WR {ps.winRatePct}%
                                  </div>
                                </div>
                                <div
                                  className={`text-sm font-bold font-mono tabular-nums ${
                                    ps.netPnLIdr > 0
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : ps.netPnLIdr < 0
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  {formatMoney(ps.netPnLIdr, displayCurrency, usdToIdrRate, true)}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Quick Best vs Worst Trade Highlight */}
                      {summary.bestTrade && (
                        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Trade Terbaik</span>
                            <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                              #{summary.bestTrade.no} {summary.bestTrade.pair} (
                              {formatMoney(summary.bestTrade.pnlIdr, displayCurrency, usdToIdrRate, true)})
                            </span>
                          </div>
                          {summary.worstTrade && (
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 dark:text-slate-400">Trade Terburuk</span>
                              <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                                #{summary.worstTrade.no} {summary.worstTrade.pair} (
                                {formatMoney(summary.worstTrade.pnlIdr, displayCurrency, usdToIdrRate)})
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </aside>
                  </div>

                  {/* Best & Worst Method Analytics */}
                  <MethodAnalyticsSection
                    methodStats={summary.methodStats}
                    bestMethod={summary.bestMethod}
                    worstMethod={summary.worstMethod}
                    selectedMethodFilter={methodFilter}
                    displayCurrency={displayCurrency}
                    usdToIdrRate={usdToIdrRate}
                    onSelectMethodFilter={setMethodFilter}
                  />

                  {/* Full Trade Log */}
                  <JournalLogTable
                    rows={summary.computedRows}
                    availableMethods={summary.availableMethods}
                    methodFilter={methodFilter}
                    displayCurrency={displayCurrency}
                    usdToIdrRate={usdToIdrRate}
                    onMethodFilterChange={setMethodFilter}
                    onEditTrade={handleOpenEditTrade}
                    onRequestDeleteTrade={setDeleteTargetTrade}
                    onOpenAddModal={handleOpenAddTrade}
                    onOpenScreenshot={handleOpenScreenshot}
                    onQuickAttachScreenshots={handleAddTradePhotos}
                  />
                </>
              )}

              {activeView === 'methods' && (
                <>
                  <MethodAnalyticsSection
                    methodStats={summary.methodStats}
                    bestMethod={summary.bestMethod}
                    worstMethod={summary.worstMethod}
                    selectedMethodFilter={methodFilter}
                    displayCurrency={displayCurrency}
                    usdToIdrRate={usdToIdrRate}
                    onSelectMethodFilter={setMethodFilter}
                  />
                  <JournalLogTable
                    rows={summary.computedRows}
                    availableMethods={summary.availableMethods}
                    methodFilter={methodFilter}
                    displayCurrency={displayCurrency}
                    usdToIdrRate={usdToIdrRate}
                    onMethodFilterChange={setMethodFilter}
                    onEditTrade={handleOpenEditTrade}
                    onRequestDeleteTrade={setDeleteTargetTrade}
                    onOpenAddModal={handleOpenAddTrade}
                    onOpenScreenshot={handleOpenScreenshot}
                    onQuickAttachScreenshots={handleAddTradePhotos}
                  />
                </>
              )}

              {activeView === 'goals' && (
                <GoalsSection
                  goals={goals}
                  currentBalanceIdr={overallSummary.currentBalanceIdr}
                  displayCurrency={displayCurrency}
                  usdToIdrRate={usdToIdrRate}
                  isBalanceBlurred={isBalanceBlurred}
                  onOpenAddGoal={handleOpenAddGoal}
                  onEditGoal={handleOpenEditGoal}
                  onRequestDeleteGoal={setDeleteTargetGoal}
                  onOpenPhoto={handleOpenGoalPhoto}
                  onQuickAttachPhoto={handleAttachOrReplaceGoalPhoto}
                />
              )}

              {activeView === 'notes' && (
                <DailyNotesSection
                  notes={notes}
                  onOpenAddNote={handleOpenAddNote}
                  onEditNote={handleOpenEditNote}
                  onRequestDeleteNote={setDeleteTargetNote}
                />
              )}

              {activeView === 'ai' && (
                <AiMentorSection
                  messages={aiMessages}
                  overallSummary={overallSummary}
                  todayStats={todayStats}
                  goals={goals}
                  notes={notes}
                  displayCurrency={displayCurrency}
                  usdToIdrRate={usdToIdrRate}
                  pendingAttachments={pendingAiAttachments}
                  onConsumePendingAttachments={handleConsumePendingAttachments}
                  onSaveMessage={addAiMessageInDb}
                  onClearMessages={clearAiMessagesInDb}
                />
              )}

              {activeView === 'journal' && (
                <JournalLogTable
                  rows={summary.computedRows}
                  availableMethods={summary.availableMethods}
                  methodFilter={methodFilter}
                  displayCurrency={displayCurrency}
                  usdToIdrRate={usdToIdrRate}
                  onMethodFilterChange={setMethodFilter}
                  onEditTrade={handleOpenEditTrade}
                  onRequestDeleteTrade={setDeleteTargetTrade}
                  onOpenAddModal={handleOpenAddTrade}
                  onOpenScreenshot={handleOpenScreenshot}
                  onQuickAttachScreenshots={handleAddTradePhotos}
                />
              )}
            </>
          )}
        </main>
      </div>

      <AddTradeModal
        isOpen={isAddTradeOpen}
        onClose={handleCloseTradeModal}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        editingTrade={editingTrade}
        onLoadTradePhotos={handleLoadTradePhotos}
        onSubmitManualTrade={handleAddManualTrade}
        onSubmitEditTrade={handleSubmitEditTrade}
        onSubmitAiImport={handleAiImport}
        isImportingAi={isImportingAi}
        aiError={aiError}
        onClearAiError={() => setAiError(null)}
      />

      <ConfirmDeleteModal
        trade={deleteTargetTrade}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        isDeleting={isDeletingTrade}
        onCancel={() => setDeleteTargetTrade(null)}
        onConfirm={handleConfirmDeleteTrade}
      />

      <CapitalModal
        isOpen={isCapitalOpen}
        onClose={() => setIsCapitalOpen(false)}
        initialCapitalIdr={journalState.initialCapitalIdr}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        onUpdateInitialCapital={handleUpdateInitialCapital}
        onUpdateDisplayCurrency={handleChangeDisplayCurrency}
        onUpdateUsdToIdrRate={handleUpdateUsdToIdrRate}
        cashflows={journalState.cashflows}
        onAddCashflow={handleAddCashflow}
        onDeleteCashflow={handleDeleteCashflow}
      />

      <ScreenshotLightboxModal
        trade={
          activeScreenshotTradeId
            ? summary.computedRows.find((r) => r.id === activeScreenshotTradeId) ??
              overallSummary.computedRows.find((r) => r.id === activeScreenshotTradeId) ??
              null
            : null
        }
        photos={activeScreenshotTradeId ? tradePhotosCache[activeScreenshotTradeId] ?? [] : []}
        isLoading={isLoadingScreenshot}
        loadError={screenshotLoadError}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        onClose={() => setActiveScreenshotTradeId(null)}
        onAddPhotos={handleAddTradePhotos}
        onRemovePhoto={handleRemoveTradePhoto}
        onAnalyzeInAi={handleAnalyzeTradeInAi}
      />

      <AddGoalModal
        isOpen={isGoalModalOpen}
        onClose={handleCloseGoalModal}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        editingGoal={editingGoal}
        onCreateGoal={handleCreateGoal}
        onUpdateGoal={handleUpdateGoal}
      />

      <ConfirmDeleteGoalModal
        goal={deleteTargetGoal}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        isDeleting={isDeletingGoal}
        onCancel={() => setDeleteTargetGoal(null)}
        onConfirm={handleConfirmDeleteGoal}
      />

      <GoalPhotoLightboxModal
        goal={
          activeGoalPhotoId ? goals.find((g) => g.id === activeGoalPhotoId) ?? null : null
        }
        fullImageUrl={activeGoalPhotoId ? goalPhotoCache[activeGoalPhotoId] ?? null : null}
        isLoading={isLoadingGoalPhoto}
        loadError={goalPhotoLoadError}
        displayCurrency={displayCurrency}
        usdToIdrRate={usdToIdrRate}
        onClose={() => setActiveGoalPhotoId(null)}
        onReplacePhoto={handleAttachOrReplaceGoalPhoto}
        onRemovePhoto={handleRemoveGoalPhoto}
      />

      <AddNoteModal
        isOpen={isNoteModalOpen}
        onClose={handleCloseNoteModal}
        editingNote={editingNote}
        onCreateNote={handleCreateNote}
        onUpdateNote={handleUpdateNote}
      />

      <ConfirmDeleteNoteModal
        note={deleteTargetNote}
        isDeleting={isDeletingNote}
        onCancel={() => setDeleteTargetNote(null)}
        onConfirm={handleConfirmDeleteNote}
      />

      <SecurityLockModal
        isOpen={isSecurityModalOpen}
        onClose={handleCloseSecurityModal}
        lockConfig={accessLockConfig}
        onSaveNewPin={handleSaveAccessLock}
      />
    </div>
  );
}

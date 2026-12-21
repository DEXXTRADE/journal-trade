import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CashflowEntry,
  DisplayCurrency,
  ThemeMode,
  TradeEntry,
} from '../types/journal';
import {
  BLUEPRINT_LIMITS,
  DEFAULT_INITIAL_CAPITAL_IDR,
  DEFAULT_JOURNAL_NAME,
  DEFAULT_JOURNAL_TRADES,
  DEFAULT_USD_TO_IDR_RATE,
  formatShortDateLabel,
  getLocalDateKey,
  normalizeTradePnl,
  sanitizeUsdToIdrRate,
} from '../utils/tradingEngine';

export const MAIN_JOURNAL_ID = 'main';

export interface JournalSettingsDoc {
  journalName: string;
  initialCapitalIdr: number;
  theme: ThemeMode;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
}

export interface ScreenshotPayload {
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  fullDataUrl: string;
  thumbDataUrl: string;
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function sanitizeDateKey(val: string): string {
  const clean = val.trim();
  return BLUEPRINT_LIMITS.DATE_KEY_PATTERN.test(clean) ? clean : getLocalDateKey();
}

function sanitizeAmount(val: number, fallback = 1): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(1, Math.min(BLUEPRINT_LIMITS.MAX_AMOUNT_IDR, Math.round(val)));
}

function sanitizeDisplayCurrency(val: unknown): DisplayCurrency {
  if (val === 'USD' || val === 'CENT') return val;
  return 'IDR';
}

function isValidImageUrl(val: string | undefined): val is string {
  return typeof val === 'string' && val.length >= 22 && val.startsWith('data:image/');
}

function buildTradePayload(
  trade: Omit<TradeEntry, 'id' | 'createdAt'>,
  clientCreatedAt: string,
  screenshotThumb?: string
) {
  const dateKey = sanitizeDateKey(trade.dateKey);
  const dateLabel = clampString(
    trade.dateLabel || formatShortDateLabel(dateKey),
    BLUEPRINT_LIMITS.DATE_LABEL_MAX
  );
  const pair = clampString(trade.pair.toUpperCase() || 'EURUSD', BLUEPRINT_LIMITS.PAIR_MAX);
  const method = clampString(trade.method || 'Setup Umum', BLUEPRINT_LIMITS.METHOD_MAX);
  const note = clampString(trade.note || '', BLUEPRINT_LIMITS.NOTE_MAX);
  const riskPercent = Math.max(0.1, Math.min(100, Number(trade.riskPercent) || 1));
  const rawSigned = normalizeTradePnl(trade.outcome, trade.pnlIdr);
  const pnlIdr = Math.max(
    -BLUEPRINT_LIMITS.MAX_AMOUNT_IDR,
    Math.min(BLUEPRINT_LIMITS.MAX_AMOUNT_IDR, rawSigned)
  );

  const basePayload: Record<string, unknown> = {
    journalId: MAIN_JOURNAL_ID,
    dateKey,
    session: trade.session,
    dateLabel,
    pair,
    position: trade.position,
    method,
    riskPercent,
    outcome: trade.outcome,
    pnlIdr,
    note,
    clientCreatedAt: clampString(clientCreatedAt, BLUEPRINT_LIMITS.CLIENT_CREATED_AT_MAX),
    createdAt: serverTimestamp(),
  };

  if (isValidImageUrl(screenshotThumb) && screenshotThumb.length <= BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX) {
    basePayload.hasScreenshot = true;
    basePayload.screenshotThumb = screenshotThumb;
  }

  return basePayload;
}

let inFlightEnsure: Promise<void> | null = null;

export async function ensureJournalSettings(): Promise<void> {
  if (inFlightEnsure) {
    return inFlightEnsure;
  }

  const settingsPath = `journals/${MAIN_JOURNAL_ID}`;
  const settingsRef = doc(db, 'journals', MAIN_JOURNAL_ID);

  inFlightEnsure = (async () => {
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(settingsRef);
        if (!snap.exists()) {
          tx.set(settingsRef, {
            journalId: MAIN_JOURNAL_ID,
            journalName: DEFAULT_JOURNAL_NAME,
            initialCapitalIdr: DEFAULT_INITIAL_CAPITAL_IDR,
            theme: 'light',
            displayCurrency: 'IDR',
            usdToIdrRate: DEFAULT_USD_TO_IDR_RATE,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, settingsPath);
    } finally {
      inFlightEnsure = null;
    }
  })();

  return inFlightEnsure;
}

export function subscribeJournalSettings(
  onData: (settings: JournalSettingsDoc) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `journals/${MAIN_JOURNAL_ID}`;
  const ref = doc(db, 'journals', MAIN_JOURNAL_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({
          journalName: DEFAULT_JOURNAL_NAME,
          initialCapitalIdr: DEFAULT_INITIAL_CAPITAL_IDR,
          theme: 'light',
          displayCurrency: 'IDR',
          usdToIdrRate: DEFAULT_USD_TO_IDR_RATE,
        });
        return;
      }
      const data = snap.data();
      onData({
        journalName:
          typeof data.journalName === 'string' && data.journalName.trim()
            ? data.journalName.trim()
            : DEFAULT_JOURNAL_NAME,
        initialCapitalIdr:
          typeof data.initialCapitalIdr === 'number' && data.initialCapitalIdr > 0
            ? data.initialCapitalIdr
            : DEFAULT_INITIAL_CAPITAL_IDR,
        theme: data.theme === 'dark' ? 'dark' : 'light',
        displayCurrency: sanitizeDisplayCurrency(data.displayCurrency),
        usdToIdrRate: sanitizeUsdToIdrRate(
          typeof data.usdToIdrRate === 'number' ? data.usdToIdrRate : undefined
        ),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeTrades(
  onData: (trades: TradeEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `journals/${MAIN_JOURNAL_ID}/trades`;
  const q = query(
    collection(db, 'journals', MAIN_JOURNAL_ID, 'trades'),
    where('journalId', '==', MAIN_JOURNAL_ID)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: TradeEntry[] = snap.docs.map((d) => {
        const data = d.data();
        const dateKey = typeof data.dateKey === 'string' ? data.dateKey : getLocalDateKey();
        const screenshotThumb =
          typeof data.screenshotThumb === 'string' && isValidImageUrl(data.screenshotThumb)
            ? data.screenshotThumb
            : undefined;
        return {
          id: d.id,
          dateKey,
          session:
            data.session === 'Asia' || data.session === 'New York' ? data.session : 'London',
          dateLabel:
            typeof data.dateLabel === 'string'
              ? data.dateLabel
              : formatShortDateLabel(dateKey),
          pair: typeof data.pair === 'string' ? data.pair : 'EURUSD',
          position: data.position === 'Sell' ? 'Sell' : 'Buy',
          method: typeof data.method === 'string' ? data.method : 'Tanpa Metode',
          riskPercent: typeof data.riskPercent === 'number' ? data.riskPercent : 1,
          outcome:
            data.outcome === 'Loss' || data.outcome === 'BE' ? data.outcome : 'Win',
          pnlIdr: typeof data.pnlIdr === 'number' ? data.pnlIdr : 0,
          note: typeof data.note === 'string' ? data.note : '',
          hasScreenshot: Boolean(data.hasScreenshot && screenshotThumb),
          screenshotThumb,
          createdAt:
            typeof data.clientCreatedAt === 'string'
              ? data.clientCreatedAt
              : new Date().toISOString(),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeCashflows(
  onData: (cashflows: CashflowEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `journals/${MAIN_JOURNAL_ID}/cashflows`;
  const q = query(
    collection(db, 'journals', MAIN_JOURNAL_ID, 'cashflows'),
    where('journalId', '==', MAIN_JOURNAL_ID)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CashflowEntry[] = snap.docs.map((d) => {
        const data = d.data();
        const dateKey = typeof data.dateKey === 'string' ? data.dateKey : getLocalDateKey();
        return {
          id: d.id,
          dateKey,
          dateLabel:
            typeof data.dateLabel === 'string'
              ? data.dateLabel
              : formatShortDateLabel(dateKey),
          type: data.type === 'withdraw' ? 'withdraw' : 'deposit',
          amountIdr: typeof data.amountIdr === 'number' ? data.amountIdr : 0,
          note: typeof data.note === 'string' ? data.note : '',
          createdAt:
            typeof data.clientCreatedAt === 'string'
              ? data.clientCreatedAt
              : new Date().toISOString(),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateJournalNameInDb(journalName: string): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}`;
  const cleanName = clampString(journalName, BLUEPRINT_LIMITS.JOURNAL_NAME_MAX);
  if (!cleanName) return;

  try {
    await updateDoc(doc(db, 'journals', MAIN_JOURNAL_ID), {
      journalName: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateInitialCapitalInDb(initialCapitalIdr: number): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}`;
  const safeAmount = sanitizeAmount(initialCapitalIdr, DEFAULT_INITIAL_CAPITAL_IDR);

  try {
    await updateDoc(doc(db, 'journals', MAIN_JOURNAL_ID), {
      initialCapitalIdr: safeAmount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateThemeInDb(theme: ThemeMode): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}`;
  const safeTheme: ThemeMode = theme === 'dark' ? 'dark' : 'light';

  try {
    await updateDoc(doc(db, 'journals', MAIN_JOURNAL_ID), {
      theme: safeTheme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDisplayCurrencyInDb(displayCurrency: DisplayCurrency): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}`;
  const safeCurrency = sanitizeDisplayCurrency(displayCurrency);

  try {
    await updateDoc(doc(db, 'journals', MAIN_JOURNAL_ID), {
      displayCurrency: safeCurrency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUsdToIdrRateInDb(usdToIdrRate: number): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}`;
  const safeRate = sanitizeUsdToIdrRate(usdToIdrRate);

  try {
    await updateDoc(doc(db, 'journals', MAIN_JOURNAL_ID), {
      usdToIdrRate: safeRate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addTradeInDb(
  trade: Omit<TradeEntry, 'id' | 'createdAt'>,
  screenshot?: ScreenshotPayload
): Promise<void> {
  const tradeId = `trade-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `journals/${MAIN_JOURNAL_ID}/trades/${tradeId}`;
  const hasValidShot =
    Boolean(screenshot) &&
    isValidImageUrl(screenshot?.fullDataUrl) &&
    screenshot!.fullDataUrl.length <= BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX &&
    isValidImageUrl(screenshot?.thumbDataUrl) &&
    screenshot!.thumbDataUrl.length <= BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX;

  const tradePayload = buildTradePayload(
    trade,
    new Date().toISOString(),
    hasValidShot ? screenshot!.thumbDataUrl : undefined
  );

  try {
    if (hasValidShot && screenshot) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId), tradePayload);
      batch.set(doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId), {
        journalId: MAIN_JOURNAL_ID,
        tradeId,
        mimeType: screenshot.mimeType,
        imageDataUrl: screenshot.fullDataUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId), tradePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchAddTradesInDb(
  trades: Array<Omit<TradeEntry, 'id' | 'createdAt'>>,
  sharedScreenshot?: ScreenshotPayload
): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/trades`;
  const batch = writeBatch(db);
  const nowMs = Date.now();
  const hasValidShot =
    Boolean(sharedScreenshot) &&
    isValidImageUrl(sharedScreenshot?.fullDataUrl) &&
    sharedScreenshot!.fullDataUrl.length <= BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX &&
    isValidImageUrl(sharedScreenshot?.thumbDataUrl) &&
    sharedScreenshot!.thumbDataUrl.length <= BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX;

  trades.forEach((trade, idx) => {
    const tradeId = `imp-${nowMs}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    const clientCreatedAt = new Date(nowMs + idx * 1000).toISOString();
    const ref = doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId);
    batch.set(
      ref,
      buildTradePayload(
        trade,
        clientCreatedAt,
        hasValidShot ? sharedScreenshot!.thumbDataUrl : undefined
      )
    );

    if (hasValidShot && sharedScreenshot) {
      const shotRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId);
      batch.set(shotRef, {
        journalId: MAIN_JOURNAL_ID,
        tradeId,
        mimeType: sharedScreenshot.mimeType,
        imageDataUrl: sharedScreenshot.fullDataUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getTradeScreenshotFromDb(tradeId: string): Promise<string | null> {
  const path = `journals/${MAIN_JOURNAL_ID}/screenshots/${tradeId}`;
  try {
    const snap = await getDoc(doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.imageDataUrl === 'string' && isValidImageUrl(data.imageDataUrl)
      ? data.imageDataUrl
      : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function attachTradeScreenshotInDb(
  tradeId: string,
  screenshot: ScreenshotPayload
): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/screenshots/${tradeId}`;
  if (
    !isValidImageUrl(screenshot.fullDataUrl) ||
    screenshot.fullDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX ||
    !isValidImageUrl(screenshot.thumbDataUrl) ||
    screenshot.thumbDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX
  ) {
    throw new Error('Data screenshot tidak valid atau melebihi batas ukuran.');
  }

  try {
    const shotRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId);
    const tradeRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId);
    const existingShot = await getDoc(shotRef);

    const batch = writeBatch(db);
    if (existingShot.exists()) {
      batch.update(shotRef, {
        mimeType: screenshot.mimeType,
        imageDataUrl: screenshot.fullDataUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(shotRef, {
        journalId: MAIN_JOURNAL_ID,
        tradeId,
        mimeType: screenshot.mimeType,
        imageDataUrl: screenshot.fullDataUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(tradeRef, {
      hasScreenshot: true,
      screenshotThumb: screenshot.thumbDataUrl,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export type TradeScreenshotAction =
  | { mode: 'keep' }
  | { mode: 'replace'; screenshot: ScreenshotPayload }
  | { mode: 'remove' };

export async function updateTradeInDb(
  tradeId: string,
  trade: Omit<TradeEntry, 'id' | 'createdAt'>,
  screenshotAction: TradeScreenshotAction = { mode: 'keep' }
): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/trades/${tradeId}`;
  const dateKey = sanitizeDateKey(trade.dateKey);
  const dateLabel = clampString(
    trade.dateLabel || formatShortDateLabel(dateKey),
    BLUEPRINT_LIMITS.DATE_LABEL_MAX
  );
  const pair = clampString(trade.pair.toUpperCase() || 'EURUSD', BLUEPRINT_LIMITS.PAIR_MAX);
  const method = clampString(trade.method || 'Setup Umum', BLUEPRINT_LIMITS.METHOD_MAX);
  const note = clampString(trade.note || '', BLUEPRINT_LIMITS.NOTE_MAX);
  const riskPercent = Math.max(0.1, Math.min(100, Number(trade.riskPercent) || 1));
  const rawSigned = normalizeTradePnl(trade.outcome, trade.pnlIdr);
  const pnlIdr = Math.max(
    -BLUEPRINT_LIMITS.MAX_AMOUNT_IDR,
    Math.min(BLUEPRINT_LIMITS.MAX_AMOUNT_IDR, rawSigned)
  );

  const tradeUpdate: Record<string, unknown> = {
    dateKey,
    session: trade.session,
    dateLabel,
    pair,
    position: trade.position,
    method,
    riskPercent,
    outcome: trade.outcome,
    pnlIdr,
    note,
  };

  try {
    const tradeRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId);
    const shotRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId);

    if (screenshotAction.mode === 'keep') {
      await updateDoc(tradeRef, tradeUpdate);
      return;
    }

    if (screenshotAction.mode === 'replace') {
      const { screenshot } = screenshotAction;
      if (
        !isValidImageUrl(screenshot.fullDataUrl) ||
        screenshot.fullDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX ||
        !isValidImageUrl(screenshot.thumbDataUrl) ||
        screenshot.thumbDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX
      ) {
        throw new Error('Data screenshot tidak valid atau melebihi batas ukuran.');
      }

      const existingShot = await getDoc(shotRef);
      const batch = writeBatch(db);
      if (existingShot.exists()) {
        batch.update(shotRef, {
          mimeType: screenshot.mimeType,
          imageDataUrl: screenshot.fullDataUrl,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(shotRef, {
          journalId: MAIN_JOURNAL_ID,
          tradeId,
          mimeType: screenshot.mimeType,
          imageDataUrl: screenshot.fullDataUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(tradeRef, {
        ...tradeUpdate,
        hasScreenshot: true,
        screenshotThumb: screenshot.thumbDataUrl,
      });
      await batch.commit();
      return;
    }

    // screenshotAction.mode === 'remove'
    const existingShot = await getDoc(shotRef);
    const batch = writeBatch(db);
    if (existingShot.exists()) {
      batch.delete(shotRef);
    }
    batch.update(tradeRef, {
      ...tradeUpdate,
      hasScreenshot: false,
      screenshotThumb: '',
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTradeScreenshotInDb(tradeId: string): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/screenshots/${tradeId}`;
  try {
    const shotRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId);
    const tradeRef = doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId);
    const existingShot = await getDoc(shotRef);

    const batch = writeBatch(db);
    if (existingShot.exists()) {
      batch.delete(shotRef);
    }
    batch.update(tradeRef, {
      hasScreenshot: false,
      screenshotThumb: '',
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteTradeInDb(
  tradeId: string,
  hasScreenshot = false
): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/trades/${tradeId}`;
  try {
    if (hasScreenshot) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId));
      batch.delete(doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', tradeId));
      await batch.commit();
    } else {
      await deleteDoc(doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', tradeId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addCashflowInDb(
  entry: Omit<CashflowEntry, 'id' | 'createdAt'>
): Promise<void> {
  const cfId = `cf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `journals/${MAIN_JOURNAL_ID}/cashflows/${cfId}`;
  const dateKey = sanitizeDateKey(entry.dateKey);

  try {
    await setDoc(doc(db, 'journals', MAIN_JOURNAL_ID, 'cashflows', cfId), {
      journalId: MAIN_JOURNAL_ID,
      dateKey,
      dateLabel: clampString(
        entry.dateLabel || formatShortDateLabel(dateKey),
        BLUEPRINT_LIMITS.DATE_LABEL_MAX
      ),
      type: entry.type === 'withdraw' ? 'withdraw' : 'deposit',
      amountIdr: sanitizeAmount(entry.amountIdr, 1000),
      note: clampString(entry.note || '', BLUEPRINT_LIMITS.CASHFLOW_NOTE_MAX),
      clientCreatedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCashflowInDb(cashflowId: string): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/cashflows/${cashflowId}`;
  try {
    await deleteDoc(doc(db, 'journals', MAIN_JOURNAL_ID, 'cashflows', cashflowId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearJournalDataInDb(): Promise<void> {
  const tradesPath = `journals/${MAIN_JOURNAL_ID}/trades`;
  const cashflowsPath = `journals/${MAIN_JOURNAL_ID}/cashflows`;

  try {
    const [tradesSnap, cashflowsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'journals', MAIN_JOURNAL_ID, 'trades'),
          where('journalId', '==', MAIN_JOURNAL_ID)
        )
      ),
      getDocs(
        query(
          collection(db, 'journals', MAIN_JOURNAL_ID, 'cashflows'),
          where('journalId', '==', MAIN_JOURNAL_ID)
        )
      ),
    ]);

    const batch = writeBatch(db);
    tradesSnap.docs.forEach((d) => {
      batch.delete(d.ref);
      if (d.data().hasScreenshot === true) {
        batch.delete(doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', d.id));
      }
    });
    cashflowsSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${tradesPath} & ${cashflowsPath}`);
  }
}

export async function replaceWithDemoDataInDb(): Promise<void> {
  const path = `journals/${MAIN_JOURNAL_ID}/trades`;
  try {
    const [tradesSnap, cashflowsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'journals', MAIN_JOURNAL_ID, 'trades'),
          where('journalId', '==', MAIN_JOURNAL_ID)
        )
      ),
      getDocs(
        query(
          collection(db, 'journals', MAIN_JOURNAL_ID, 'cashflows'),
          where('journalId', '==', MAIN_JOURNAL_ID)
        )
      ),
    ]);

    const batch = writeBatch(db);
    tradesSnap.docs.forEach((d) => {
      batch.delete(d.ref);
      if (d.data().hasScreenshot === true) {
        batch.delete(doc(db, 'journals', MAIN_JOURNAL_ID, 'screenshots', d.id));
      }
    });
    cashflowsSnap.docs.forEach((d) => batch.delete(d.ref));

    batch.update(doc(db, 'journals', MAIN_JOURNAL_ID), {
      initialCapitalIdr: DEFAULT_INITIAL_CAPITAL_IDR,
      updatedAt: serverTimestamp(),
    });

    for (const demo of DEFAULT_JOURNAL_TRADES) {
      const ref = doc(db, 'journals', MAIN_JOURNAL_ID, 'trades', demo.id);
      batch.set(ref, buildTradePayload(demo, demo.createdAt));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

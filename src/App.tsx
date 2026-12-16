import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Boxes,
  Check,
  ClipboardList,
  Copy,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Table2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AdminRecord,
  AdminRecordDraft,
  AdminRecordStatus,
  BookkeepingBundle,
  BookkeepingConnection,
  FinanceDraft,
  FinanceEntry,
  GroupedOrder,
  MenuPriceMap,
  OrderDraft,
  OrderRow,
  PaymentSettings,
  PendingConfirmation,
  PriceItemDraft,
  PriceSheetData,
  PriceSheetItem,
  SheetConnection,
  StockDraft,
  StockItem,
  StockMovementDraft,
} from './types/order';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  isAccessTokenExpiringSoon,
  logout,
  reconnectSheetsWithGesture,
  trySilentSheetsReconnect,
} from './services/googleAuth';
import {
  appendOrderRows,
  appendPriceRow,
  createPriceSheetTab,
  createSippinSlowSpreadsheet,
  createStoreSettingsTab,
  deletePriceRow,
  extractSpreadsheetGid,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  findPriceSheetTab,
  findStoreSettingsTab,
  readPriceSheet,
  readSheetValues,
  readStoreSettingsSheet,
  saveStoreSettingsSheet,
  setOrderDeletedStatus,
  setPriceItemActiveStatus,
  SheetsApiError,
  updateOrderInSheet,
  updatePriceRow,
} from './services/googleSheets';
import {
  buildCustomerDirectory,
  buildMenuCatalog,
  buildRowsFromDraft,
  formatRupiah,
  formatWhatsAppUrl,
  getTodayIso,
  parseCsv,
  parseSheetValues,
} from './utils/orderUtils';
import {
  buildInvoiceCaption,
  buildInvoicePayloadFromOrder,
  buildInvoiceShareUrl,
  decodeInvoicePayload,
  loadMenuPrices,
  loadPaymentSettings,
  saveMenuPrices,
  savePaymentSettings,
} from './utils/invoiceUtils';
import { probeStaticQrisUrl } from './utils/qrisUtils';
import {
  DEFAULT_BOOKKEEPING_TABS,
  appendAdminRows,
  appendFinanceRows,
  appendStockLogRows,
  appendStockRows,
  createSeparateBookkeepingSpreadsheet,
  deleteBookkeepingRow,
  detectBookkeepingTabsInSheets,
  ensureBookkeepingTabsInSpreadsheet,
  hasAnyBookkeepingTab,
  readBookkeepingBundle,
  setAdminRecordStatus,
  updateAdminRow,
  updateFinanceRow,
  updateStockQtyAndDate,
  updateStockRow,
} from './services/bookkeepingSheets';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { OrderFormModal } from './components/OrderFormModal';
import { SheetSetupModal } from './components/SheetSetupModal';
import { DailyRecapView } from './components/DailyRecapView';
import { RawSheetTableView } from './components/RawSheetTableView';
import { InvoiceModal } from './components/InvoiceModal';
import { PriceSettingsModal } from './components/PriceSettingsModal';
import { PublicInvoiceView } from './components/PublicInvoiceView';
import { AccountingView } from './components/AccountingView';
import { StockAdminView } from './components/StockAdminView';
import { BookkeepingSetupModal } from './components/BookkeepingSetupModal';
import {
  hasConfiguredAdminAllowlist,
  isAuthorizedAdminEmail,
} from './config/adminAccess';
import {
  DEFAULT_SHEET_TAB,
  DEFAULT_SPREADSHEET_INPUT,
} from './config/sheetConfig';

type ActiveTab = 'orders' | 'recap' | 'accounting' | 'stock_admin' | 'sheet';
type OrderFilter = 'active' | 'delivery' | 'pickup' | 'deleted';

const STORAGE_SHEET_KEY = 'sippinslow_sheet_connection_v1';
const STORAGE_BOOKKEEPING_KEY = 'sippinslow_bookkeeping_conn_v1';
const STORAGE_POLL_KEY = 'sippinslow_poll_interval_v1';
const STORAGE_KEEP_SIGNED_IN_KEY = 'sippinslow_keep_signed_in_v1';
const SESSION_SNAPSHOT_KEY = 'sippinslow_tab_snapshot_v1';

const EMPTY_BOOKKEEPING_BUNDLE: BookkeepingBundle = {
  finance: null,
  stock: null,
  stockLog: null,
  admin: null,
};

interface TabSnapshot {
  orderRows: OrderRow[];
  groupedOrders: GroupedOrder[];
  priceSheetData: PriceSheetData | null;
  bookkeepingBundle: BookkeepingBundle | null;
  paymentSettings?: PaymentSettings | null;
  lastSyncIso: string | null;
}

function loadTabSnapshot(): TabSnapshot | null {
  try {
    const raw = sessionStorage.getItem(SESSION_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TabSnapshot>;
    return {
      orderRows: Array.isArray(parsed.orderRows) ? parsed.orderRows : [],
      groupedOrders: Array.isArray(parsed.groupedOrders)
        ? parsed.groupedOrders
        : [],
      priceSheetData: parsed.priceSheetData ?? null,
      bookkeepingBundle: parsed.bookkeepingBundle ?? null,
      paymentSettings: parsed.paymentSettings ?? null,
      lastSyncIso:
        typeof parsed.lastSyncIso === 'string' ? parsed.lastSyncIso : null,
    };
  } catch {
    return null;
  }
}

function saveTabSnapshot(snapshot: TabSnapshot): void {
  try {
    sessionStorage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

function clearTabSnapshot(): void {
  try {
    sessionStorage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('orders');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Auth state (access token is in memory only, never localStorage/sessionStorage)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [keepSignedIn, setKeepSignedIn] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEEP_SIGNED_IN_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isAutoConnecting, setIsAutoConnecting] = useState(false);
  const [autoConnectBlockedPopup, setAutoConnectBlockedPopup] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const autoConnectAttemptedUidRef = useRef<string | null>(null);
  const userEmailRef = useRef<string | null>(null);

  // Sheet connection metadata (non-secret ID & tab preference)
  const [sheetConnection, setSheetConnection] = useState<SheetConnection | null>(
    () => {
      try {
        const raw = localStorage.getItem(STORAGE_SHEET_KEY);
        return raw ? (JSON.parse(raw) as SheetConnection) : null;
      } catch {
        return null;
      }
    }
  );

  const [bookkeepingConnection, setBookkeepingConnection] =
    useState<BookkeepingConnection | null>(() => {
      try {
        const raw = localStorage.getItem(STORAGE_BOOKKEEPING_KEY);
        return raw ? (JSON.parse(raw) as BookkeepingConnection) : null;
      } catch {
        return null;
      }
    });

  // Data state
  const [orderRows, setOrderRows] = useState<OrderRow[]>([]);
  const [groupedOrders, setGroupedOrders] = useState<GroupedOrder[]>([]);
  const [priceSheetData, setPriceSheetData] = useState<PriceSheetData | null>(
    null
  );
  const [bookkeepingBundle, setBookkeepingBundle] = useState<BookkeepingBundle>(
    EMPTY_BOOKKEEPING_BUNDLE
  );
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [pollSeconds, setPollSeconds] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_POLL_KEY));
      return saved >= 5 ? saved : 15;
    } catch {
      return 15;
    }
  });

  // Filters
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<string>('ALL');

  // Modals
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<GroupedOrder | null>(null);
  const [sheetSetupOpen, setSheetSetupOpen] = useState(false);
  const [bookkeepingSetupOpen, setBookkeepingSetupOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmation | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<number | null>(null);

  // Invoice & Pricing state
  const [menuPrices, setMenuPrices] = useState<MenuPriceMap>(() =>
    loadMenuPrices()
  );
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(() =>
    loadPaymentSettings()
  );
  const paymentSettingsRef = useRef<PaymentSettings>(paymentSettings);
  useEffect(() => {
    paymentSettingsRef.current = paymentSettings;
  }, [paymentSettings]);
  const lastMetaRefreshAtRef = useRef<number>(0);
  const [invoiceOrder, setInvoiceOrder] = useState<GroupedOrder | null>(null);
  const [priceSettingsOpen, setPriceSettingsOpen] = useState(false);
  const [hasStaticQris, setHasStaticQris] = useState(false);
  const [publicInvoiceParam, setPublicInvoiceParam] = useState<string | null>(
    () => {
      const params = new URLSearchParams(window.location.search);
      return params.get('i') ?? params.get('invoice');
    }
  );

  useEffect(() => {
    let cancelled = false;
    probeStaticQrisUrl().then((url) => {
      if (!cancelled) setHasStaticQris(Boolean(url));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const attemptAutoConnect = useCallback(async (restoredUser: User) => {
    if (getAccessToken()) return;
    if (autoConnectAttemptedUidRef.current === restoredUser.uid) return;
    autoConnectAttemptedUidRef.current = restoredUser.uid;

    setIsAutoConnecting(true);
    setAutoConnectBlockedPopup(false);
    try {
      const res = await trySilentSheetsReconnect(
        restoredUser.email ?? undefined
      );
      if (res.accessToken) {
        setAccessToken(res.accessToken);
        setAutoConnectBlockedPopup(false);
      } else if (res.blockedByPopup) {
        setAutoConnectBlockedPopup(true);
      }
    } finally {
      setIsAutoConnecting(false);
    }
  }, []);

  // Auth listener with admin allowlist enforcement and tab refresh session retention
  useEffect(() => {
    const unsubscribe = initAuth(
      async (authedUser, token) => {
        if (!isAuthorizedAdminEmail(authedUser.email)) {
          await logout();
          clearTabSnapshot();
          userEmailRef.current = null;
          autoConnectAttemptedUidRef.current = null;
          setUser(null);
          setAccessToken(null);
          setOrderRows([]);
          setGroupedOrders([]);
          setPriceSheetData(null);
          setBookkeepingBundle(EMPTY_BOOKKEEPING_BUNDLE);
          setLastSyncAt(null);
          setAuthNotice(
            `Akses ditolak: akun ${authedUser.email ?? ''} tidak terdaftar sebagai admin SippinSlow.`
          );
          setIsAuthChecking(false);
          return;
        }
        userEmailRef.current = authedUser.email ?? null;
        setUser(authedUser);
        setAccessToken(token);
        setAutoConnectBlockedPopup(false);
        setAuthNotice(null);
        setIsAuthChecking(false);
      },
      async (restoredUser) => {
        if (!isAuthorizedAdminEmail(restoredUser.email)) {
          await logout();
          clearTabSnapshot();
          userEmailRef.current = null;
          autoConnectAttemptedUidRef.current = null;
          setUser(null);
          setAccessToken(null);
          setOrderRows([]);
          setGroupedOrders([]);
          setPriceSheetData(null);
          setBookkeepingBundle(EMPTY_BOOKKEEPING_BUNDLE);
          setLastSyncAt(null);
          setAuthNotice(
            `Akses ditolak: akun ${restoredUser.email ?? ''} tidak terdaftar sebagai admin SippinSlow.`
          );
          setIsAuthChecking(false);
          return;
        }
        userEmailRef.current = restoredUser.email ?? null;
        setUser(restoredUser);
        setAccessToken(null);
        setAuthNotice(null);
        const snapshot = loadTabSnapshot();
        if (snapshot) {
          setOrderRows(snapshot.orderRows);
          setGroupedOrders(snapshot.groupedOrders);
          setPriceSheetData(snapshot.priceSheetData);
          if (snapshot.bookkeepingBundle) {
            setBookkeepingBundle(snapshot.bookkeepingBundle);
          }
          if (snapshot.paymentSettings) {
            setPaymentSettings(snapshot.paymentSettings);
          }
          setLastSyncAt(
            snapshot.lastSyncIso ? new Date(snapshot.lastSyncIso) : null
          );
        }
        setIsAuthChecking(false);
        void attemptAutoConnect(restoredUser);
      },
      () => {
        clearTabSnapshot();
        userEmailRef.current = null;
        autoConnectAttemptedUidRef.current = null;
        setUser(null);
        setAccessToken(null);
        setIsAutoConnecting(false);
        setAutoConnectBlockedPopup(false);
        setOrderRows([]);
        setGroupedOrders([]);
        setPriceSheetData(null);
        setBookkeepingBundle(EMPTY_BOOKKEEPING_BUNDLE);
        setLastSyncAt(null);
        setIsAuthChecking(false);
      }
    );
    return unsubscribe;
  }, [attemptAutoConnect]);

  const bookkeepingConnRef = useRef<BookkeepingConnection | null>(
    bookkeepingConnection
  );
  useEffect(() => {
    bookkeepingConnRef.current = bookkeepingConnection;
  }, [bookkeepingConnection]);

  const saveBookkeepingConnection = useCallback(
    (conn: BookkeepingConnection | null) => {
      bookkeepingConnRef.current = conn;
      setBookkeepingConnection(conn);
      if (conn) {
        localStorage.setItem(STORAGE_BOOKKEEPING_KEY, JSON.stringify(conn));
      } else {
        localStorage.removeItem(STORAGE_BOOKKEEPING_KEY);
      }
    },
    []
  );

  const syncFromLiveSheet = useCallback(
    async (
      conn: SheetConnection,
      token: string,
      silent = false,
      isRetryAfter401 = false
    ) => {
      if (!silent) {
        setIsSyncing(true);
        setIsLoadingData(true);
      }
      setSyncError(null);
      try {
        let activeConn = conn;
        let storeSettingsTab = findStoreSettingsTab(activeConn);
        const shouldRefreshMeta =
          !silent ||
          (!storeSettingsTab &&
            Date.now() - lastMetaRefreshAtRef.current > 60_000);

        if (shouldRefreshMeta) {
          try {
            const freshMeta = await fetchSpreadsheetMetadata(
              token,
              conn.spreadsheetId,
              conn.sheetName,
              conn.sheetId
            );
            lastMetaRefreshAtRef.current = Date.now();
            const prevKey = activeConn.availableSheets
              .map((s) => `${s.sheetId}:${s.title}`)
              .join('|');
            const nextKey = freshMeta.availableSheets
              .map((s) => `${s.sheetId}:${s.title}`)
              .join('|');
            if (
              prevKey !== nextKey ||
              freshMeta.spreadsheetTitle !== activeConn.spreadsheetTitle
            ) {
              skipEffectSyncRef.current = true;
              setSheetConnection(freshMeta);
              localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(freshMeta));
            }
            activeConn = freshMeta;
            storeSettingsTab = findStoreSettingsTab(activeConn);
          } catch (metaErr) {
            if (metaErr instanceof SheetsApiError && metaErr.status === 401) {
              throw metaErr;
            }
          }
        }

        const priceTab = findPriceSheetTab(activeConn);
        let activeBkConn = bookkeepingConnRef.current;

        if (!activeBkConn && hasAnyBookkeepingTab(activeConn.availableSheets)) {
          const detected = detectBookkeepingTabsInSheets(
            activeConn.availableSheets
          );
          activeBkConn = {
            mode: 'same_sheet',
            spreadsheetId: activeConn.spreadsheetId,
            spreadsheetTitle: activeConn.spreadsheetTitle,
            availableSheets: activeConn.availableSheets,
            tabs: {
              finance: detected.finance ?? DEFAULT_BOOKKEEPING_TABS.finance,
              stock: detected.stock ?? DEFAULT_BOOKKEEPING_TABS.stock,
              stockLog: detected.stockLog ?? DEFAULT_BOOKKEEPING_TABS.stockLog,
              admin: detected.admin ?? DEFAULT_BOOKKEEPING_TABS.admin,
            },
          };
          saveBookkeepingConnection(activeBkConn);
        }

        const [values, priceData, bkRes, syncedStoreSettings] =
          await Promise.all([
            readSheetValues(
              token,
              activeConn.spreadsheetId,
              activeConn.sheetName
            ),
            priceTab
              ? readPriceSheet(token, activeConn.spreadsheetId, priceTab).catch(
                  () => null
                )
              : Promise.resolve(null),
            activeBkConn
              ? readBookkeepingBundle(token, activeBkConn).catch(() => null)
              : Promise.resolve(null),
            storeSettingsTab
              ? readStoreSettingsSheet(
                  token,
                  activeConn.spreadsheetId,
                  storeSettingsTab
                ).catch(() => null)
              : Promise.resolve(null),
          ]);
        const parsed = parseSheetValues(values);
        const syncedAt = new Date();
        const nextBkBundle = bkRes?.bundle ?? EMPTY_BOOKKEEPING_BUNDLE;

        if (bkRes?.refreshedConnection) {
          saveBookkeepingConnection(bkRes.refreshedConnection);
        }

        if (syncedStoreSettings) {
          setPaymentSettings(syncedStoreSettings);
          savePaymentSettings(syncedStoreSettings);
        }

        setOrderRows(parsed.orderRows);
        setGroupedOrders(parsed.groupedOrders);
        setPriceSheetData(priceData);
        if (activeBkConn) {
          setBookkeepingBundle(nextBkBundle);
        }
        setLastSyncAt(syncedAt);
        saveTabSnapshot({
          orderRows: parsed.orderRows,
          groupedOrders: parsed.groupedOrders,
          priceSheetData: priceData,
          bookkeepingBundle: activeBkConn ? nextBkBundle : null,
          paymentSettings: syncedStoreSettings ?? paymentSettingsRef.current,
          lastSyncIso: syncedAt.toISOString(),
        });
      } catch (err) {
        if (err instanceof SheetsApiError && err.status === 401) {
          clearAccessToken();
          if (!isRetryAfter401) {
            const silentRes = await trySilentSheetsReconnect(
              userEmailRef.current ?? undefined
            );
            if (silentRes.accessToken) {
              skipEffectSyncRef.current = true;
              setAccessToken(silentRes.accessToken);
              await syncFromLiveSheet(conn, silentRes.accessToken, silent, true);
              return;
            }
          }
          setAccessToken(null);
          setSyncError(
            'Sesi akses Google Sheets berakhir. Klik Aktifkan Sinkronisasi untuk melanjutkan sinkronisasi real-time.'
          );
        } else {
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Gagal menyinkronkan dengan Google Sheets.'
          );
        }
      } finally {
        setIsSyncing(false);
        setIsLoadingData(false);
      }
    },
    [saveBookkeepingConnection]
  );

  const syncBookkeepingOnly = useCallback(
    async (conn: BookkeepingConnection, token: string) => {
      const res = await readBookkeepingBundle(token, conn);
      saveBookkeepingConnection(res.refreshedConnection);
      setBookkeepingBundle(res.bundle);
      setLastSyncAt(new Date());
      saveTabSnapshot({
        orderRows,
        groupedOrders,
        priceSheetData,
        bookkeepingBundle: res.bundle,
        paymentSettings: paymentSettingsRef.current,
        lastSyncIso: new Date().toISOString(),
      });
    },
    [saveBookkeepingConnection, orderRows, groupedOrders, priceSheetData]
  );

  const autoLoadInFlightRef = useRef(false);
  const skipEffectSyncRef = useRef(false);

  const autoLoadDefaultSheet = useCallback(
    async (token: string): Promise<boolean> => {
      const defaultId = extractSpreadsheetId(DEFAULT_SPREADSHEET_INPUT);
      if (!defaultId) return false;
      if (autoLoadInFlightRef.current) return true;

      autoLoadInFlightRef.current = true;
      setIsLoadingData(true);
      setSyncError(null);
      try {
        const defaultGid = extractSpreadsheetGid(DEFAULT_SPREADSHEET_INPUT);
        const conn = await fetchSpreadsheetMetadata(
          token,
          defaultId,
          DEFAULT_SHEET_TAB || undefined,
          defaultGid
        );
        skipEffectSyncRef.current = true;
        setSheetConnection(conn);
        localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(conn));
        await syncFromLiveSheet(conn, token);
        return true;
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? `Gagal memuat spreadsheet default secara otomatis: ${err.message}`
            : 'Gagal memuat spreadsheet default secara otomatis.'
        );
        setIsLoadingData(false);
        return false;
      } finally {
        autoLoadInFlightRef.current = false;
      }
    },
    [syncFromLiveSheet]
  );

  // Trigger sync when both token and sheetConnection exist, or auto-load default sheet
  useEffect(() => {
    if (!accessToken) return;
    if (skipEffectSyncRef.current) {
      skipEffectSyncRef.current = false;
      return;
    }
    if (sheetConnection) {
      syncFromLiveSheet(sheetConnection, accessToken);
    } else if (extractSpreadsheetId(DEFAULT_SPREADSHEET_INPUT)) {
      autoLoadDefaultSheet(accessToken);
    }
  }, [accessToken, sheetConnection, syncFromLiveSheet, autoLoadDefaultSheet]);

  // Real-time polling interval when connected (with proactive silent token renewal)
  useEffect(() => {
    if (!accessToken || !sheetConnection || pollSeconds <= 0) return;
    const timer = window.setInterval(async () => {
      let currentToken = getAccessToken();
      if (!currentToken) return;
      if (isAccessTokenExpiringSoon()) {
        const refreshed = await trySilentSheetsReconnect(
          userEmailRef.current ?? undefined
        );
        if (refreshed.accessToken) {
          skipEffectSyncRef.current = true;
          setAccessToken(refreshed.accessToken);
          currentToken = refreshed.accessToken;
        }
      }
      await syncFromLiveSheet(sheetConnection, currentToken, true);
    }, pollSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [accessToken, sheetConnection, pollSeconds, syncFromLiveSheet]);

  const handleToggleKeepSignedIn = (checked: boolean) => {
    setKeepSignedIn(checked);
    try {
      localStorage.setItem(STORAGE_KEEP_SIGNED_IN_KEY, String(checked));
    } catch {
      // Ignore storage error
    }
  };

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setSyncError(null);
    try {
      const result = await googleSignIn({ keepSignedIn });
      if (!isAuthorizedAdminEmail(result.user.email)) {
        await logout();
        clearTabSnapshot();
        setUser(null);
        setAccessToken(null);
        setOrderRows([]);
        setGroupedOrders([]);
        setPriceSheetData(null);
        setBookkeepingBundle(EMPTY_BOOKKEEPING_BUNDLE);
        setLastSyncAt(null);
        setAuthNotice(
          `Akses ditolak: akun ${result.user.email ?? ''} tidak terdaftar sebagai admin SippinSlow.`
        );
        return;
      }

      skipEffectSyncRef.current = true;
      setUser(result.user);
      setAccessToken(result.accessToken);
      if (sheetConnection) {
        await syncFromLiveSheet(sheetConnection, result.accessToken);
      } else {
        const loadedDefault = await autoLoadDefaultSheet(result.accessToken);
        if (!loadedDefault) {
          setSheetSetupOpen(true);
        }
      }
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan pop-up diizinkan.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const ensureSheetsAccessToken = async (): Promise<string> => {
    const existing = getAccessToken();
    if (existing && !isAccessTokenExpiringSoon(60_000)) return existing;

    setIsSigningIn(true);
    setAuthNotice(null);
    setSyncError(null);
    try {
      const reconnected = await reconnectSheetsWithGesture(
        user?.email ?? undefined
      );
      if (reconnected.user && !isAuthorizedAdminEmail(reconnected.user.email)) {
        await logout();
        clearTabSnapshot();
        userEmailRef.current = null;
        autoConnectAttemptedUidRef.current = null;
        setUser(null);
        setAccessToken(null);
        setOrderRows([]);
        setGroupedOrders([]);
        setPriceSheetData(null);
        setBookkeepingBundle(EMPTY_BOOKKEEPING_BUNDLE);
        setLastSyncAt(null);
        throw new Error(
          `Akses ditolak: akun ${reconnected.user.email ?? ''} tidak terdaftar sebagai admin SippinSlow.`
        );
      }
      if (reconnected.user) {
        userEmailRef.current = reconnected.user.email ?? null;
        setUser(reconnected.user);
      }
      setAccessToken(reconnected.accessToken);
      setAutoConnectBlockedPopup(false);
      return reconnected.accessToken;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleReconnectSheets = async () => {
    setSyncError(null);
    setAuthNotice(null);
    try {
      skipEffectSyncRef.current = true;
      const token = await ensureSheetsAccessToken();
      if (sheetConnection) {
        await syncFromLiveSheet(sheetConnection, token);
      } else {
        const loadedDefault = await autoLoadDefaultSheet(token);
        if (!loadedDefault) {
          setSheetSetupOpen(true);
        }
      }
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal mengaktifkan sinkronisasi Google Sheets. Pastikan pop-up diizinkan.'
      );
    }
  };

  const handleSignOut = async () => {
    await logout();
    clearTabSnapshot();
    userEmailRef.current = null;
    autoConnectAttemptedUidRef.current = null;
    setUser(null);
    setAccessToken(null);
    setIsAutoConnecting(false);
    setAutoConnectBlockedPopup(false);
    setOrderRows([]);
    setGroupedOrders([]);
    setPriceSheetData(null);
    setBookkeepingBundle(EMPTY_BOOKKEEPING_BUNDLE);
    setLastSyncAt(null);
    setSyncError(null);
  };

  const handleConnectSheet = (conn: SheetConnection) => {
    skipEffectSyncRef.current = true;
    setSheetConnection(conn);
    localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(conn));
    if (accessToken) {
      syncFromLiveSheet(conn, accessToken);
    }
  };

  const handleCreateNewSheet = async (title: string, seedCsvText?: string) => {
    if (!accessToken) {
      throw new Error('Silakan masuk dengan Google terlebih dahulu.');
    }
    const seedRows: (string | number)[][] = [];
    if (seedCsvText) {
      const parsedCsv = parseCsv(seedCsvText);
      const startIdx =
        parsedCsv[0]?.[0]?.trim().toLowerCase() === 'id' ? 1 : 0;
      for (let i = startIdx; i < parsedCsv.length; i++) {
        const r = parsedCsv[i];
        seedRows.push([
          Number(r[0]) || r[0] || '',
          r[1] ?? '',
          r[2] ?? '',
          Number(r[3]) || 0,
          r[4] ?? '',
          r[5] ?? '',
          r[6] ?? '',
          r[7] ?? '',
          r[8] ?? '',
          r[9] ?? '',
        ]);
      }
    }
    const created = await createSippinSlowSpreadsheet(
      accessToken,
      title,
      seedRows
    );
    handleConnectSheet(created);
  };

  const handleSwitchTab = async (tabTitle: string) => {
    if (!sheetConnection || !accessToken) return;
    const updatedMeta = await fetchSpreadsheetMetadata(
      accessToken,
      sheetConnection.spreadsheetId,
      tabTitle
    );
    handleConnectSheet(updatedMeta);
  };

  // Derived data
  const nextOrderId = useMemo(() => {
    if (groupedOrders.length === 0) return 1;
    return Math.max(...groupedOrders.map((o) => o.id)) + 1;
  }, [groupedOrders]);

  const menuCatalog = useMemo(
    () => buildMenuCatalog(groupedOrders),
    [groupedOrders]
  );

  const effectiveMenuPrices = useMemo(() => {
    const merged: MenuPriceMap = { ...menuPrices };
    if (priceSheetData) {
      for (const item of priceSheetData.items) {
        const key = item.nama_item.trim().toUpperCase();
        if (key && item.harga > 0) {
          merged[key] = item.harga;
        }
      }
    }
    return merged;
  }, [menuPrices, priceSheetData]);

  const activeOrderMenuCatalog = useMemo(() => {
    if (!priceSheetData || priceSheetData.items.length === 0) {
      return menuCatalog;
    }

    const orderCountMap = new Map<string, number>();
    for (const m of menuCatalog) {
      orderCountMap.set(m.name.toUpperCase(), m.count);
    }

    const inactiveSet = new Set<string>();
    const activeFromSheet: Array<{ name: string; count: number }> = [];
    const seen = new Set<string>();

    for (const item of priceSheetData.items) {
      const upper = item.nama_item.trim().toUpperCase();
      if (!upper) continue;
      if (!item.isActive) {
        inactiveSet.add(upper);
        continue;
      }
      if (!seen.has(upper)) {
        seen.add(upper);
        activeFromSheet.push({
          name: upper,
          count: orderCountMap.get(upper) ?? 0,
        });
      }
    }

    const extraFromOrders = menuCatalog.filter(
      (m) => !seen.has(m.name.toUpperCase()) && !inactiveSet.has(m.name.toUpperCase())
    );

    return [...activeFromSheet, ...extraFromOrders];
  }, [menuCatalog, priceSheetData]);

  const customerDirectory = useMemo(
    () => buildCustomerDirectory(groupedOrders),
    [groupedOrders]
  );

  const availableDates = useMemo(() => {
    const dates = new Set<string>();
    for (const o of groupedOrders) {
      if (o.dateIso) dates.add(o.dateIso);
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [groupedOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupedOrders.filter((order) => {
      if (orderFilter === 'deleted') {
        if (!order.isDeleted) return false;
      } else {
        if (order.isDeleted) return false;
        if (orderFilter === 'delivery' && order.delivery !== 'Delivery')
          return false;
        if (orderFilter === 'pickup' && order.delivery === 'Delivery')
          return false;
      }

      if (dateFilter !== 'ALL' && order.dateIso !== dateFilter) {
        return false;
      }

      if (!q) return true;
      return (
        String(order.id).includes(q) ||
        order.customer.toLowerCase().includes(q) ||
        order.alamat.toLowerCase().includes(q) ||
        order.nomor_whatsapp.toLowerCase().includes(q) ||
        order.notes.toLowerCase().includes(q) ||
        order.items.some((i) => i.nama_item.toLowerCase().includes(q))
      );
    });
  }, [groupedOrders, orderFilter, searchQuery, dateFilter]);

  const summaryMetrics = useMemo(() => {
    const active = groupedOrders.filter((o) => !o.isDeleted);
    const deliveryOrders = active.filter((o) => o.delivery === 'Delivery').length;
    const totalBottles = active.reduce((sum, o) => sum + o.totalDrinksQty, 0);
    const totalFee = active.reduce((sum, o) => sum + o.deliveryFee, 0);
    return {
      activeCount: active.length,
      deliveryCount: deliveryOrders,
      pickupCount: active.length - deliveryOrders,
      totalBottles,
      totalFee,
    };
  }, [groupedOrders]);

  // Mutation handlers (all wrapped in ConfirmActionModal!)
  const handleSubmitOrderDraft = (draft: OrderDraft) => {
    if (!sheetConnection) {
      setSheetSetupOpen(true);
      return;
    }

    const isEditing = Boolean(editingOrder && draft.id !== undefined);
    const targetId = isEditing ? (draft.id as number) : nextOrderId;
    const newRows = buildRowsFromDraft(targetId, draft);

    const detailLines = [
      `Order ID: #${targetId} · ${draft.tanggal}`,
      `Customer: ${draft.customer} (${draft.delivery})`,
      ...draft.items.map((i) => `• ${i.nama_item} x${i.qty}`),
      ...(draft.deliveryFee > 0
        ? [`• DELIVERY FEE @1: ${formatRupiah(draft.deliveryFee)}`]
        : []),
      ...(draft.notes ? [`Catatan: ${draft.notes}`] : []),
    ];

    setPendingConfirm({
      title: isEditing
        ? `Perbarui Order #${targetId}?`
        : `Simpan Order Baru #${targetId}?`,
      description: `Perubahan ini akan langsung ditulis ke Google Sheets "${sheetConnection.spreadsheetTitle}" (tab "${sheetConnection.sheetName}").`,
      confirmLabel: isEditing ? 'Ya, Perbarui Order' : 'Ya, Simpan Order',
      variant: 'primary',
      details: detailLines,
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        if (isEditing && editingOrder) {
          await updateOrderInSheet(
            token,
            sheetConnection.spreadsheetId,
            sheetConnection.sheetName,
            sheetConnection.sheetId,
            editingOrder.rowNumbers,
            newRows
          );
        } else {
          await appendOrderRows(
            token,
            sheetConnection.spreadsheetId,
            sheetConnection.sheetName,
            newRows
          );
        }
        await syncFromLiveSheet(sheetConnection, token);
        setOrderModalOpen(false);
        setEditingOrder(null);
      },
    });
  };

  const handleToggleDeleteOrder = (order: GroupedOrder) => {
    if (!sheetConnection) {
      setSheetSetupOpen(true);
      return;
    }

    const nextDeleted = !order.isDeleted;

    setPendingConfirm({
      title: nextDeleted
        ? `Tandai Order #${order.id} sebagai Dihapus?`
        : `Pulihkan Order #${order.id}?`,
      description: `Kolom isDeleted pada ${order.rowNumbers.length} baris di Google Sheets "${sheetConnection.spreadsheetTitle}" akan diubah menjadi ${nextDeleted ? '"1"' : 'kosong'}.`,
      confirmLabel: nextDeleted ? 'Ya, Hapus Order' : 'Ya, Pulihkan Order',
      variant: nextDeleted ? 'danger' : 'primary',
      details: [
        `Customer: ${order.customer}`,
        `Tanggal: ${order.tanggal}`,
        `Baris terdampak: ${order.rowNumbers.join(', ')}`,
        ...order.items.map((i) => `• ${i.nama_item} x${i.qty}`),
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await setOrderDeletedStatus(
          token,
          sheetConnection.spreadsheetId,
          sheetConnection.sheetName,
          order.rowNumbers,
          nextDeleted
        );
        await syncFromLiveSheet(sheetConnection, token);
      },
    });
  };

  const handleCopyCaptionWithLink = async (order: GroupedOrder) => {
    const skipQrisInUrl =
      hasStaticQris || (paymentSettings.preferStaticQris ?? true);
    const payload = buildInvoicePayloadFromOrder(
      order,
      effectiveMenuPrices,
      paymentSettings,
      { includeQris: !skipQrisInUrl }
    );
    const url = buildInvoiceShareUrl(payload);
    const caption = buildInvoiceCaption(payload, url);
    await navigator.clipboard.writeText(caption);
    setCopiedOrderId(order.id);
    setTimeout(() => setCopiedOrderId(null), 2000);
  };

  const handleUpdateDefaultPrice = (itemName: string, price: number) => {
    setMenuPrices((prev) => {
      const next = { ...prev, [itemName.toUpperCase()]: price };
      saveMenuPrices(next);
      return next;
    });
  };

  const handleSavePriceSettings = async (
    prices: MenuPriceMap,
    settings: PaymentSettings
  ) => {
    setMenuPrices(prices);
    saveMenuPrices(prices);

    if (!sheetConnection) {
      setPaymentSettings(settings);
      savePaymentSettings(settings);
      return;
    }

    const token = await ensureSheetsAccessToken();
    let workingConn = sheetConnection;
    let storeTab = findStoreSettingsTab(workingConn);

    if (!storeTab) {
      const freshMeta = await fetchSpreadsheetMetadata(
        token,
        workingConn.spreadsheetId,
        workingConn.sheetName,
        workingConn.sheetId
      );
      workingConn = freshMeta;
      storeTab = findStoreSettingsTab(workingConn);

      if (!storeTab) {
        const createdTab = await createStoreSettingsTab(
          token,
          workingConn.spreadsheetId
        );
        storeTab = createdTab;
        const alreadyListed = workingConn.availableSheets.some(
          (s) =>
            s.title === createdTab.title || s.sheetId === createdTab.sheetId
        );
        if (!alreadyListed) {
          workingConn = {
            ...workingConn,
            availableSheets: [...workingConn.availableSheets, createdTab],
          };
        }
      }

      skipEffectSyncRef.current = true;
      setSheetConnection(workingConn);
      localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(workingConn));
    }

    await saveStoreSettingsSheet(
      token,
      workingConn.spreadsheetId,
      storeTab.title,
      settings
    );

    setPaymentSettings(settings);
    savePaymentSettings(settings);
    await syncFromLiveSheet(workingConn, token, true);
  };

  const handleCreatePriceSheetTab = () => {
    if (!sheetConnection) {
      setSheetSetupOpen(true);
      return;
    }

    setPendingConfirm({
      title: 'Buat Tab "harga" di Google Sheets?',
      description: `Akan menambahkan lembar kerja baru bernama "harga" pada spreadsheet "${sheetConnection.spreadsheetTitle}" dengan kolom nama_item, harga, hpp, aktif.`,
      confirmLabel: 'Ya, Buat Tab "harga"',
      variant: 'primary',
      details: ['Kolom awal: nama_item | harga | hpp | aktif'],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        const newTab = await createPriceSheetTab(
          token,
          sheetConnection.spreadsheetId
        );
        const updatedConn: SheetConnection = {
          ...sheetConnection,
          availableSheets: [...sheetConnection.availableSheets, newTab],
        };
        setSheetConnection(updatedConn);
        localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(updatedConn));
        await syncFromLiveSheet(updatedConn, token);
      },
    });
  };

  const handleAddPriceItem = (draft: PriceItemDraft) => {
    if (!sheetConnection || !priceSheetData) return;

    setPendingConfirm({
      title: `Tambah Item "${draft.nama_item}"?`,
      description: `Baris baru akan ditambahkan ke tab "${priceSheetData.schema.sheetName}" di Google Sheets "${sheetConnection.spreadsheetTitle}".`,
      confirmLabel: 'Ya, Tambahkan Item',
      variant: 'primary',
      details: [
        `Nama Item: ${draft.nama_item}`,
        `Harga Jual: ${formatRupiah(draft.harga)}`,
        `HPP: ${formatRupiah(draft.hpp)}`,
        `Status: ${draft.isActive ? 'Aktif' : 'Nonaktif'}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await appendPriceRow(
          token,
          sheetConnection.spreadsheetId,
          priceSheetData.schema,
          draft
        );
        await syncFromLiveSheet(sheetConnection, token);
      },
    });
  };

  const handleUpdatePriceItem = (
    item: PriceSheetItem,
    draft: PriceItemDraft
  ) => {
    if (!sheetConnection || !priceSheetData) return;

    setPendingConfirm({
      title: `Perbarui "${item.nama_item}"?`,
      description: `Baris ke-${item.rowNumber} pada tab "${priceSheetData.schema.sheetName}" di Google Sheets "${sheetConnection.spreadsheetTitle}" akan diperbarui.`,
      confirmLabel: 'Ya, Simpan Perubahan',
      variant: 'primary',
      details: [
        `Nama Item: ${draft.nama_item}`,
        `Harga Jual: ${formatRupiah(draft.harga)}`,
        `HPP: ${formatRupiah(draft.hpp)}`,
        `Status: ${draft.isActive ? 'Aktif' : 'Nonaktif'}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await updatePriceRow(
          token,
          sheetConnection.spreadsheetId,
          priceSheetData.schema,
          item.rowNumber,
          draft
        );
        await syncFromLiveSheet(sheetConnection, token);
      },
    });
  };

  const handleTogglePriceItemActive = (item: PriceSheetItem) => {
    if (!sheetConnection || !priceSheetData) return;
    const nextActive = !item.isActive;

    setPendingConfirm({
      title: nextActive
        ? `Aktifkan "${item.nama_item}"?`
        : `Nonaktifkan "${item.nama_item}"?`,
      description: `Status item pada baris ke-${item.rowNumber} di tab "${priceSheetData.schema.sheetName}" akan diubah menjadi ${nextActive ? 'Aktif' : 'Nonaktif'}.`,
      confirmLabel: nextActive ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
      variant: nextActive ? 'primary' : 'danger',
      details: [
        `Item: ${item.nama_item}`,
        `Harga: ${formatRupiah(item.harga)} · HPP: ${formatRupiah(item.hpp)}`,
        nextActive
          ? 'Item akan muncul kembali di daftar pilih menu Catat Order.'
          : 'Item akan disembunyikan dari daftar pilih menu Catat Order.',
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await setPriceItemActiveStatus(
          token,
          sheetConnection.spreadsheetId,
          priceSheetData.schema,
          item.rowNumber,
          nextActive
        );
        await syncFromLiveSheet(sheetConnection, token);
      },
    });
  };

  const handleDeletePriceItem = (item: PriceSheetItem) => {
    if (!sheetConnection || !priceSheetData) return;

    setPendingConfirm({
      title: `Hapus "${item.nama_item}" dari Sheet Harga?`,
      description: `Baris ke-${item.rowNumber} akan dihapus permanen dari tab "${priceSheetData.schema.sheetName}" di Google Sheets "${sheetConnection.spreadsheetTitle}".`,
      confirmLabel: 'Ya, Hapus Item',
      variant: 'danger',
      details: [
        `Baris: ${item.rowNumber}`,
        `Nama Item: ${item.nama_item}`,
        `Harga: ${formatRupiah(item.harga)} · HPP: ${formatRupiah(item.hpp)}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await deletePriceRow(
          token,
          sheetConnection.spreadsheetId,
          priceSheetData.schema.sheetId,
          item.rowNumber
        );
        await syncFromLiveSheet(sheetConnection, token);
      },
    });
  };

  const handleInitBookkeepingInCurrentSheet = async () => {
    if (!sheetConnection) {
      setSheetSetupOpen(true);
      return;
    }
    const token = await ensureSheetsAccessToken();
    const freshMeta = await fetchSpreadsheetMetadata(
      token,
      sheetConnection.spreadsheetId,
      sheetConnection.sheetName
    );
    const bkConn = await ensureBookkeepingTabsInSpreadsheet(
      token,
      freshMeta.spreadsheetId,
      freshMeta.spreadsheetTitle,
      freshMeta.availableSheets,
      'same_sheet'
    );
    const updatedOrderConn: SheetConnection = {
      ...freshMeta,
      availableSheets: bkConn.availableSheets,
    };
    setSheetConnection(updatedOrderConn);
    localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(updatedOrderConn));
    saveBookkeepingConnection(bkConn);
    await syncBookkeepingOnly(bkConn, token);
  };

  const handleCreateSeparateBookkeepingSpreadsheet = async (title: string) => {
    const token = await ensureSheetsAccessToken();
    const bkConn = await createSeparateBookkeepingSpreadsheet(token, title);
    saveBookkeepingConnection(bkConn);
    await syncBookkeepingOnly(bkConn, token);
  };

  const handleConnectExistingBookkeeping = async (spreadsheetId: string) => {
    const token = await ensureSheetsAccessToken();
    const meta = await fetchSpreadsheetMetadata(token, spreadsheetId);
    const detected = detectBookkeepingTabsInSheets(meta.availableSheets);
    const bkConn = await ensureBookkeepingTabsInSpreadsheet(
      token,
      meta.spreadsheetId,
      meta.spreadsheetTitle,
      meta.availableSheets,
      'separate_spreadsheet',
      {
        finance: detected.finance ?? DEFAULT_BOOKKEEPING_TABS.finance,
        stock: detected.stock ?? DEFAULT_BOOKKEEPING_TABS.stock,
        stockLog: detected.stockLog ?? DEFAULT_BOOKKEEPING_TABS.stockLog,
        admin: detected.admin ?? DEFAULT_BOOKKEEPING_TABS.admin,
      }
    );
    saveBookkeepingConnection(bkConn);
    await syncBookkeepingOnly(bkConn, token);
  };

  const handleAddFinanceEntries = (drafts: FinanceDraft[]) => {
    const bkConn = bookkeepingConnection;
    const fin = bookkeepingBundle.finance;
    if (!bkConn || !fin || drafts.length === 0) return;
    const nextId =
      fin.entries.length > 0
        ? Math.max(...fin.entries.map((e) => e.id)) + 1
        : 1;
    const totalNom = drafts.reduce((s, d) => s + d.nominal, 0);

    setPendingConfirm({
      title:
        drafts.length === 1
          ? `Simpan Transaksi ${drafts[0].tipe}: ${drafts[0].deskripsi}?`
          : `Simpan ${drafts.length} Transaksi ke Buku Kas?`,
      description: `Data akan ditulis ke tab "${fin.sheetName}" pada spreadsheet "${bkConn.spreadsheetTitle}".`,
      confirmLabel: 'Ya, Simpan ke Buku Kas',
      variant: 'primary',
      details: [
        ...drafts
          .slice(0, 6)
          .map((d) => `• [${d.tipe}] ${d.deskripsi} — ${formatRupiah(d.nominal)}`),
        ...(drafts.length > 6
          ? [`• ...dan ${drafts.length - 6} transaksi lainnya`]
          : []),
        `Total Nominal: ${formatRupiah(totalNom)}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await appendFinanceRows(
          token,
          bkConn.spreadsheetId,
          fin.sheetName,
          nextId,
          drafts
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleUpdateFinanceEntry = (
    entry: FinanceEntry,
    draft: FinanceDraft
  ) => {
    const bkConn = bookkeepingConnection;
    const fin = bookkeepingBundle.finance;
    if (!bkConn || !fin) return;

    setPendingConfirm({
      title: `Perbarui Transaksi #${entry.id}?`,
      description: `Baris ke-${entry.rowNumber} di tab "${fin.sheetName}" akan diperbarui.`,
      confirmLabel: 'Ya, Perbarui',
      variant: 'primary',
      details: [
        `Tipe: ${draft.tipe} · Kategori: ${draft.kategori}`,
        `Deskripsi: ${draft.deskripsi}`,
        `Nominal: ${formatRupiah(draft.nominal)}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await updateFinanceRow(
          token,
          bkConn.spreadsheetId,
          fin.sheetName,
          entry.rowNumber,
          entry.id,
          draft
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleDeleteFinanceEntry = (entry: FinanceEntry) => {
    const bkConn = bookkeepingConnection;
    const fin = bookkeepingBundle.finance;
    if (!bkConn || !fin) return;

    setPendingConfirm({
      title: `Hapus Transaksi #${entry.id}?`,
      description: `Baris ke-${entry.rowNumber} akan dihapus permanen dari tab "${fin.sheetName}".`,
      confirmLabel: 'Ya, Hapus Transaksi',
      variant: 'danger',
      details: [
        `${entry.tanggal} · [${entry.tipe}] ${entry.kategori}`,
        `${entry.deskripsi} — ${formatRupiah(entry.nominal)}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await deleteBookkeepingRow(
          token,
          bkConn.spreadsheetId,
          fin.sheetId,
          entry.rowNumber
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleAddStockItems = (drafts: StockDraft[]) => {
    const bkConn = bookkeepingConnection;
    const stock = bookkeepingBundle.stock;
    if (!bkConn || !stock || drafts.length === 0) return;
    const nextId =
      stock.items.length > 0
        ? Math.max(...stock.items.map((i) => i.id)) + 1
        : 1;

    setPendingConfirm({
      title:
        drafts.length === 1
          ? `Tambah Item Stok "${drafts[0].nama_item}"?`
          : `Tambahkan ${drafts.length} Item Stok Awal?`,
      description: `Data stok akan ditambahkan ke tab "${stock.sheetName}" di "${bkConn.spreadsheetTitle}".`,
      confirmLabel: 'Ya, Tambahkan Stok',
      variant: 'primary',
      details: drafts
        .slice(0, 7)
        .map(
          (d) =>
            `• ${d.nama_item} (${d.stok_saat_ini} ${d.satuan}, min ${d.stok_minimum})`
        ),
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await appendStockRows(
          token,
          bkConn.spreadsheetId,
          stock.sheetName,
          nextId,
          drafts
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleUpdateStockItem = (item: StockItem, draft: StockDraft) => {
    const bkConn = bookkeepingConnection;
    const stock = bookkeepingBundle.stock;
    if (!bkConn || !stock) return;

    setPendingConfirm({
      title: `Perbarui Stok "${item.nama_item}"?`,
      description: `Baris ke-${item.rowNumber} di tab "${stock.sheetName}" akan diperbarui.`,
      confirmLabel: 'Ya, Simpan Stok',
      variant: 'primary',
      details: [
        `Nama: ${draft.nama_item}`,
        `Stok: ${draft.stok_saat_ini} ${draft.satuan} (Min: ${draft.stok_minimum})`,
        `Harga Beli: ${formatRupiah(draft.harga_beli_satuan)}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await updateStockRow(
          token,
          bkConn.spreadsheetId,
          stock.sheetName,
          item.rowNumber,
          item.id,
          draft
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleDeleteStockItem = (item: StockItem) => {
    const bkConn = bookkeepingConnection;
    const stock = bookkeepingBundle.stock;
    if (!bkConn || !stock) return;

    setPendingConfirm({
      title: `Hapus Item Stok "${item.nama_item}"?`,
      description: `Baris ke-${item.rowNumber} akan dihapus permanen dari tab "${stock.sheetName}".`,
      confirmLabel: 'Ya, Hapus Item Stok',
      variant: 'danger',
      details: [
        `Kode: ${item.kode || '-'} · Kategori: ${item.kategori}`,
        `Stok tersisa: ${item.stok_saat_ini} ${item.satuan}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await deleteBookkeepingRow(
          token,
          bkConn.spreadsheetId,
          stock.sheetId,
          item.rowNumber
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleRecordStockMovement = (
    item: StockItem,
    draft: StockMovementDraft
  ) => {
    const bkConn = bookkeepingConnection;
    const stock = bookkeepingBundle.stock;
    const stockLog = bookkeepingBundle.stockLog;
    const fin = bookkeepingBundle.finance;
    if (!bkConn || !stock || !stockLog) return;

    const nextLogId =
      stockLog.movements.length > 0
        ? Math.max(...stockLog.movements.map((m) => m.id)) + 1
        : 1;
    const nextFinId =
      fin && fin.entries.length > 0
        ? Math.max(...fin.entries.map((e) => e.id)) + 1
        : 1;

    setPendingConfirm({
      title: `Catat Mutasi ${draft.tipe}: ${item.nama_item}?`,
      description: `Stok di tab "${stock.sheetName}" akan diperbarui dan riwayat dicatat ke "${stockLog.sheetName}".`,
      confirmLabel: 'Ya, Simpan Mutasi',
      variant: 'primary',
      details: [
        `Stok awal: ${item.stok_saat_ini} ${item.satuan} -> Stok sesudah: ${draft.stok_sesudah} ${item.satuan}`,
        ...(draft.total_biaya > 0
          ? [`Total Biaya: ${formatRupiah(draft.total_biaya)}`]
          : []),
        ...(draft.recordExpense && fin
          ? [
              `Otomatis catat Pengeluaran (OUT) di tab "${fin.sheetName}" (${draft.akun_kas || 'Bank Jago'})`,
            ]
          : []),
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await updateStockQtyAndDate(
          token,
          bkConn.spreadsheetId,
          stock.sheetName,
          item.rowNumber,
          draft.stok_sesudah,
          draft.tanggal
        );
        await appendStockLogRows(
          token,
          bkConn.spreadsheetId,
          stockLog.sheetName,
          nextLogId,
          [draft]
        );
        if (draft.recordExpense && draft.total_biaya > 0 && fin) {
          await appendFinanceRows(
            token,
            bkConn.spreadsheetId,
            fin.sheetName,
            nextFinId,
            [
              {
                tanggal: draft.tanggal,
                tipe: 'OUT',
                kategori:
                  item.kategori === 'Kemasan'
                    ? 'Kemasan & Botol'
                    : 'Belanja Bahan Baku',
                deskripsi: `Beli Stok: ${item.nama_item} (+${draft.qty} ${item.satuan})`,
                nominal: draft.total_biaya,
                metode: draft.metode || 'Transfer Bank',
                akun_kas: draft.akun_kas || 'Bank Jago',
                ref_order_id: '',
                catatan:
                  draft.keterangan ||
                  (item.supplier ? `Supplier: ${item.supplier}` : ''),
              },
            ]
          );
        }
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleAddAdminRecord = (draft: AdminRecordDraft) => {
    const bkConn = bookkeepingConnection;
    const admin = bookkeepingBundle.admin;
    if (!bkConn || !admin) return;
    const nextId =
      admin.records.length > 0
        ? Math.max(...admin.records.map((r) => r.id)) + 1
        : 1;

    setPendingConfirm({
      title: `Simpan Agenda "${draft.judul}"?`,
      description: `Agenda baru akan ditambahkan ke tab "${admin.sheetName}" di "${bkConn.spreadsheetTitle}".`,
      confirmLabel: 'Ya, Simpan Agenda',
      variant: 'primary',
      details: [
        `Jenis: ${draft.jenis} · Status: ${draft.status}`,
        ...(draft.pihak_terkait ? [`Pihak: ${draft.pihak_terkait}`] : []),
        ...(draft.nominal > 0
          ? [`Nominal: ${formatRupiah(draft.nominal)}`]
          : []),
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await appendAdminRows(
          token,
          bkConn.spreadsheetId,
          admin.sheetName,
          nextId,
          [draft]
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleUpdateAdminRecord = (
    record: AdminRecord,
    draft: AdminRecordDraft
  ) => {
    const bkConn = bookkeepingConnection;
    const admin = bookkeepingBundle.admin;
    if (!bkConn || !admin) return;

    setPendingConfirm({
      title: `Perbarui Agenda #${record.id}?`,
      description: `Baris ke-${record.rowNumber} di tab "${admin.sheetName}" akan diperbarui.`,
      confirmLabel: 'Ya, Simpan Perubahan',
      variant: 'primary',
      details: [
        `Judul: ${draft.judul}`,
        `Jenis: ${draft.jenis} · Status: ${draft.status}`,
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await updateAdminRow(
          token,
          bkConn.spreadsheetId,
          admin.sheetName,
          record.rowNumber,
          record.id,
          draft
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const handleSetAdminStatus = async (
    record: AdminRecord,
    status: AdminRecordStatus
  ) => {
    const bkConn = bookkeepingConnection;
    const admin = bookkeepingBundle.admin;
    if (!bkConn || !admin) return;
    setIsSyncing(true);
    try {
      const token = await ensureSheetsAccessToken();
      await setAdminRecordStatus(
        token,
        bkConn.spreadsheetId,
        admin.sheetName,
        record.rowNumber,
        status
      );
      await syncBookkeepingOnly(bkConn, token);
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui status administrasi.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteAdminRecord = (record: AdminRecord) => {
    const bkConn = bookkeepingConnection;
    const admin = bookkeepingBundle.admin;
    if (!bkConn || !admin) return;

    setPendingConfirm({
      title: `Hapus Agenda "${record.judul}"?`,
      description: `Baris ke-${record.rowNumber} akan dihapus permanen dari tab "${admin.sheetName}".`,
      confirmLabel: 'Ya, Hapus Agenda',
      variant: 'danger',
      details: [
        `Jenis: ${record.jenis} · Tanggal: ${record.tanggal}`,
        ...(record.nominal > 0
          ? [`Nominal: ${formatRupiah(record.nominal)}`]
          : []),
      ],
      onConfirm: async () => {
        const token = await ensureSheetsAccessToken();
        await deleteBookkeepingRow(
          token,
          bkConn.spreadsheetId,
          admin.sheetId,
          record.rowNumber
        );
        await syncBookkeepingOnly(bkConn, token);
      },
    });
  };

  const tabTitles: Record<ActiveTab, string> = {
    orders: 'Pencatatan Pesanan',
    recap: 'Rekap Produksi',
    accounting: 'Pembukuan & Keuangan',
    stock_admin: 'Stok & Administrasi',
    sheet: 'Tabel Spreadsheet',
  };

  const todayIso = getTodayIso();

  if (publicInvoiceParam !== null) {
    const decoded = decodeInvoicePayload(publicInvoiceParam);
    return <PublicInvoiceView payload={decoded} />;
  }

  if (isAuthChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900">
        <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
          <img
            src="./logo.svg"
            alt="SippinSlow"
            className="mx-auto h-12 w-auto object-contain"
          />
          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-500">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-400" />
            <span>Memeriksa sesi login...</span>
          </div>
        </div>
      </div>
    );
  }

  const isAuthorizedSession = Boolean(
    user && isAuthorizedAdminEmail(user.email)
  );

  if (!isAuthorizedSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
          <div className="text-center">
            <img
              src="./logo.svg"
              alt="SippinSlow"
              className="mx-auto h-14 w-auto object-contain"
            />
            <h1 className="mt-4 font-display text-lg font-semibold text-slate-900">
              Welcome, Minsip!
            </h1>
          </div>

          <div className="mt-6 space-y-3">
            <GoogleSignInButton
              onClick={handleSignIn}
              disabled={isSigningIn}
              label={
                isSigningIn ? 'Memverifikasi akun...' : 'Sign in with Google'
              }
            />

            <label className="flex cursor-pointer items-center justify-center gap-2 pt-1 text-xs text-slate-600 select-none">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={(e) => handleToggleKeepSignedIn(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <span>Tetap login di perangkat ini</span>
            </label>
          </div>

          {authNotice && (
            <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {authNotice}
            </div>
          )}

          {!hasConfiguredAdminAllowlist() && (
            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800">
              Daftar email admin (<code>VITE_ADMIN_EMAILS</code>) belum
              disetel di Secrets. Akses data tetap terlindungi oleh izin akses
              Google Sheets Anda.
            </div>
          )}
        </div>
      </div>
    );
  }

  const hasConnectedSheet = Boolean(sheetConnection);

  return (
    <>
      <div className="flex min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 print:hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar (256px, frozen on desktop scroll) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
          <img
            src="./logo.svg"
            alt="SippinSlow"
            className="h-9 w-auto object-contain"
          />
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Tutup menu"
            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('orders');
              setMobileNavOpen(false);
            }}
            className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'orders'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="h-4 w-4 shrink-0" />
            Pesanan
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('recap');
              setMobileNavOpen(false);
            }}
            className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'recap'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('accounting');
              setMobileNavOpen(false);
            }}
            className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'accounting'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            Keuangan
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('stock_admin');
              setMobileNavOpen(false);
            }}
            className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'stock_admin'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Boxes className="h-4 w-4 shrink-0" />
            Stok &amp; Administrasi
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('sheet');
              setMobileNavOpen(false);
            }}
            className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'sheet'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Table2 className="h-4 w-4 shrink-0" />
            Tabel Sheet
          </button>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                setPriceSettingsOpen(true);
                setMobileNavOpen(false);
              }}
              className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
            >
              <Wallet className="h-4 w-4 shrink-0" />
              Harga &amp; Rekening
            </button>
          </div>
        </nav>

        {/* Google Sheets & Account Panel */}
        <div className="border-t border-slate-200 p-4 space-y-3">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              Koneksi Google Sheets
            </div>
            {sheetConnection ? (
              <div className="mt-1 space-y-1 text-xs text-slate-600">
                <div className="truncate font-medium text-slate-800">
                  {sheetConnection.spreadsheetTitle}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="truncate font-mono">
                    Tab: {sheetConnection.sheetName}
                  </span>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${sheetConnection.spreadsheetId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 hover:underline shrink-0"
                  >
                    Buka
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {sheetConnection.availableSheets.length > 1 && accessToken && (
                  <select
                    value={sheetConnection.sheetName}
                    onChange={(e) => handleSwitchTab(e.target.value)}
                    aria-label="Pilih tab spreadsheet"
                    className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-800"
                  >
                    {sheetConnection.availableSheets.map((t) => (
                      <option key={t.sheetId} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                Belum terhubung ke spreadsheet.
              </p>
            )}

            <button
              type="button"
              onClick={() => setSheetSetupOpen(true)}
              className="mt-2.5 flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {sheetConnection ? 'Ganti / Atur Sheet' : 'Hubungkan Sheet'}
            </button>
          </div>

          <div className="border-t border-slate-200 pt-3">
            {user ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-900">
                      {user.displayName || 'Akun Google'}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {user.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-no-autosync="true"
                    onClick={handleSignOut}
                    title="Keluar akun Google"
                    aria-label="Keluar"
                    className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>

                {accessToken ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>Auto-sync:</span>
                    <select
                      value={pollSeconds}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPollSeconds(val);
                        localStorage.setItem(STORAGE_POLL_KEY, String(val));
                      }}
                      aria-label="Interval sinkronisasi otomatis"
                      className="h-7 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] text-slate-800"
                    >
                      <option value={10}>10 dtk</option>
                      <option value={15}>15 dtk</option>
                      <option value={30}>30 dtk</option>
                      <option value={60}>60 dtk</option>
                      <option value={0}>Manual</option>
                    </select>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-no-autosync="true"
                    onClick={handleReconnectSheets}
                    disabled={isSigningIn || isAutoConnecting}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isSigningIn || isAutoConnecting ? 'animate-spin' : ''}`}
                    />
                    {isSigningIn || isAutoConnecting
                      ? 'Menghubungkan...'
                      : 'Aktifkan Sinkronisasi'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <GoogleSignInButton
                  onClick={handleSignIn}
                  disabled={isSigningIn}
                  label={
                    isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'
                  }
                />
                {authNotice && (
                  <p className="text-[11px] text-red-600">{authNotice}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header Bar (3-zone contract) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:h-16 sm:gap-6 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka navigasi"
              className="shrink-0 rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">SippinSlow</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <h1 className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base">
                {tabTitles[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-4">
            <div className="hidden items-center gap-2 text-xs text-slate-500 md:flex">
              <span>
                {hasConnectedSheet
                  ? 'Terhubung ke Google Sheets'
                  : 'Spreadsheet Belum Dipilih'}
              </span>
              {lastSyncAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Sinkron{' '}
                    {lastSyncAt.toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </>
              )}
            </div>

            {accessToken && sheetConnection && (
              <button
                type="button"
                onClick={() => syncFromLiveSheet(sheetConnection, accessToken)}
                disabled={isSyncing}
                aria-label="Sinkronkan spreadsheet"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-0 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:w-auto sm:gap-1.5 sm:px-3"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Sinkronkan</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!sheetConnection) {
                  setSheetSetupOpen(true);
                  return;
                }
                setEditingOrder(null);
                setOrderModalOpen(true);
              }}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 whitespace-nowrap sm:h-10 sm:gap-2 sm:px-5 sm:text-sm"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Catat Order
            </button>
          </div>
        </header>

        {/* Connection / Sync Notice Banner when auto-connecting, sheet not selected yet, or browser blocked auto-popup */}
        {!accessToken && isAutoConnecting && !syncError && (
          <div className="border-b border-slate-200 bg-slate-100/80 px-4 py-2.5 sm:px-8">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-600 shrink-0" />
              <span>
                Menghubungkan &amp; menyinkronkan Google Sheets secara
                otomatis...
              </span>
            </div>
          </div>
        )}

        {!hasConnectedSheet && !accessToken && !isAutoConnecting && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-amber-700 shrink-0" />
                <span>
                  {autoConnectBlockedPopup
                    ? `Sesi login aktif (${user?.email}). Browser memblokir auto-sync saat halaman dibuka — tekan Aktifkan Sinkronisasi atau izinkan pop-up untuk situs ini.`
                    : `Sesi login aktif (${user?.email}). Aktifkan sinkronisasi Google Sheets untuk memuat spreadsheet SippinSlow secara real-time.`}
                </span>
              </div>
              <button
                type="button"
                data-no-autosync="true"
                onClick={handleReconnectSheets}
                disabled={isSigningIn}
                className="rounded border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap"
              >
                {isSigningIn ? 'Menghubungkan...' : 'Aktifkan Sinkronisasi'}
              </button>
            </div>
          </div>
        )}

        {!hasConnectedSheet && accessToken && (
          <div className="border-b border-slate-200 bg-slate-100/80 px-4 py-2.5 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-slate-600 shrink-0" />
                <span>
                  Akun terverifikasi. Pilih atau hubungkan spreadsheet Google
                  Sheets SippinSlow untuk menampilkan dan mencatat pesanan secara
                  real-time.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSheetSetupOpen(true)}
                className="font-semibold text-slate-900 underline underline-offset-2 hover:text-slate-700 whitespace-nowrap"
              >
                Hubungkan Google Sheets
              </button>
            </div>
          </div>
        )}

        {hasConnectedSheet &&
          !accessToken &&
          !isAutoConnecting &&
          !syncError && (
            <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
                <div className="flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                  <span>
                    {autoConnectBlockedPopup
                      ? `Sesi tetap login aktif (${user?.email}). Browser menahan pop-up otomatis — tekan Aktifkan Sinkronisasi (atau izinkan pop-up situs ini agar auto-sync penuh).`
                      : `Sesi tetap login aktif (${user?.email}). Klik untuk mengaktifkan kembali sinkronisasi & ubah data Google Sheets.`}
                  </span>
                </div>
                <button
                  type="button"
                  data-no-autosync="true"
                  onClick={handleReconnectSheets}
                  disabled={isSigningIn}
                  className="rounded border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap"
                >
                  {isSigningIn ? 'Menghubungkan...' : 'Aktifkan Sinkronisasi'}
                </button>
              </div>
            </div>
          )}

        {syncError && (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{syncError}</span>
              {!accessToken && (
                <button
                  type="button"
                  data-no-autosync="true"
                  onClick={handleReconnectSheets}
                  disabled={isSigningIn}
                  className="font-semibold underline"
                >
                  {isSigningIn ? 'Menghubungkan...' : 'Aktifkan Sinkronisasi'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Viewport Body */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-8 sm:py-6">
          {activeTab === 'orders' && (
            <div className="space-y-5 sm:space-y-6">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="min-w-0 p-3.5 sm:p-4">
                  <div className="text-xs text-slate-500">Pesanan Aktif</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                    {summaryMetrics.activeCount}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    ID berikutnya #{nextOrderId}
                  </div>
                </div>
                <div className="min-w-0 p-3.5 sm:p-4">
                  <div className="text-xs text-slate-500">Total Item Terjual</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                    {summaryMetrics.totalBottles}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Semua kemasan &amp; es batu
                  </div>
                </div>
                <div className="min-w-0 p-3.5 sm:p-4">
                  <div className="text-xs text-slate-500">Metode Kirim</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                    {summaryMetrics.deliveryCount}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    Delivery · {summaryMetrics.pickupCount} Ambil sendiri
                  </div>
                </div>
                <div className="min-w-0 p-3.5 sm:p-4">
                  <div className="text-xs text-slate-500">Total Ongkir</div>
                  <div className="mt-1 break-words font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                    {formatRupiah(summaryMetrics.totalFee)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Dari DELIVERY FEE @1
                  </div>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex w-full flex-wrap items-center gap-1 rounded-md bg-slate-200/70 p-1 sm:w-auto">
                  {(
                    [
                      ['active', 'Semua Aktif'],
                      ['delivery', 'Delivery'],
                      ['pickup', 'Ambil sendiri'],
                      ['deleted', 'Dihapus'],
                    ] as Array<[OrderFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOrderFilter(key)}
                      className={`h-8 flex-1 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial sm:px-3 ${
                        orderFilter === key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:justify-end">
                  <div className="relative w-full sm:flex-1 sm:max-w-xs">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari customer, item, ID, alamat..."
                      className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <select
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    aria-label="Filter tanggal pesanan"
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-xs text-slate-800 focus:border-slate-900 focus:outline-none sm:w-auto"
                  >
                    <option value="ALL">Semua Tanggal</option>
                    {availableDates.includes(todayIso) && (
                      <option value={todayIso}>Hari Ini ({todayIso})</option>
                    )}
                    {availableDates.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Orders Ledger */}
              {isLoadingData ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((skeleton) => (
                    <div
                      key={skeleton}
                      className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white"
                    />
                  ))}
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white px-6 py-14 text-center">
                  {!accessToken && orderRows.length === 0 ? (
                    isAutoConnecting ? (
                      <>
                        <RefreshCw className="mx-auto h-5 w-5 animate-spin text-slate-500" />
                        <p className="mt-3 text-sm font-medium text-slate-900">
                          Menyinkronkan spreadsheet otomatis...
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Memuat data pesanan terbaru untuk {user?.email}.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-slate-900">
                          Sesi tetap login aktif ({user?.email})
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {autoConnectBlockedPopup
                            ? 'Browser menahan jendela izin otomatis saat halaman dibuka. Tekan tombol di bawah untuk memuat data.'
                            : 'Aktifkan akses Google Sheets untuk memuat data pesanan terbaru dari spreadsheet.'}
                        </p>
                        <button
                          type="button"
                          data-no-autosync="true"
                          onClick={handleReconnectSheets}
                          disabled={isSigningIn}
                          className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-slate-900 px-5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${isSigningIn ? 'animate-spin' : ''}`}
                          />
                          {isSigningIn
                            ? 'Menghubungkan...'
                            : 'Aktifkan Sinkronisasi Sheets'}
                        </button>
                      </>
                    )
                  ) : (
                    <>
                      <p className="text-sm font-medium text-slate-900">
                        Tidak ada pesanan yang sesuai filter
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Ubah kata kunci pencarian atau catat pesanan baru
                        sekarang.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOrder(null);
                          setOrderModalOpen(true);
                        }}
                        className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
                      >
                        <Plus className="h-4 w-4 stroke-[2.5]" />
                        Catat Order Pertama
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {filteredOrders.map((order) => {
                    const waUrl = formatWhatsAppUrl(order.nomor_whatsapp);
                    const isDelivery = order.delivery === 'Delivery';

                    return (
                      <article
                        key={order.id}
                        className={`p-4 transition-colors hover:bg-slate-50/70 sm:p-5 ${
                          order.isDeleted ? 'bg-red-50/20' : ''
                        }`}
                      >
                        <div className="flex flex-col gap-3.5 md:flex-row md:items-start md:justify-between md:gap-4">
                          <div className="min-w-0 flex-1 space-y-2">
                            {/* Clean unboxed metadata row */}
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                #{order.id}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {order.tanggal}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-medium ${
                                  isDelivery
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {order.delivery}
                              </span>
                              {order.isDeleted && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-red-600">
                                    Dihapus (isDeleted = 1)
                                  </span>
                                </>
                              )}
                            </div>

                            {/* Customer & Address */}
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                              <h3 className="text-base font-semibold text-slate-900">
                                {order.customer}
                              </h3>
                              {order.nomor_whatsapp && (
                                <span className="font-mono text-xs text-slate-600">
                                  {waUrl ? (
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      {order.nomor_whatsapp}
                                    </a>
                                  ) : (
                                    order.nomor_whatsapp
                                  )}
                                </span>
                              )}
                            </div>

                            {order.alamat && order.alamat !== '-' && (
                              <p className="text-xs text-slate-600">
                                Alamat: {order.alamat}
                              </p>
                            )}

                            {/* Order Line Items */}
                            <div className="pt-1">
                              <ul className="space-y-1">
                                {order.items.map((item, idx) => (
                                  <li
                                    key={`${order.id}-${item.nama_item}-${idx}`}
                                    className="flex items-center gap-2 text-sm text-slate-800"
                                  >
                                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                                      {item.qty}x
                                    </span>
                                    <span>{item.nama_item}</span>
                                  </li>
                                ))}
                                {order.deliveryFee > 0 && (
                                  <li className="flex items-center gap-2 text-xs text-slate-600">
                                    <span className="font-mono font-medium text-slate-700 tabular-nums">
                                      Ongkir: {formatRupiah(order.deliveryFee)}
                                    </span>
                                  </li>
                                )}
                              </ul>
                            </div>

                            {order.notes && order.notes !== '-' && (
                              <p className="pt-1 text-xs text-slate-600">
                                <span className="font-medium text-slate-700">
                                  Catatan:
                                </span>{' '}
                                {order.notes}
                              </p>
                            )}
                          </div>

                          {/* Row Actions */}
                          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:shrink-0 md:justify-end">
                            <button
                              type="button"
                              onClick={() => setInvoiceOrder(order)}
                              className="flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                            >
                              <ReceiptText className="h-3.5 w-3.5" />
                              Lihat Invoice
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyCaptionWithLink(order)}
                              title="Salin caption WhatsApp beserta link invoice"
                              className="flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                            >
                              {copiedOrderId === order.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  Caption Disalin
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Salin Caption
                                </>
                              )}
                            </button>

                            {!order.isDeleted && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOrder(order);
                                  setOrderModalOpen(true);
                                }}
                                className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleToggleDeleteOrder(order)}
                              className={`flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium whitespace-nowrap ${
                                order.isDeleted
                                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                  : 'border-red-200 bg-white text-red-600 hover:bg-red-50'
                              }`}
                            >
                              {order.isDeleted ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Pulihkan
                                </>
                              ) : (
                                <>
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Hapus
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'recap' && (
            <DailyRecapView
              orders={groupedOrders}
              menuPrices={effectiveMenuPrices}
              priceSheetData={priceSheetData}
            />
          )}

          {activeTab === 'accounting' && (
            <AccountingView
              bookkeepingConnection={bookkeepingConnection}
              financeData={bookkeepingBundle.finance}
              orders={groupedOrders}
              menuPrices={effectiveMenuPrices}
              hasAccessToken={Boolean(accessToken)}
              isSyncing={isSyncing}
              onOpenSetupModal={() => setBookkeepingSetupOpen(true)}
              onQuickInitSameSheet={handleInitBookkeepingInCurrentSheet}
              onAddFinanceEntries={handleAddFinanceEntries}
              onUpdateFinanceEntry={handleUpdateFinanceEntry}
              onDeleteFinanceEntry={handleDeleteFinanceEntry}
            />
          )}

          {activeTab === 'stock_admin' && (
            <StockAdminView
              bookkeepingConnection={bookkeepingConnection}
              stockData={bookkeepingBundle.stock}
              stockLogData={bookkeepingBundle.stockLog}
              adminData={bookkeepingBundle.admin}
              hasAccessToken={Boolean(accessToken)}
              onOpenSetupModal={() => setBookkeepingSetupOpen(true)}
              onQuickInitSameSheet={handleInitBookkeepingInCurrentSheet}
              onAddStockItems={handleAddStockItems}
              onUpdateStockItem={handleUpdateStockItem}
              onDeleteStockItem={handleDeleteStockItem}
              onRecordStockMovement={handleRecordStockMovement}
              onAddAdminRecord={handleAddAdminRecord}
              onUpdateAdminRecord={handleUpdateAdminRecord}
              onSetAdminStatus={handleSetAdminStatus}
              onDeleteAdminRecord={handleDeleteAdminRecord}
            />
          )}

          {activeTab === 'sheet' && <RawSheetTableView rows={orderRows} />}
        </main>
        </div>
      </div>

      {/* Modals */}
      <OrderFormModal
        key={editingOrder ? `edit-${editingOrder.id}` : `new-${nextOrderId}-${orderModalOpen}`}
        isOpen={orderModalOpen}
        editingOrder={editingOrder}
        nextOrderId={nextOrderId}
        menuItems={activeOrderMenuCatalog}
        menuPrices={effectiveMenuPrices}
        customers={customerDirectory}
        onClose={() => {
          setOrderModalOpen(false);
          setEditingOrder(null);
        }}
        onSubmitDraft={handleSubmitOrderDraft}
      />

      <SheetSetupModal
        isOpen={sheetSetupOpen}
        isAuthenticated={Boolean(user)}
        isSigningIn={isSigningIn}
        accessToken={accessToken}
        currentConnection={sheetConnection}
        externalError={syncError}
        onSignIn={user ? handleReconnectSheets : handleSignIn}
        onConnectSheet={handleConnectSheet}
        onCreateNewSheet={handleCreateNewSheet}
        onClose={() => setSheetSetupOpen(false)}
      />

      <BookkeepingSetupModal
        isOpen={bookkeepingSetupOpen}
        orderSheetConnection={sheetConnection}
        currentBookkeeping={bookkeepingConnection}
        hasAccessToken={Boolean(accessToken)}
        isSigningIn={isSigningIn}
        onReconnectSheets={handleReconnectSheets}
        onInitInCurrentSheet={handleInitBookkeepingInCurrentSheet}
        onCreateSeparateSpreadsheet={handleCreateSeparateBookkeepingSpreadsheet}
        onConnectExistingSpreadsheet={handleConnectExistingBookkeeping}
        onClose={() => setBookkeepingSetupOpen(false)}
      />

      <InvoiceModal
        key={
          invoiceOrder
            ? `invoice-${invoiceOrder.id}-${hasStaticQris}-${paymentSettings.preferStaticQris ?? true}`
            : 'invoice-none'
        }
        order={invoiceOrder}
        menuPrices={effectiveMenuPrices}
        paymentSettings={paymentSettings}
        hasStaticQris={hasStaticQris}
        onUpdateDefaultPrice={handleUpdateDefaultPrice}
        onOpenPriceSettings={() => setPriceSettingsOpen(true)}
        onClose={() => setInvoiceOrder(null)}
      />

      <PriceSettingsModal
        key={`price-settings-${priceSettingsOpen}`}
        isOpen={priceSettingsOpen}
        hasSheetConnection={Boolean(sheetConnection)}
        canSync={Boolean(accessToken)}
        isReconnecting={isSigningIn}
        onReconnectSheets={handleReconnectSheets}
        priceSheetData={priceSheetData}
        menuPrices={effectiveMenuPrices}
        paymentSettings={paymentSettings}
        knownMenuNames={menuCatalog.map((m) => m.name)}
        onSaveLocalSettings={handleSavePriceSettings}
        onCreatePriceSheet={handleCreatePriceSheetTab}
        onAddPriceItem={handleAddPriceItem}
        onUpdatePriceItem={handleUpdatePriceItem}
        onTogglePriceItemActive={handleTogglePriceItemActive}
        onDeletePriceItem={handleDeletePriceItem}
        onClose={() => setPriceSettingsOpen(false)}
      />

      <ConfirmActionModal
        confirmation={pendingConfirm}
        onClose={() => setPendingConfirm(null)}
      />
    </>
  );
}

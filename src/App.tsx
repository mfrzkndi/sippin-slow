import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  Check,
  ClipboardList,
  Copy,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Globe,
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
  GroupedOrder,
  MenuPriceMap,
  OrderDraft,
  OrderRow,
  PaymentSettings,
  PendingConfirmation,
  SheetConnection,
} from './types/order';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  appendOrderRows,
  createSippinSlowSpreadsheet,
  fetchSpreadsheetMetadata,
  readSheetValues,
  setOrderDeletedStatus,
  SheetsApiError,
  updateOrderInSheet,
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
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { OrderFormModal } from './components/OrderFormModal';
import { SheetSetupModal } from './components/SheetSetupModal';
import { DailyRecapView } from './components/DailyRecapView';
import { RawSheetTableView } from './components/RawSheetTableView';
import { GitHubPagesGuideView } from './components/GitHubPagesGuideView';
import { InvoiceModal } from './components/InvoiceModal';
import { PriceSettingsModal } from './components/PriceSettingsModal';
import { PublicInvoiceView } from './components/PublicInvoiceView';

type ActiveTab = 'orders' | 'recap' | 'sheet' | 'deploy';
type OrderFilter = 'active' | 'delivery' | 'pickup' | 'deleted';

const STORAGE_SHEET_KEY = 'sippinslow_sheet_connection_v1';
const STORAGE_POLL_KEY = 'sippinslow_poll_interval_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('orders');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Auth state (access token is in memory only, never localStorage)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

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

  // Data state
  const [orderRows, setOrderRows] = useState<OrderRow[]>([]);
  const [groupedOrders, setGroupedOrders] = useState<GroupedOrder[]>([]);
  const [dataSource, setDataSource] = useState<'sample' | 'live'>('sample');
  const [isLoadingData, setIsLoadingData] = useState(true);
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
  const [invoiceOrder, setInvoiceOrder] = useState<GroupedOrder | null>(null);
  const [priceSettingsOpen, setPriceSettingsOpen] = useState(false);
  const [publicInvoiceParam, setPublicInvoiceParam] = useState<string | null>(
    () => {
      const params = new URLSearchParams(window.location.search);
      return params.get('i') ?? params.get('invoice');
    }
  );

  const rawSampleRowsRef = useRef<string[][]>([]);

  // Load local CSV fallback on mount so workspace is immediately usable
  useEffect(() => {
    let cancelled = false;
    const loadSampleCsv = async () => {
      try {
        const res = await fetch('./assets/aistudio/sippinslow_order_62e59825');
        if (!res.ok) throw new Error('Gagal memuat data awal.');
        const text = await res.text();
        const parsedCsv = parseCsv(text);
        rawSampleRowsRef.current = parsedCsv;
        if (!cancelled) {
          const parsed = parseSheetValues(parsedCsv);
          setOrderRows((prev) => (prev.length === 0 ? parsed.orderRows : prev));
          setGroupedOrders((prev) =>
            prev.length === 0 ? parsed.groupedOrders : prev
          );
        }
      } catch {
        // Ignore if sample file missing
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    };
    loadSampleCsv();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setAuthNotice(null);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setAccessToken(null);
      }
    );
    return unsubscribe;
  }, []);

  const syncFromLiveSheet = useCallback(
    async (conn: SheetConnection, token: string, silent = false) => {
      if (!silent) setIsSyncing(true);
      setSyncError(null);
      try {
        const values = await readSheetValues(
          token,
          conn.spreadsheetId,
          conn.sheetName
        );
        const parsed = parseSheetValues(values);
        setOrderRows(parsed.orderRows);
        setGroupedOrders(parsed.groupedOrders);
        setDataSource('live');
        setLastSyncAt(new Date());
      } catch (err) {
        if (err instanceof SheetsApiError && err.status === 401) {
          clearAccessToken();
          setAccessToken(null);
          setSyncError(
            'Sesi akses Google Sheets berakhir. Silakan klik Sign in with Google untuk melanjutkan sinkronisasi real-time.'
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
    []
  );

  // Trigger sync when both token and sheetConnection exist
  useEffect(() => {
    if (accessToken && sheetConnection) {
      syncFromLiveSheet(sheetConnection, accessToken);
    }
  }, [accessToken, sheetConnection, syncFromLiveSheet]);

  // Real-time polling interval when connected
  useEffect(() => {
    if (!accessToken || !sheetConnection || pollSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const currentToken = getAccessToken();
      if (currentToken) {
        syncFromLiveSheet(sheetConnection, currentToken, true);
      }
    }, pollSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [accessToken, sheetConnection, pollSeconds, syncFromLiveSheet]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      if (sheetConnection) {
        await syncFromLiveSheet(sheetConnection, result.accessToken);
      } else {
        setSheetSetupOpen(true);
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

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setDataSource('sample');
    const parsed = parseSheetValues(rawSampleRowsRef.current);
    setOrderRows(parsed.orderRows);
    setGroupedOrders(parsed.groupedOrders);
  };

  const handleConnectSheet = (conn: SheetConnection) => {
    setSheetConnection(conn);
    localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(conn));
    if (accessToken) {
      syncFromLiveSheet(conn, accessToken);
    }
  };

  const handleCreateNewSheet = async (
    title: string,
    seedHistoricalData: boolean
  ) => {
    if (!accessToken) throw new Error('Silakan masuk dengan Google terlebih dahulu.');
    const seedRows: (string | number)[][] = [];
    if (seedHistoricalData && rawSampleRowsRef.current.length > 1) {
      for (let i = 1; i < rawSampleRowsRef.current.length; i++) {
        const r = rawSampleRowsRef.current[i];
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

    const isLive = Boolean(dataSource === 'live' && accessToken && sheetConnection);

    setPendingConfirm({
      title: isEditing
        ? `Perbarui Order #${targetId}?`
        : `Simpan Order Baru #${targetId}?`,
      description: isLive
        ? `Perubahan ini akan langsung ditulis ke Google Sheets "${sheetConnection?.spreadsheetTitle}" (tab "${sheetConnection?.sheetName}").`
        : 'Mode pratinjau lokal: perubahan akan disimpan sementara di layar ini (hubungkan Google Sheets untuk menyimpan permanen).',
      confirmLabel: isEditing ? 'Ya, Perbarui Order' : 'Ya, Simpan Order',
      variant: 'primary',
      details: detailLines,
      onConfirm: async () => {
        if (isLive && accessToken && sheetConnection) {
          if (isEditing && editingOrder) {
            await updateOrderInSheet(
              accessToken,
              sheetConnection.spreadsheetId,
              sheetConnection.sheetName,
              sheetConnection.sheetId,
              editingOrder.rowNumbers,
              newRows
            );
          } else {
            await appendOrderRows(
              accessToken,
              sheetConnection.spreadsheetId,
              sheetConnection.sheetName,
              newRows
            );
          }
          await syncFromLiveSheet(sheetConnection, accessToken);
        } else {
          // Local preview state update
          const currentMaxRow =
            orderRows.length > 0
              ? Math.max(...orderRows.map((r) => r.rowNumber))
              : 1;
          let updatedRows: OrderRow[];
          if (isEditing && editingOrder) {
            const withoutEdited = orderRows.filter(
              (r) => r.id !== editingOrder.id
            );
            const mappedNew: OrderRow[] = newRows.map((arr, idx) => ({
              rowNumber: currentMaxRow + idx + 1,
              id: Number(arr[0]),
              tanggal: String(arr[1]),
              nama_item: String(arr[2]),
              qty: Number(arr[3]),
              customer: String(arr[4]),
              notes: String(arr[5]),
              nomor_whatsapp: String(arr[6]),
              alamat: String(arr[7]),
              delivery: String(arr[8]),
              isDeleted: String(arr[9]),
            }));
            updatedRows = [...withoutEdited, ...mappedNew];
          } else {
            const mappedNew: OrderRow[] = newRows.map((arr, idx) => ({
              rowNumber: currentMaxRow + idx + 1,
              id: Number(arr[0]),
              tanggal: String(arr[1]),
              nama_item: String(arr[2]),
              qty: Number(arr[3]),
              customer: String(arr[4]),
              notes: String(arr[5]),
              nomor_whatsapp: String(arr[6]),
              alamat: String(arr[7]),
              delivery: String(arr[8]),
              isDeleted: String(arr[9]),
            }));
            updatedRows = [...orderRows, ...mappedNew];
          }

          const rawMatrix: string[][] = [
            ['id', 'tanggal', 'nama_item', 'qty', 'customer', 'notes', 'nomor_whatsapp', 'alamat', 'delivery', 'isDeleted'],
            ...updatedRows.map((r) => [
              String(r.id),
              r.tanggal,
              r.nama_item,
              String(r.qty),
              r.customer,
              r.notes,
              r.nomor_whatsapp,
              r.alamat,
              r.delivery,
              r.isDeleted,
            ]),
          ];
          const parsed = parseSheetValues(rawMatrix);
          setOrderRows(parsed.orderRows);
          setGroupedOrders(parsed.groupedOrders);
        }

        setOrderModalOpen(false);
        setEditingOrder(null);
      },
    });
  };

  const handleToggleDeleteOrder = (order: GroupedOrder) => {
    const nextDeleted = !order.isDeleted;
    const isLive = Boolean(dataSource === 'live' && accessToken && sheetConnection);

    setPendingConfirm({
      title: nextDeleted
        ? `Tandai Order #${order.id} sebagai Dihapus?`
        : `Pulihkan Order #${order.id}?`,
      description: isLive
        ? `Kolom isDeleted pada ${order.rowNumbers.length} baris di Google Sheets "${sheetConnection?.spreadsheetTitle}" akan diubah menjadi ${nextDeleted ? '"1"' : 'kosong'}.`
        : `Status isDeleted pada Order #${order.id} akan diubah di pratinjau lokal.`,
      confirmLabel: nextDeleted ? 'Ya, Hapus Order' : 'Ya, Pulihkan Order',
      variant: nextDeleted ? 'danger' : 'primary',
      details: [
        `Customer: ${order.customer}`,
        `Tanggal: ${order.tanggal}`,
        `Baris terdampak: ${order.rowNumbers.join(', ')}`,
        ...order.items.map((i) => `• ${i.nama_item} x${i.qty}`),
      ],
      onConfirm: async () => {
        if (isLive && accessToken && sheetConnection) {
          await setOrderDeletedStatus(
            accessToken,
            sheetConnection.spreadsheetId,
            sheetConnection.sheetName,
            order.rowNumbers,
            nextDeleted
          );
          await syncFromLiveSheet(sheetConnection, accessToken);
        } else {
          const updated = orderRows.map((r) =>
            r.id === order.id ? { ...r, isDeleted: nextDeleted ? '1' : '' } : r
          );
          const rawMatrix: string[][] = [
            ['id', 'tanggal', 'nama_item', 'qty', 'customer', 'notes', 'nomor_whatsapp', 'alamat', 'delivery', 'isDeleted'],
            ...updated.map((r) => [
              String(r.id),
              r.tanggal,
              r.nama_item,
              String(r.qty),
              r.customer,
              r.notes,
              r.nomor_whatsapp,
              r.alamat,
              r.delivery,
              r.isDeleted,
            ]),
          ];
          const parsed = parseSheetValues(rawMatrix);
          setOrderRows(parsed.orderRows);
          setGroupedOrders(parsed.groupedOrders);
        }
      },
    });
  };

  const handleCopyCaptionWithLink = async (order: GroupedOrder) => {
    const payload = buildInvoicePayloadFromOrder(
      order,
      menuPrices,
      paymentSettings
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

  const handleSavePriceSettings = (
    prices: MenuPriceMap,
    settings: PaymentSettings
  ) => {
    setMenuPrices(prices);
    setPaymentSettings(settings);
    saveMenuPrices(prices);
    savePaymentSettings(settings);
  };

  const tabTitles: Record<ActiveTab, string> = {
    orders: 'Pencatatan Pesanan',
    recap: 'Rekap Produksi',
    sheet: 'Tabel Spreadsheet',
    deploy: 'Deploy GitHub Pages',
  };

  const todayIso = getTodayIso();

  if (publicInvoiceParam !== null) {
    const decoded = decodeInvoicePayload(publicInvoiceParam);
    return (
      <PublicInvoiceView
        payload={decoded}
        onGoToDashboard={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('i');
          url.searchParams.delete('invoice');
          window.history.replaceState({}, '', url.toString());
          setPublicInvoiceParam(null);
        }}
      />
    );
  }

  return (
    <>
      <div className="flex min-h-screen bg-slate-50 text-slate-900 print:hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            SippinSlow
          </span>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Tutup menu"
            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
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
            Rekap Produksi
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
          <button
            type="button"
            onClick={() => {
              setActiveTab('deploy');
              setMobileNavOpen(false);
            }}
            className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'deploy'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Globe className="h-4 w-4 shrink-0" />
            GitHub Pages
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
            {accessToken && user ? (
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
                    onClick={handleSignOut}
                    title="Keluar akun Google"
                    aria-label="Keluar"
                    className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>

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
              </div>
            ) : (
              <div className="space-y-2">
                <GoogleSignInButton
                  onClick={handleSignIn}
                  disabled={isSigningIn}
                  label={
                    isSigningIn
                      ? 'Menghubungkan...'
                      : user
                        ? 'Sambungkan Ulang Google'
                        : 'Sign in with Google'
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka navigasi"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">SippinSlow</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <h1 className="truncate font-display text-base font-semibold text-slate-900">
                {tabTitles[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden items-center gap-2 text-xs text-slate-500 md:flex">
              <span>
                {dataSource === 'live'
                  ? 'Terhubung ke Google Sheets'
                  : 'Pratinjau Data CSV'}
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
                className="flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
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
                setEditingOrder(null);
                setOrderModalOpen(true);
              }}
              className="flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Catat Order
            </button>
          </div>
        </header>

        {/* Connection / Sync Notice Banner when not yet live */}
        {dataSource !== 'live' && (
          <div className="border-b border-slate-200 bg-slate-100/80 px-4 py-2.5 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-slate-600 shrink-0" />
                <span>
                  Saat ini menampilkan data riwayat{' '}
                  <strong>sippinslow_order</strong> (#6–#125). Masuk dengan
                  Google dan hubungkan spreadsheet Anda untuk pembaruan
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

        {syncError && (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{syncError}</span>
              {!accessToken && (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="font-semibold underline"
                >
                  Masuk Ulang dengan Google
                </button>
              )}
            </div>
          </div>
        )}

        {/* Viewport Body */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8">
          {activeTab === 'orders' && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-4">
                  <div className="text-xs text-slate-500">Pesanan Aktif</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {summaryMetrics.activeCount}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    ID berikutnya #{nextOrderId}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Total Item Terjual</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {summaryMetrics.totalBottles}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Semua kemasan &amp; es batu
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Metode Kirim</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {summaryMetrics.deliveryCount}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    Delivery · {summaryMetrics.pickupCount} Ambil sendiri
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Total Ongkir</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {formatRupiah(summaryMetrics.totalFee)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Dari DELIVERY FEE @1
                  </div>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-200/70 p-1">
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
                      className={`h-8 rounded px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        orderFilter === key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-1 flex-wrap items-center justify-end gap-2 min-w-[260px]">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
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
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 font-mono text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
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
                  <p className="text-sm font-medium text-slate-900">
                    Tidak ada pesanan yang sesuai filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Ubah kata kunci pencarian atau catat pesanan baru sekarang.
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
                </div>
              ) : (
                <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {filteredOrders.map((order) => {
                    const waUrl = formatWhatsAppUrl(order.nomor_whatsapp);
                    const isDelivery = order.delivery === 'Delivery';

                    return (
                      <article
                        key={order.id}
                        className={`p-5 transition-colors hover:bg-slate-50/70 ${
                          order.isDeleted ? 'bg-red-50/20' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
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
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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

          {activeTab === 'recap' && <DailyRecapView orders={groupedOrders} />}

          {activeTab === 'sheet' && <RawSheetTableView rows={orderRows} />}

          {activeTab === 'deploy' && <GitHubPagesGuideView />}
        </main>
        </div>
      </div>

      {/* Modals */}
      <OrderFormModal
        key={editingOrder ? `edit-${editingOrder.id}` : `new-${nextOrderId}-${orderModalOpen}`}
        isOpen={orderModalOpen}
        editingOrder={editingOrder}
        nextOrderId={nextOrderId}
        menuItems={menuCatalog}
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
        onSignIn={handleSignIn}
        onConnectSheet={handleConnectSheet}
        onCreateNewSheet={handleCreateNewSheet}
        onClose={() => setSheetSetupOpen(false)}
      />

      <InvoiceModal
        key={invoiceOrder ? `invoice-${invoiceOrder.id}` : 'invoice-none'}
        order={invoiceOrder}
        menuPrices={menuPrices}
        paymentSettings={paymentSettings}
        onUpdateDefaultPrice={handleUpdateDefaultPrice}
        onOpenPriceSettings={() => setPriceSettingsOpen(true)}
        onClose={() => setInvoiceOrder(null)}
      />

      <PriceSettingsModal
        key={`price-settings-${priceSettingsOpen}`}
        isOpen={priceSettingsOpen}
        menuPrices={menuPrices}
        paymentSettings={paymentSettings}
        knownMenuNames={menuCatalog.map((m) => m.name)}
        onSave={handleSavePriceSettings}
        onClose={() => setPriceSettingsOpen(false)}
      />

      <ConfirmActionModal
        confirmation={pendingConfirm}
        onClose={() => setPendingConfirm(null)}
      />
    </>
  );
}

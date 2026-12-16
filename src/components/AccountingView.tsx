import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckSquare,
  Download,
  Edit3,
  ExternalLink,
  FilePlus2,
  FolderPlus,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  BookkeepingConnection,
  FinanceDraft,
  FinanceEntry,
  FinanceSheetData,
  FinanceType,
  GroupedOrder,
  MenuPriceMap,
} from '../types/order';
import { getUnitPriceForItem } from '../utils/invoiceUtils';
import { escapeCsvCell, formatRupiah, getTodayIso } from '../utils/orderUtils';

interface AccountingViewProps {
  bookkeepingConnection: BookkeepingConnection | null;
  financeData: FinanceSheetData | null;
  orders: GroupedOrder[];
  menuPrices: MenuPriceMap;
  hasAccessToken: boolean;
  isSyncing: boolean;
  onOpenSetupModal: () => void;
  onQuickInitSameSheet: () => Promise<void>;
  onAddFinanceEntries: (drafts: FinanceDraft[]) => void;
  onUpdateFinanceEntry: (entry: FinanceEntry, draft: FinanceDraft) => void;
  onDeleteFinanceEntry: (entry: FinanceEntry) => void;
}

type AccountingSubTab = 'ledger' | 'pnl' | 'sync_orders';
type TypeFilter = 'ALL' | FinanceType;

const IN_CATEGORIES = [
  'Penjualan Order',
  'Penjualan Langsung',
  'Piutang Masuk',
  'Modal / Tambah Kas',
  'Lain-lain (Masuk)',
];

const OUT_CATEGORIES = [
  'Belanja Bahan Baku',
  'Kemasan & Botol',
  'Operasional & Listrik',
  'Ongkir / Kurir',
  'Gaji / Upah',
  'Promosi / Marketing',
  'Peralatan & Sewa',
  'Lain-lain (Keluar)',
];

const PAYMENT_METHODS = ['Transfer Bank', 'QRIS', 'Tunai / Cash', 'E-Wallet'];
const CASH_ACCOUNTS = ['Bank Jago', 'QRIS', 'Kas Tunai', 'Lainnya'];

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getTodayIso(dt);
}

function formatCompactRupiah(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const jt = (abs / 1_000_000).toLocaleString('id-ID', {
      maximumFractionDigits: 1,
    });
    return `${sign}Rp ${jt}jt`;
  }
  if (abs >= 1_000) {
    const rb = Math.round(abs / 1_000).toLocaleString('id-ID');
    return `${sign}Rp ${rb}rb`;
  }
  return `${sign}Rp ${Math.round(abs)}`;
}

function formatShortDate(dateIso: string): string {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return dateIso;
  return `${parts[2]}/${parts[1]}`;
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  bookkeepingConnection,
  financeData,
  orders,
  menuPrices,
  hasAccessToken,
  isSyncing,
  onOpenSetupModal,
  onQuickInitSameSheet,
  onAddFinanceEntries,
  onUpdateFinanceEntry,
  onDeleteFinanceEntry,
}) => {
  const [subTab, setSubTab] = useState<AccountingSubTab>('ledger');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [accountFilter, setAccountFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FinanceEntry | null>(null);
  const [formTanggal, setFormTanggal] = useState(getTodayIso());
  const [formTipe, setFormTipe] = useState<FinanceType>('IN');
  const [formKategori, setFormKategori] = useState(IN_CATEGORIES[0]);
  const [formDeskripsi, setFormDeskripsi] = useState('');
  const [formNominal, setFormNominal] = useState('');
  const [formMetode, setFormMetode] = useState(PAYMENT_METHODS[0]);
  const [formAkun, setFormAkun] = useState(CASH_ACCOUNTS[0]);
  const [formRefOrder, setFormRefOrder] = useState('');
  const [formCatatan, setFormCatatan] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [syncAkun, setSyncAkun] = useState(CASH_ACCOUNTS[0]);
  const [syncMetode, setSyncMetode] = useState(PAYMENT_METHODS[0]);
  const [quickInitBusy, setQuickInitBusy] = useState(false);

  const entries = useMemo(() => financeData?.entries ?? [], [financeData]);

  const normalizedRange = useMemo(() => {
    if (startDate && endDate && startDate > endDate) {
      return { from: endDate, to: startDate };
    }
    return { from: startDate, to: endDate };
  }, [startDate, endDate]);

  const dateFilteredEntries = useMemo(() => {
    const { from, to } = normalizedRange;
    return entries.filter((e) => {
      if (from && e.tanggal < from) return false;
      if (to && e.tanggal > to) return false;
      return true;
    });
  }, [entries, normalizedRange]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.kategori) set.add(e.kategori);
    }
    return Array.from(set).sort();
  }, [entries]);

  const availableAccounts = useMemo(() => {
    const set = new Set<string>(CASH_ACCOUNTS);
    for (const e of entries) {
      if (e.akun_kas) set.add(e.akun_kas);
    }
    return Array.from(set);
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredEntries.filter((e) => {
      if (typeFilter !== 'ALL' && e.tipe !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && e.kategori !== categoryFilter) return false;
      if (accountFilter !== 'ALL' && e.akun_kas !== accountFilter) return false;
      if (!q) return true;
      return (
        e.deskripsi.toLowerCase().includes(q) ||
        e.kategori.toLowerCase().includes(q) ||
        e.akun_kas.toLowerCase().includes(q) ||
        e.ref_order_id.toLowerCase().includes(q) ||
        e.catatan.toLowerCase().includes(q)
      );
    });
  }, [
    dateFilteredEntries,
    typeFilter,
    categoryFilter,
    accountFilter,
    searchQuery,
  ]);

  const metrics = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let countIn = 0;
    let countOut = 0;
    const inByCat = new Map<string, number>();
    const outByCat = new Map<string, number>();
    const accountBalances = new Map<string, number>();
    const dailyMap = new Map<
      string,
      { dateIso: string; label: string; inAmt: number; outAmt: number }
    >();

    for (const e of dateFilteredEntries) {
      const signed = e.tipe === 'IN' ? e.nominal : -e.nominal;
      const acct = e.akun_kas || 'Lainnya';
      accountBalances.set(acct, (accountBalances.get(acct) ?? 0) + signed);

      if (e.tipe === 'IN') {
        totalIn += e.nominal;
        countIn += 1;
        inByCat.set(e.kategori, (inByCat.get(e.kategori) ?? 0) + e.nominal);
      } else {
        totalOut += e.nominal;
        countOut += 1;
        outByCat.set(e.kategori, (outByCat.get(e.kategori) ?? 0) + e.nominal);
      }

      if (e.tanggal) {
        const prev = dailyMap.get(e.tanggal);
        if (!prev) {
          dailyMap.set(e.tanggal, {
            dateIso: e.tanggal,
            label: formatShortDate(e.tanggal),
            inAmt: e.tipe === 'IN' ? e.nominal : 0,
            outAmt: e.tipe === 'OUT' ? e.nominal : 0,
          });
        } else {
          if (e.tipe === 'IN') prev.inAmt += e.nominal;
          else prev.outAmt += e.nominal;
        }
      }
    }

    const netCashflow = totalIn - totalOut;
    const marginPercent =
      totalIn > 0 ? Math.round((netCashflow / totalIn) * 100) : 0;

    return {
      totalIn,
      totalOut,
      netCashflow,
      marginPercent,
      countIn,
      countOut,
      inBreakdown: Array.from(inByCat.entries()).sort((a, b) => b[1] - a[1]),
      outBreakdown: Array.from(outByCat.entries()).sort((a, b) => b[1] - a[1]),
      accountBalances: Array.from(accountBalances.entries()).sort(
        (a, b) => b[1] - a[1]
      ),
      dailySeries: Array.from(dailyMap.values()).sort((a, b) =>
        a.dateIso.localeCompare(b.dateIso)
      ),
    };
  }, [dateFilteredEntries]);

  const recordedOrderIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.ref_order_id) {
        set.add(e.ref_order_id.replace(/^#/, '').trim());
      }
    }
    return set;
  }, [entries]);

  const unrecordedOrders = useMemo(() => {
    return orders
      .filter((o) => !o.isDeleted && !recordedOrderIdSet.has(String(o.id)))
      .map((order) => {
        const itemsTotal = order.items.reduce((sum, item) => {
          const price = getUnitPriceForItem(item.nama_item, menuPrices);
          return sum + item.qty * price;
        }, 0);
        const totalTagihan = itemsTotal + (order.deliveryFee || 0);
        return { order, totalTagihan };
      })
      .filter((x) => x.totalTagihan > 0);
  }, [orders, recordedOrderIdSet, menuPrices]);

  const orderRevenueInPeriod = useMemo(() => {
    const { from, to } = normalizedRange;
    return orders
      .filter((o) => {
        if (o.isDeleted) return false;
        if (from && (!o.dateIso || o.dateIso < from)) return false;
        if (to && (!o.dateIso || o.dateIso > to)) return false;
        return true;
      })
      .reduce((sum, o) => {
        const itemsSum = o.items.reduce(
          (s, i) => s + i.qty * getUnitPriceForItem(i.nama_item, menuPrices),
          0
        );
        return sum + itemsSum + (o.deliveryFee || 0);
      }, 0);
  }, [orders, normalizedRange, menuPrices]);

  const todayIso = getTodayIso();
  const hasDateFilter = Boolean(startDate || endDate);

  const applyDatePreset = (preset: 'all' | 'today' | '7d' | '30d' | 'month') => {
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'today') {
      setStartDate(todayIso);
      setEndDate(todayIso);
    } else if (preset === '7d') {
      setStartDate(shiftIsoDays(todayIso, -6));
      setEndDate(todayIso);
    } else if (preset === '30d') {
      setStartDate(shiftIsoDays(todayIso, -29));
      setEndDate(todayIso);
    } else if (preset === 'month') {
      setStartDate(`${todayIso.slice(0, 7)}-01`);
      setEndDate(todayIso);
    }
  };

  const openAddForm = (defaultType: FinanceType = 'IN') => {
    setEditingEntry(null);
    setFormTanggal(todayIso);
    setFormTipe(defaultType);
    setFormKategori(
      defaultType === 'IN' ? IN_CATEGORIES[0] : OUT_CATEGORIES[0]
    );
    setFormDeskripsi('');
    setFormNominal('');
    setFormMetode(PAYMENT_METHODS[0]);
    setFormAkun(CASH_ACCOUNTS[0]);
    setFormRefOrder('');
    setFormCatatan('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (entry: FinanceEntry) => {
    setEditingEntry(entry);
    setFormTanggal(entry.tanggal || todayIso);
    setFormTipe(entry.tipe);
    setFormKategori(entry.kategori);
    setFormDeskripsi(entry.deskripsi);
    setFormNominal(String(entry.nominal));
    setFormMetode(entry.metode || PAYMENT_METHODS[0]);
    setFormAkun(entry.akun_kas || CASH_ACCOUNTS[0]);
    setFormRefOrder(entry.ref_order_id);
    setFormCatatan(entry.catatan);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const nom = Math.max(0, Math.round(Number(formNominal) || 0));
    if (!formDeskripsi.trim()) {
      setFormError('Deskripsi transaksi wajib diisi.');
      return;
    }
    if (nom <= 0) {
      setFormError('Nominal harus lebih dari Rp 0.');
      return;
    }

    const draft: FinanceDraft = {
      tanggal: formTanggal || todayIso,
      tipe: formTipe,
      kategori: formKategori.trim() || 'Lain-lain',
      deskripsi: formDeskripsi.trim(),
      nominal: nom,
      metode: formMetode,
      akun_kas: formAkun,
      ref_order_id: formRefOrder.trim(),
      catatan: formCatatan.trim(),
    };

    if (editingEntry) {
      onUpdateFinanceEntry(editingEntry, draft);
    } else {
      onAddFinanceEntries([draft]);
    }
    setFormOpen(false);
  };

  const handleBatchSyncOrders = () => {
    const chosen = unrecordedOrders.filter((x) =>
      selectedOrderIds.includes(x.order.id)
    );
    if (chosen.length === 0) return;

    const drafts: FinanceDraft[] = chosen.map(({ order, totalTagihan }) => ({
      tanggal: order.dateIso || todayIso,
      tipe: 'IN',
      kategori: 'Penjualan Order',
      deskripsi: `Order #${order.id} · ${order.customer}`,
      nominal: totalTagihan,
      metode: syncMetode,
      akun_kas: syncAkun,
      ref_order_id: String(order.id),
      catatan: order.items.map((i) => `${i.nama_item} x${i.qty}`).join(', '),
    }));

    onAddFinanceEntries(drafts);
    setSelectedOrderIds([]);
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Tanggal',
      'Tipe',
      'Kategori',
      'Deskripsi',
      'Nominal',
      'Metode',
      'Akun Kas',
      'Ref Order ID',
      'Catatan',
    ];
    const rows = filteredEntries.map((e) =>
      [
        e.id,
        e.tanggal,
        e.tipe,
        e.kategori,
        e.deskripsi,
        e.nominal,
        e.metode,
        e.akun_kas,
        e.ref_order_id,
        e.catatan,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SippinSlow-Keuangan-${todayIso}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!bookkeepingConnection || !financeData) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto max-w-lg space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Siapkan Pembukuan &amp; Laporan Keuangan (In &amp; Out)
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            Data pembukuan, stok bahan baku, dan administrasi akan disimpan
            langsung ke tab terstruktur (<strong>keuangan</strong>,{' '}
            <strong>stok</strong>, <strong>mutasi_stok</strong>,{' '}
            <strong>administrasi</strong>) di spreadsheet Google Sheets Anda atau
            spreadsheet baru terpisah.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={!hasAccessToken || quickInitBusy}
              onClick={async () => {
                setQuickInitBusy(true);
                try {
                  await onQuickInitSameSheet();
                } finally {
                  setQuickInitBusy(false);
                }
              }}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <FolderPlus className="h-4 w-4" />
              {quickInitBusy
                ? 'Membuat Tab...'
                : 'Buat Tab di Spreadsheet Order'}
            </button>
            <button
              type="button"
              onClick={onOpenSetupModal}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FilePlus2 className="h-4 w-4" />
              Buat Spreadsheet Baru / Pilih Lainnya
            </button>
          </div>
        </div>
      </div>
    );
  }

  const chartMaxVal = (() => {
    let m = 100000;
    for (const d of metrics.dailySeries) {
      if (d.inAmt > m) m = d.inAmt;
      if (d.outAmt > m) m = d.outAmt;
    }
    return m * 1.15;
  })();

  const activeHoverDay =
    hoveredDayIdx !== null ? metrics.dailySeries[hoveredDayIdx] : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Pembukuan &amp; Akuntansi (In &amp; Out)
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              Spreadsheet:{' '}
              <strong className="text-slate-700">
                {bookkeepingConnection.spreadsheetTitle}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">Tab: {financeData.sheetName}</span>
            <a
              href={`https://docs.google.com/spreadsheets/d/${bookkeepingConnection.spreadsheetId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
            >
              Buka Sheet
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={onOpenSetupModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Atur Spreadsheet
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEntries.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openAddForm('OUT')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Catat Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => openAddForm('IN')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Catat Pemasukan
          </button>
        </div>
      </div>

      {/* Sub-Tabs & Date Range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center gap-1 rounded-md bg-slate-200/70 p-1 sm:w-auto">
          {(
            [
              ['ledger', 'Buku Kas (In & Out)'],
              ['pnl', 'Laporan Laba Rugi'],
              ['sync_orders', `Tarik dari Order (${unrecordedOrders.length})`],
            ] as Array<[AccountingSubTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`h-8 flex-1 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial sm:px-3 ${
                subTab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="flex w-full flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1 sm:w-auto">
            {(
              [
                ['all', 'Semua'],
                ['today', 'Hari Ini'],
                ['7d', '7 Hari'],
                ['30d', '30 Hari'],
                ['month', 'Bulan Ini'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyDatePreset(key)}
                className="h-7 flex-1 rounded px-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap sm:flex-initial sm:px-2.5"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex w-full flex-wrap items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 sm:w-auto sm:gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              type="date"
              aria-label="Tanggal mulai keuangan"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-7 min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-900 focus:outline-none sm:flex-initial"
            />
            <span className="text-xs text-slate-400">–</span>
            <input
              type="date"
              aria-label="Tanggal akhir keuangan"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-7 min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-900 focus:outline-none sm:flex-initial"
            />
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                title="Reset tanggal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Financial Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="min-w-0 p-3.5 sm:p-4">
          <div className="text-xs text-slate-500">Total Pemasukan (In)</div>
          <div className="mt-1 break-words font-mono text-lg font-semibold text-emerald-700 tabular-nums sm:text-2xl">
            {formatRupiah(metrics.totalIn)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.countIn} transaksi masuk
          </div>
        </div>

        <div className="min-w-0 p-3.5 sm:p-4">
          <div className="text-xs text-slate-500">Total Pengeluaran (Out)</div>
          <div className="mt-1 break-words font-mono text-lg font-semibold text-red-600 tabular-nums sm:text-2xl">
            {formatRupiah(metrics.totalOut)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.countOut} transaksi keluar
          </div>
        </div>

        <div className="min-w-0 p-3.5 sm:p-4">
          <div className="text-xs text-slate-500">Arus Kas Bersih</div>
          <div
            className={`mt-1 break-words font-mono text-lg font-semibold tabular-nums sm:text-2xl ${
              metrics.netCashflow < 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatRupiah(metrics.netCashflow)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.netCashflow >= 0 ? 'Surplus kas' : 'Defisit kas'} · Rasio{' '}
            {metrics.marginPercent}%
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Posisi Saldo per Akun</div>
          {metrics.accountBalances.length === 0 ? (
            <div className="mt-2 text-xs text-slate-400">
              Belum ada mutasi kas tercatat
            </div>
          ) : (
            <div className="mt-1.5 space-y-1 text-xs">
              {metrics.accountBalances.slice(0, 3).map(([acct, bal]) => (
                <div
                  key={acct}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="truncate text-slate-600">{acct}</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      bal < 0 ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {formatRupiah(bal)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sub-Tab 1: Ledger */}
      {subTab === 'ledger' && (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Grafik Arus Kas Harian (In &amp; Out)
                </h3>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                  Masuk (In)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-red-500" />
                  Keluar (Out)
                </span>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              {metrics.dailySeries.length === 0 ? (
                <div className="flex h-44 items-center justify-center text-xs text-slate-500">
                  Belum ada catatan arus kas pada rentang tanggal yang dipilih.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-x-auto pb-1">
                    <div className="relative h-52 min-w-[480px] w-full">
                      <svg
                        viewBox="0 0 840 200"
                        className="h-full w-full overflow-visible"
                      role="img"
                      aria-label="Grafik Arus Kas Harian"
                    >
                      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                        const y = 168 - ratio * 148;
                        return (
                          <g key={ratio}>
                            <line
                              x1={60}
                              y1={y}
                              x2={826}
                              y2={y}
                              stroke="#E2E8F0"
                              strokeDasharray={ratio === 0 ? undefined : '3 3'}
                              strokeWidth={1}
                            />
                            <text
                              x={52}
                              y={y + 3.5}
                              textAnchor="end"
                              className="fill-slate-400 font-mono text-[10px]"
                            >
                              {formatCompactRupiah(chartMaxVal * ratio)}
                            </text>
                          </g>
                        );
                      })}

                      {metrics.dailySeries.map((day, idx) => {
                        const count = metrics.dailySeries.length;
                        const slotW = 766 / count;
                        const groupW = Math.min(34, Math.max(8, slotW * 0.72));
                        const barW = Math.max(3, (groupW - 2) / 2);
                        const cx = 60 + slotW * (idx + 0.5);

                        const inH =
                          day.inAmt > 0
                            ? Math.max(2, (day.inAmt / chartMaxVal) * 148)
                            : 0;
                        const outH =
                          day.outAmt > 0
                            ? Math.max(2, (day.outAmt / chartMaxVal) * 148)
                            : 0;
                        const isHovered = hoveredDayIdx === idx;
                        const labelStep = Math.max(1, Math.ceil(count / 10));
                        const showLabel =
                          idx % labelStep === 0 || idx === count - 1;

                        return (
                          <g
                            key={day.dateIso}
                            onMouseEnter={() => setHoveredDayIdx(idx)}
                            onMouseLeave={() => setHoveredDayIdx(null)}
                            className="cursor-pointer"
                          >
                            {isHovered && (
                              <rect
                                x={cx - slotW / 2}
                                y={15}
                                width={slotW}
                                height={153}
                                fill="#F8FAFC"
                              />
                            )}
                            {inH > 0 && (
                              <rect
                                x={cx - groupW / 2}
                                y={168 - inH}
                                width={barW}
                                height={inH}
                                rx={2}
                                fill={isHovered ? '#047857' : '#10B981'}
                              />
                            )}
                            {outH > 0 && (
                              <rect
                                x={cx - groupW / 2 + barW + 2}
                                y={168 - outH}
                                width={barW}
                                height={outH}
                                rx={2}
                                fill={isHovered ? '#B91C1C' : '#EF4444'}
                              />
                            )}
                            {showLabel && (
                              <text
                                x={cx}
                                y={187}
                                textAnchor="middle"
                                className="fill-slate-500 font-mono text-[10px]"
                              >
                                {day.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                    {activeHoverDay ? (
                      <>
                        <span className="font-mono font-semibold text-slate-900">
                          {activeHoverDay.dateIso}
                        </span>
                        <span className="font-mono tabular-nums">
                          Masuk:{' '}
                          <strong className="text-emerald-700">
                            {formatRupiah(activeHoverDay.inAmt)}
                          </strong>{' '}
                          · Keluar:{' '}
                          <strong className="text-red-600">
                            {formatRupiah(activeHoverDay.outAmt)}
                          </strong>
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          Arahkan kursor ke grafik untuk melihat arus kas per
                          tanggal
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {metrics.dailySeries.length} hari tercatat
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex w-full flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1 sm:w-auto">
                {(
                  [
                    ['ALL', 'Semua'],
                    ['IN', 'Pemasukan (In)'],
                    ['OUT', 'Pengeluaran (Out)'],
                  ] as Array<[TypeFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTypeFilter(key)}
                    className={`h-7 flex-1 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial ${
                      typeFilter === key
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter kategori keuangan"
                  className="h-9 min-w-[135px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-slate-900 focus:outline-none sm:flex-initial"
                >
                  <option value="ALL">Semua Kategori</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  aria-label="Filter akun kas"
                  className="h-9 min-w-[135px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-slate-900 focus:outline-none sm:flex-initial"
                >
                  <option value="ALL">Semua Akun Kas</option>
                  {availableAccounts.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                </select>

                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari deskripsi, order, catatan..."
                    className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center text-xs text-slate-500">
                {entries.length === 0
                  ? 'Belum ada transaksi tercatat di buku kas. Klik "Catat Pemasukan" atau tarik otomatis dari data order.'
                  : 'Tidak ada transaksi yang sesuai dengan filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="px-4 py-2.5 font-medium">Tanggal</th>
                      <th className="px-3 py-2.5 font-medium">Tipe</th>
                      <th className="px-3 py-2.5 font-medium">
                        Kategori &amp; Deskripsi
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        Akun / Metode
                      </th>
                      <th className="px-3 py-2.5 text-right font-medium">
                        Nominal
                      </th>
                      <th className="px-4 py-2.5 text-right font-medium">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEntries.map((entry) => {
                      const isIn = entry.tipe === 'IN';
                      return (
                        <tr
                          key={`${entry.rowNumber}-${entry.id}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {entry.tanggal}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                isIn ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {isIn ? (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              )}
                              {isIn ? 'Masuk (IN)' : 'Keluar (OUT)'}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-medium text-slate-900">
                              {entry.deskripsi}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              <span>{entry.kategori}</span>
                              {entry.ref_order_id && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">
                                    Order #{entry.ref_order_id}
                                  </span>
                                </>
                              )}
                              {entry.catatan && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate max-w-xs">
                                    {entry.catatan}
                                  </span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                            <div className="font-medium text-slate-800">
                              {entry.akun_kas}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {entry.metode}
                            </div>
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                              isIn ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {isIn ? '+' : '-'}
                            {formatRupiah(entry.nominal)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditForm(entry)}
                                className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteFinanceEntry(entry)}
                                aria-label={`Hapus transaksi ${entry.deskripsi}`}
                                className="inline-flex h-7 items-center rounded border border-red-200 bg-white px-2 text-[11px] font-medium text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Laporan Laba Rugi */}
      {subTab === 'pnl' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-200 bg-white lg:col-span-7">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Laporan Laba Rugi &amp; Arus Kas per Kategori
              </h3>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3">
                <div className="font-semibold text-emerald-800">
                  A. Pemasukan (Cash In)
                </div>
                {metrics.inBreakdown.length === 0 ? (
                  <div className="mt-2 text-slate-400">
                    Belum ada pemasukan tercatat pada periode ini.
                  </div>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {metrics.inBreakdown.map(([cat, amt]) => (
                      <div
                        key={cat}
                        className="flex items-center justify-between text-slate-700"
                      >
                        <span>{cat}</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(amt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 font-semibold text-emerald-700">
                  <span>Total Pemasukan</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(metrics.totalIn)}
                  </span>
                </div>
              </div>

              <div className="px-5 py-3">
                <div className="font-semibold text-red-700">
                  B. Pengeluaran &amp; Belanja (Cash Out)
                </div>
                {metrics.outBreakdown.length === 0 ? (
                  <div className="mt-2 text-slate-400">
                    Belum ada pengeluaran tercatat pada periode ini.
                  </div>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {metrics.outBreakdown.map(([cat, amt]) => (
                      <div
                        key={cat}
                        className="flex items-center justify-between text-slate-700"
                      >
                        <span>{cat}</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(amt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 font-semibold text-red-600">
                  <span>Total Pengeluaran</span>
                  <span className="font-mono tabular-nums">
                    ({formatRupiah(metrics.totalOut)})
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between bg-slate-50 px-5 py-4 text-sm font-semibold">
                <span className="text-slate-900">
                  Surplus / Laba Bersih Kas (A - B)
                </span>
                <span
                  className={`font-mono text-base font-bold tabular-nums ${
                    metrics.netCashflow < 0
                      ? 'text-red-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {formatRupiah(metrics.netCashflow)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white lg:col-span-5">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Rekonsiliasi Penjualan Order vs Buku Kas
              </h3>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  Estimasi Omzet Order Aktif (periode ini)
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatRupiah(orderRevenueInPeriod)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  Pemasukan Tercatat di Buku Kas
                </span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {formatRupiah(metrics.totalIn)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                <span className="font-medium text-slate-700">
                  Order Aktif Belum Masuk Buku Kas
                </span>
                <span className="font-mono font-semibold text-amber-700 tabular-nums">
                  {unrecordedOrders.length} order
                </span>
              </div>
              {unrecordedOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSubTab('sync_orders')}
                  className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  Tarik {unrecordedOrders.length} Order ke Buku Kas
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Sync from Orders */}
      {subTab === 'sync_orders' && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Tarik Pemasukan Otomatis dari Daftar Order
              </h3>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <select
                value={syncAkun}
                onChange={(e) => setSyncAkun(e.target.value)}
                aria-label="Akun kas tujuan"
                className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 sm:flex-initial"
              >
                {CASH_ACCOUNTS.map((a) => (
                  <option key={a} value={a}>
                    Akun: {a}
                  </option>
                ))}
              </select>
              <select
                value={syncMetode}
                onChange={(e) => setSyncMetode(e.target.value)}
                aria-label="Metode pembayaran"
                className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 sm:flex-initial"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedOrderIds.length === 0 || isSyncing}
                onClick={handleBatchSyncOrders}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap sm:w-auto"
              >
                <Plus className="h-3.5 w-3.5" />
                Catat {selectedOrderIds.length} Order Terpilih
              </button>
            </div>
          </div>

          {unrecordedOrders.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Semua pesanan aktif sudah tercatat di buku kas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-3 py-2.5 w-10">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua order"
                        checked={
                          selectedOrderIds.length > 0 &&
                          selectedOrderIds.length === unrecordedOrders.length
                        }
                        onChange={(e) =>
                          setSelectedOrderIds(
                            e.target.checked
                              ? unrecordedOrders.map((x) => x.order.id)
                              : []
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                    </th>
                    <th className="px-3 py-2.5 font-medium">Order</th>
                    <th className="px-3 py-2.5 font-medium">Tanggal</th>
                    <th className="px-3 py-2.5 font-medium">
                      Pelanggan &amp; Item
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Total Tagihan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unrecordedOrders.map(({ order, totalTagihan }) => {
                    const checked = selectedOrderIds.includes(order.id);
                    return (
                      <tr key={order.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedOrderIds((prev) =>
                                e.target.checked
                                  ? [...prev, order.id]
                                  : prev.filter((id) => id !== order.id)
                              );
                            }}
                            aria-label={`Pilih order #${order.id}`}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 tabular-nums">
                          #{order.id}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {order.dateIso || order.tanggal}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">
                            {order.customer}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {order.items
                              .map((i) => `${i.nama_item} x${i.qty}`)
                              .join(', ')}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatRupiah(totalTagihan)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Transaction Form Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="finance-form-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <h3
                id="finance-form-title"
                className="truncate pr-2 text-base font-semibold text-slate-900"
              >
                {editingEntry
                  ? `Edit Transaksi #${editingEntry.id}`
                  : 'Catat Transaksi Keuangan'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup form"
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitForm}
              className="flex-1 overflow-y-auto space-y-4 p-4 text-xs sm:p-6"
            >
              <div className="grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setFormTipe('IN');
                    if (OUT_CATEGORIES.includes(formKategori)) {
                      setFormKategori(IN_CATEGORIES[0]);
                    }
                  }}
                  className={`h-8 rounded font-semibold transition-colors ${
                    formTipe === 'IN'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Pemasukan (IN)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormTipe('OUT');
                    if (IN_CATEGORIES.includes(formKategori)) {
                      setFormKategori(OUT_CATEGORIES[0]);
                    }
                  }}
                  className={`h-8 rounded font-semibold transition-colors ${
                    formTipe === 'OUT'
                      ? 'bg-white text-red-600 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Pengeluaran (OUT)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    value={formTanggal}
                    onChange={(e) => setFormTanggal(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Kategori *
                  </label>
                  <select
                    value={formKategori}
                    onChange={(e) => setFormKategori(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {(formTipe === 'IN' ? IN_CATEGORIES : OUT_CATEGORIES).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Deskripsi Transaksi *
                </label>
                <input
                  type="text"
                  value={formDeskripsi}
                  onChange={(e) => setFormDeskripsi(e.target.value)}
                  placeholder={
                    formTipe === 'IN'
                      ? 'Contoh: Pembayaran Order #108 - Andi'
                      : 'Contoh: Beli Susu UHT 2 Karton & Botol 250ML'
                  }
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Nominal (Rp) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={formNominal}
                    onChange={(e) => setFormNominal(e.target.value)}
                    placeholder="50000"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-right font-mono text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Akun Kas
                  </label>
                  <select
                    value={formAkun}
                    onChange={(e) => setFormAkun(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900"
                  >
                    {CASH_ACCOUNTS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Metode
                  </label>
                  <select
                    value={formMetode}
                    onChange={(e) => setFormMetode(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Ref. Order ID (opsional)
                  </label>
                  <input
                    type="text"
                    value={formRefOrder}
                    onChange={(e) => setFormRefOrder(e.target.value)}
                    placeholder="Contoh: 108"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Catatan (opsional)
                  </label>
                  <input
                    type="text"
                    value={formCatatan}
                    onChange={(e) => setFormCatatan(e.target.value)}
                    placeholder="No. nota / keterangan tambahan"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900 placeholder:text-slate-400"
                  />
                </div>
              </div>

              {formError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="h-9 rounded-md border border-slate-300 bg-white px-4 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-md bg-slate-900 px-5 font-semibold text-white hover:bg-slate-800"
                >
                  {editingEntry ? 'Simpan Perubahan' : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

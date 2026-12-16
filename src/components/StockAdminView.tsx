import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  ExternalLink,
  FilePlus2,
  FolderPlus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  AdminRecord,
  AdminRecordDraft,
  AdminRecordStatus,
  AdminSheetData,
  BookkeepingConnection,
  StockDraft,
  StockItem,
  StockMovementDraft,
  StockMovementSheetData,
  StockMovementType,
  StockSheetData,
} from '../types/order';
import { STARTER_SIPPINSLOW_STOCK } from '../services/bookkeepingSheets';
import { escapeCsvCell, formatRupiah, getTodayIso } from '../utils/orderUtils';

interface StockAdminViewProps {
  bookkeepingConnection: BookkeepingConnection | null;
  stockData: StockSheetData | null;
  stockLogData: StockMovementSheetData | null;
  adminData: AdminSheetData | null;
  hasAccessToken: boolean;
  onOpenSetupModal: () => void;
  onQuickInitSameSheet: () => Promise<void>;
  onAddStockItems: (drafts: StockDraft[]) => void;
  onUpdateStockItem: (item: StockItem, draft: StockDraft) => void;
  onDeleteStockItem: (item: StockItem) => void;
  onRecordStockMovement: (item: StockItem, draft: StockMovementDraft) => void;
  onAddAdminRecord: (draft: AdminRecordDraft) => void;
  onUpdateAdminRecord: (record: AdminRecord, draft: AdminRecordDraft) => void;
  onSetAdminStatus: (record: AdminRecord, status: AdminRecordStatus) => void;
  onDeleteAdminRecord: (record: AdminRecord) => void;
}

type SubTab = 'stock' | 'movements' | 'admin';
type StockStatusFilter = 'all' | 'low' | 'ok';

const STOCK_CATEGORIES = ['Bahan Baku', 'Kemasan', 'Perlengkapan', 'Lainnya'];
const STOCK_UNITS = ['pcs', 'botol', 'gram', 'kg', 'ml', 'liter', 'kotak', 'pack'];
const ADMIN_TYPES = [
  'Tugas / Checklist',
  'Tagihan / Hutang',
  'Piutang / Tempo',
  'Arsip / SOP',
];
const ADMIN_STATUSES: AdminRecordStatus[] = [
  'Belum Selesai',
  'Proses',
  'Selesai',
];

export const StockAdminView: React.FC<StockAdminViewProps> = ({
  bookkeepingConnection,
  stockData,
  stockLogData,
  adminData,
  hasAccessToken,
  onOpenSetupModal,
  onQuickInitSameSheet,
  onAddStockItems,
  onUpdateStockItem,
  onDeleteStockItem,
  onRecordStockMovement,
  onAddAdminRecord,
  onUpdateAdminRecord,
  onSetAdminStatus,
  onDeleteAdminRecord,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('stock');
  const [quickInitBusy, setQuickInitBusy] = useState(false);

  // Stock Filters
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategory, setStockCategory] = useState('ALL');
  const [stockStatus, setStockStatus] = useState<StockStatusFilter>('all');

  // Stock Item Form Modal
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [editingStock, setEditingStock] = useState<StockItem | null>(null);
  const [stKode, setStKode] = useState('');
  const [stNama, setStNama] = useState('');
  const [stKategori, setStKategori] = useState(STOCK_CATEGORIES[0]);
  const [stSatuan, setStSatuan] = useState(STOCK_UNITS[0]);
  const [stQty, setStQty] = useState('0');
  const [stMin, setStMin] = useState('10');
  const [stHarga, setStHarga] = useState('0');
  const [stSupplier, setStSupplier] = useState('');
  const [stError, setStError] = useState<string | null>(null);

  // Stock Mutation Modal
  const [mutItem, setMutItem] = useState<StockItem | null>(null);
  const [mutType, setMutType] = useState<StockMovementType>('MASUK');
  const [mutTanggal, setMutTanggal] = useState(getTodayIso());
  const [mutQty, setMutQty] = useState('1');
  const [mutBiaya, setMutBiaya] = useState('0');
  const [mutKet, setMutKet] = useState('');
  const [mutRecordExpense, setMutRecordExpense] = useState(true);
  const [mutAkunKas, setMutAkunKas] = useState('Bank Jago');
  const [mutError, setMutError] = useState<string | null>(null);

  // Movement log search
  const [logSearch, setLogSearch] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<'ALL' | StockMovementType>(
    'ALL'
  );

  // Admin filters & form modal
  const [adminSearch, setAdminSearch] = useState('');
  const [adminTypeFilter, setAdminTypeFilter] = useState('ALL');
  const [adminStatusFilter, setAdminStatusFilter] = useState<'ALL' | AdminRecordStatus>('ALL');
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminRecord | null>(null);
  const [adTanggal, setAdTanggal] = useState(getTodayIso());
  const [adJenis, setAdJenis] = useState(ADMIN_TYPES[0]);
  const [adJudul, setAdJudul] = useState('');
  const [adPihak, setAdPihak] = useState('');
  const [adNominal, setAdNominal] = useState('0');
  const [adTempo, setAdTempo] = useState('');
  const [adStatus, setAdStatus] = useState<AdminRecordStatus>('Belum Selesai');
  const [adCatatan, setAdCatatan] = useState('');
  const [adError, setAdError] = useState<string | null>(null);

  const stockItems = useMemo(() => stockData?.items ?? [], [stockData]);
  const movements = useMemo(() => stockLogData?.movements ?? [], [stockLogData]);
  const adminRecords = useMemo(() => adminData?.records ?? [], [adminData]);

  const stockSummary = useMemo(() => {
    let lowCount = 0;
    let totalAsset = 0;
    for (const item of stockItems) {
      if (item.stok_saat_ini <= item.stok_minimum) {
        lowCount += 1;
      }
      totalAsset += item.stok_saat_ini * item.harga_beli_satuan;
    }
    return {
      totalSku: stockItems.length,
      lowCount,
      safeCount: stockItems.length - lowCount,
      totalAsset,
    };
  }, [stockItems]);

  const filteredStockItems = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return stockItems.filter((item) => {
      if (stockCategory !== 'ALL' && item.kategori !== stockCategory) {
        return false;
      }
      const isLow = item.stok_saat_ini <= item.stok_minimum;
      if (stockStatus === 'low' && !isLow) return false;
      if (stockStatus === 'ok' && isLow) return false;
      if (!q) return true;
      return (
        item.nama_item.toLowerCase().includes(q) ||
        item.kode.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q)
      );
    });
  }, [stockItems, stockSearch, stockCategory, stockStatus]);

  const filteredMovements = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return movements.filter((m) => {
      if (logTypeFilter !== 'ALL' && m.tipe !== logTypeFilter) return false;
      if (!q) return true;
      return (
        m.nama_item.toLowerCase().includes(q) ||
        m.keterangan.toLowerCase().includes(q)
      );
    });
  }, [movements, logSearch, logTypeFilter]);

  const adminSummary = useMemo(() => {
    let openCount = 0;
    let totalTagihan = 0;
    let totalPiutang = 0;
    for (const r of adminRecords) {
      if (r.status !== 'Selesai') {
        openCount += 1;
        if (r.jenis.toLowerCase().includes('tagihan') || r.jenis.toLowerCase().includes('hutang')) {
          totalTagihan += r.nominal;
        } else if (r.jenis.toLowerCase().includes('piutang')) {
          totalPiutang += r.nominal;
        }
      }
    }
    return {
      total: adminRecords.length,
      openCount,
      doneCount: adminRecords.length - openCount,
      totalTagihan,
      totalPiutang,
    };
  }, [adminRecords]);

  const filteredAdminRecords = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    return adminRecords.filter((r) => {
      if (adminTypeFilter !== 'ALL' && r.jenis !== adminTypeFilter) return false;
      if (adminStatusFilter !== 'ALL' && r.status !== adminStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.judul.toLowerCase().includes(q) ||
        r.pihak_terkait.toLowerCase().includes(q) ||
        r.catatan.toLowerCase().includes(q)
      );
    });
  }, [adminRecords, adminSearch, adminTypeFilter, adminStatusFilter]);

  const todayIso = getTodayIso();

  const openAddStockModal = () => {
    setEditingStock(null);
    setStKode('');
    setStNama('');
    setStKategori(STOCK_CATEGORIES[0]);
    setStSatuan(STOCK_UNITS[0]);
    setStQty('0');
    setStMin('10');
    setStHarga('0');
    setStSupplier('');
    setStError(null);
    setStockModalOpen(true);
  };

  const openEditStockModal = (item: StockItem) => {
    setEditingStock(item);
    setStKode(item.kode);
    setStNama(item.nama_item);
    setStKategori(item.kategori);
    setStSatuan(item.satuan);
    setStQty(String(item.stok_saat_ini));
    setStMin(String(item.stok_minimum));
    setStHarga(String(item.harga_beli_satuan));
    setStSupplier(item.supplier);
    setStError(null);
    setStockModalOpen(true);
  };

  const handleSubmitStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stNama.trim()) {
      setStError('Nama item stok wajib diisi.');
      return;
    }
    const draft: StockDraft = {
      kode: stKode.trim().toUpperCase(),
      nama_item: stNama.trim(),
      kategori: stKategori,
      satuan: stSatuan,
      stok_saat_ini: Math.max(0, Number(stQty) || 0),
      stok_minimum: Math.max(0, Number(stMin) || 0),
      harga_beli_satuan: Math.max(0, Math.round(Number(stHarga) || 0)),
      supplier: stSupplier.trim(),
      update_terakhir: todayIso,
    };

    if (editingStock) {
      onUpdateStockItem(editingStock, draft);
    } else {
      onAddStockItems([draft]);
    }
    setStockModalOpen(false);
  };

  const openMutationModal = (item: StockItem, tipe: StockMovementType) => {
    setMutItem(item);
    setMutType(tipe);
    setMutTanggal(todayIso);
    const defaultQty = tipe === 'OPNAME' ? item.stok_saat_ini : 1;
    setMutQty(String(defaultQty));
    setMutBiaya(
      tipe === 'MASUK' ? String(Math.round(defaultQty * item.harga_beli_satuan)) : '0'
    );
    setMutKet('');
    setMutRecordExpense(tipe === 'MASUK');
    setMutAkunKas('Bank Jago');
    setMutError(null);
  };

  const handleSubmitMutation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mutItem) return;
    const qtyVal = Number(mutQty);
    if (!Number.isFinite(qtyVal) || (mutType !== 'OPNAME' && qtyVal <= 0) || (mutType === 'OPNAME' && qtyVal < 0)) {
      setMutError(
        mutType === 'OPNAME'
          ? 'Jumlah stok fisik tidak boleh negatif.'
          : 'Jumlah mutasi harus lebih dari 0.'
      );
      return;
    }

    let nextStock = mutItem.stok_saat_ini;
    let loggedQty = qtyVal;

    if (mutType === 'MASUK') {
      nextStock = mutItem.stok_saat_ini + qtyVal;
    } else if (mutType === 'KELUAR') {
      if (qtyVal > mutItem.stok_saat_ini) {
        setMutError(
          `Stok keluar (${qtyVal}) melebihi stok tersedia (${mutItem.stok_saat_ini} ${mutItem.satuan}).`
        );
        return;
      }
      nextStock = mutItem.stok_saat_ini - qtyVal;
    } else {
      nextStock = qtyVal;
      loggedQty = qtyVal - mutItem.stok_saat_ini;
    }

    const biayaNum = Math.max(0, Math.round(Number(mutBiaya) || 0));
    onRecordStockMovement(mutItem, {
      tanggal: mutTanggal || todayIso,
      stok_id: mutItem.id,
      nama_item: mutItem.nama_item,
      tipe: mutType,
      qty: loggedQty,
      stok_sesudah: nextStock,
      total_biaya: biayaNum,
      keterangan: mutKet.trim(),
      recordExpense: mutType === 'MASUK' && mutRecordExpense && biayaNum > 0,
      akun_kas: mutAkunKas,
      metode: mutAkunKas === 'Kas Tunai' ? 'Tunai / Cash' : 'Transfer Bank',
    });
    setMutItem(null);
  };

  const openAddAdminModal = () => {
    setEditingAdmin(null);
    setAdTanggal(todayIso);
    setAdJenis(ADMIN_TYPES[0]);
    setAdJudul('');
    setAdPihak('');
    setAdNominal('0');
    setAdTempo('');
    setAdStatus('Belum Selesai');
    setAdCatatan('');
    setAdError(null);
    setAdminModalOpen(true);
  };

  const openEditAdminModal = (record: AdminRecord) => {
    setEditingAdmin(record);
    setAdTanggal(record.tanggal || todayIso);
    setAdJenis(record.jenis || ADMIN_TYPES[0]);
    setAdJudul(record.judul);
    setAdPihak(record.pihak_terkait);
    setAdNominal(String(record.nominal));
    setAdTempo(record.jatuh_tempo);
    setAdStatus(record.status);
    setAdCatatan(record.catatan);
    setAdError(null);
    setAdminModalOpen(true);
  };

  const handleSubmitAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adJudul.trim()) {
      setAdError('Judul tugas / agenda administrasi wajib diisi.');
      return;
    }
    const draft: AdminRecordDraft = {
      tanggal: adTanggal || todayIso,
      jenis: adJenis,
      judul: adJudul.trim(),
      pihak_terkait: adPihak.trim(),
      nominal: Math.max(0, Math.round(Number(adNominal) || 0)),
      jatuh_tempo: adTempo.trim(),
      status: adStatus,
      catatan: adCatatan.trim(),
    };
    if (editingAdmin) {
      onUpdateAdminRecord(editingAdmin, draft);
    } else {
      onAddAdminRecord(draft);
    }
    setAdminModalOpen(false);
  };

  const handleExportStockCsv = () => {
    const headers = [
      'ID',
      'Kode',
      'Nama Item',
      'Kategori',
      'Satuan',
      'Stok Saat Ini',
      'Stok Minimum',
      'Harga Beli Satuan',
      'Nilai Aset',
      'Supplier',
      'Update Terakhir',
    ];
    const rows = filteredStockItems.map((i) =>
      [
        i.id,
        i.kode,
        i.nama_item,
        i.kategori,
        i.satuan,
        i.stok_saat_ini,
        i.stok_minimum,
        i.harga_beli_satuan,
        i.stok_saat_ini * i.harga_beli_satuan,
        i.supplier,
        i.update_terakhir,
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
    link.download = `SippinSlow-Stok-${todayIso}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!bookkeepingConnection || !stockData) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto max-w-lg space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Siapkan Pengelolaan Stok &amp; Administrasi Terstruktur
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            Kelola stok bahan baku &amp; kemasan, riwayat mutasi stok, serta
            agenda administrasi/tagihan langsung di tab Google Sheets terstruktur.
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Pengelolaan Stok &amp; Administrasi
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              Spreadsheet:{' '}
              <strong className="text-slate-700">
                {bookkeepingConnection.spreadsheetTitle}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Tab: {stockData.sheetName} / {stockLogData?.sheetName || 'mutasi_stok'} /{' '}
              {adminData?.sheetName || 'administrasi'}
            </span>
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSetupModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Atur Spreadsheet
          </button>
          {subTab === 'stock' && (
            <>
              <button
                type="button"
                onClick={handleExportStockCsv}
                disabled={filteredStockItems.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export Stok CSV
              </button>
              <button
                type="button"
                onClick={openAddStockModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Item Stok
              </button>
            </>
          )}
          {subTab === 'admin' && (
            <button
              type="button"
              onClick={openAddAdminModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Agenda Administrasi
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center gap-1 rounded-md bg-slate-200/70 p-1 sm:w-auto">
          {(
            [
              ['stock', `Stok & Bahan (${stockItems.length})`],
              ['movements', `Mutasi Stok (${movements.length})`],
              ['admin', `Administrasi (${adminSummary.openCount} aktif)`],
            ] as Array<[SubTab, string]>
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
      </div>

      {/* TAB 1: STOK & BAHAN BAKU */}
      {subTab === 'stock' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Total SKU Stok</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                {stockSummary.totalSku}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Bahan baku &amp; kemasan
              </div>
            </div>
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Stok Aman</div>
              <div className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums sm:text-2xl">
                {stockSummary.safeCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Di atas batas minimum
              </div>
            </div>
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Perlu Restock</div>
              <div
                className={`mt-1 font-mono text-lg font-semibold tabular-nums sm:text-2xl ${
                  stockSummary.lowCount > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {stockSummary.lowCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {stockSummary.lowCount > 0
                  ? 'Segera belanja ulang'
                  : 'Semua stok mencukupi'}
              </div>
            </div>
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Estimasi Nilai Aset</div>
              <div className="mt-1 break-words font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                {formatRupiah(stockSummary.totalAsset)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Berdasarkan harga beli
              </div>
            </div>
          </div>

          {/* Filter toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1 sm:w-auto">
              {(
                [
                  ['all', 'Semua'],
                  ['low', `Perlu Restock (${stockSummary.lowCount})`],
                  ['ok', `Aman (${stockSummary.safeCount})`],
                ] as Array<[StockStatusFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStockStatus(key)}
                  className={`h-7 flex-1 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial ${
                    stockStatus === key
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
                value={stockCategory}
                onChange={(e) => setStockCategory(e.target.value)}
                aria-label="Filter kategori stok"
                className="h-9 min-w-[140px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 sm:flex-initial"
              >
                <option value="ALL">Semua Kategori</option>
                {STOCK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Cari nama barang, kode, supplier..."
                  className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {filteredStockItems.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center space-y-3">
              <Package className="mx-auto h-7 w-7 text-slate-400" />
              <div className="text-xs text-slate-600">
                {stockItems.length === 0
                  ? 'Daftar stok bahan baku & kemasan masih kosong.'
                  : 'Tidak ada item stok yang cocok dengan filter.'}
              </div>
              {stockItems.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onAddStockItems(STARTER_SIPPINSLOW_STOCK)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Isi Template Stok SippinSlow (7 Item)
                  </button>
                  <button
                    type="button"
                    onClick={openAddStockModal}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Manual
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-4 py-2.5 font-medium">Item &amp; Kode</th>
                    <th className="px-3 py-2.5 font-medium">Kategori</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Stok Saat Ini
                    </th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Harga Beli
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Nilai Aset
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Mutasi &amp; Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStockItems.map((item) => {
                    const isLow = item.stok_saat_ini <= item.stok_minimum;
                    const assetValue =
                      item.stok_saat_ini * item.harga_beli_satuan;
                    return (
                      <tr
                        key={`${item.rowNumber}-${item.id}`}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {item.nama_item}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {item.kode && (
                              <span className="font-mono">{item.kode}</span>
                            )}
                            {item.supplier && (
                              <>
                                {item.kode && <span aria-hidden="true">·</span>}
                                <span>{item.supplier}</span>
                              </>
                            )}
                            {item.update_terakhir && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  Upd {item.update_terakhir}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                          {item.kategori}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {item.stok_saat_ini.toLocaleString('id-ID')}{' '}
                            {item.satuan}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Min: {item.stok_minimum.toLocaleString('id-ID')}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Perlu Restock
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Aman
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatRupiah(item.harga_beli_satuan)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatRupiah(assetValue)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openMutationModal(item, 'MASUK')}
                              className="inline-flex h-7 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              + Masuk
                            </button>
                            <button
                              type="button"
                              onClick={() => openMutationModal(item, 'KELUAR')}
                              className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              - Keluar
                            </button>
                            <button
                              type="button"
                              onClick={() => openMutationModal(item, 'OPNAME')}
                              title="Stock Opname / Penyesuaian"
                              className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              Opname
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStockModal(item)}
                              aria-label={`Edit ${item.nama_item}`}
                              className="inline-flex h-7 items-center rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteStockItem(item)}
                              aria-label={`Hapus ${item.nama_item}`}
                              className="inline-flex h-7 items-center rounded border border-red-200 bg-white px-2 text-[11px] text-red-600 hover:bg-red-50"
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
      )}

      {/* TAB 2: RIWAYAT MUTASI STOK */}
      {subTab === 'movements' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1 sm:w-auto">
              {(
                [
                  ['ALL', 'Semua Mutasi'],
                  ['MASUK', 'Stok Masuk'],
                  ['KELUAR', 'Stok Keluar'],
                  ['OPNAME', 'Stock Opname'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLogTypeFilter(key)}
                  className={`h-7 flex-1 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial ${
                    logTypeFilter === key
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Cari item atau keterangan mutasi..."
                className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {filteredMovements.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center text-xs text-slate-500">
              Belum ada riwayat mutasi stok tercatat. Gunakan tombol + Masuk,
              - Keluar, atau Opname pada daftar stok.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-4 py-2.5 font-medium">Tanggal</th>
                    <th className="px-3 py-2.5 font-medium">Tipe</th>
                    <th className="px-3 py-2.5 font-medium">Item Stok</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Perubahan
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Stok Sesudah
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Biaya Beli
                    </th>
                    <th className="px-4 py-2.5 font-medium">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMovements.map((m) => (
                    <tr
                      key={`${m.rowNumber}-${m.id}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {m.tanggal}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {m.tipe === 'MASUK' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                            MASUK
                          </span>
                        ) : m.tipe === 'KELUAR' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-red-600">
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            KELUAR
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            OPNAME
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">
                        {m.nama_item}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          m.tipe === 'MASUK'
                            ? 'text-emerald-700'
                            : m.tipe === 'KELUAR'
                              ? 'text-red-600'
                              : 'text-slate-900'
                        }`}
                      >
                        {m.tipe === 'MASUK'
                          ? `+${m.qty}`
                          : m.tipe === 'KELUAR'
                            ? `-${m.qty}`
                            : m.qty >= 0
                              ? `+${m.qty}`
                              : m.qty}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                        {m.stok_sesudah.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {m.total_biaya > 0 ? formatRupiah(m.total_biaya) : '-'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {m.keterangan || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ADMINISTRASI TERSTRUKTUR */}
      {subTab === 'admin' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Agenda / Catatan</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-2xl">
                {adminSummary.total}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {adminSummary.doneCount} selesai · {adminSummary.openCount}{' '}
                berjalan
              </div>
            </div>
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Perlu Tindak Lanjut</div>
              <div className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums sm:text-2xl">
                {adminSummary.openCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Tugas &amp; dokumen aktif
              </div>
            </div>
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">
                Tagihan / Hutang Aktif
              </div>
              <div className="mt-1 break-words font-mono text-lg font-semibold text-red-600 tabular-nums sm:text-2xl">
                {formatRupiah(adminSummary.totalTagihan)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Belum dibayar lunas
              </div>
            </div>
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="text-xs text-slate-500">Piutang / Tempo Aktif</div>
              <div className="mt-1 break-words font-mono text-lg font-semibold text-emerald-700 tabular-nums sm:text-2xl">
                {formatRupiah(adminSummary.totalPiutang)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Menunggu pelunasan
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1 sm:w-auto">
              {(
                [
                  ['ALL', 'Semua Status'],
                  ['Belum Selesai', 'Belum Selesai'],
                  ['Proses', 'Proses'],
                  ['Selesai', 'Selesai'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAdminStatusFilter(key)}
                  className={`h-7 flex-1 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:flex-initial ${
                    adminStatusFilter === key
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
                value={adminTypeFilter}
                onChange={(e) => setAdminTypeFilter(e.target.value)}
                aria-label="Filter jenis administrasi"
                className="h-9 min-w-[140px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 sm:flex-initial"
              >
                <option value="ALL">Semua Jenis</option>
                {ADMIN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Cari judul, vendor, catatan..."
                  className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {filteredAdminRecords.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center space-y-2">
              <ClipboardCheck className="mx-auto h-7 w-7 text-slate-400" />
              <div className="text-xs text-slate-600">
                Belum ada catatan administrasi terstruktur. Gunakan tab ini untuk
                mencatat checklist tutup buku, tagihan supplier, piutang tempo,
                atau arsip operasional.
              </div>
              <button
                type="button"
                onClick={openAddAdminModal}
                className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Catatan Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-4 py-2.5 font-medium">Tanggal</th>
                    <th className="px-3 py-2.5 font-medium">
                      Jenis &amp; Agenda
                    </th>
                    <th className="px-3 py-2.5 font-medium">Pihak Terkait</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Nominal
                    </th>
                    <th className="px-3 py-2.5 font-medium">Jatuh Tempo</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAdminRecords.map((rec) => (
                    <tr
                      key={`${rec.rowNumber}-${rec.id}`}
                      className={
                        rec.status === 'Selesai'
                          ? 'bg-slate-50/50 text-slate-500'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        {rec.tanggal}
                      </td>
                      <td className="px-3 py-3">
                        <div
                          className={`font-medium ${
                            rec.status === 'Selesai'
                              ? 'line-through text-slate-500'
                              : 'text-slate-900'
                          }`}
                        >
                          {rec.judul}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {rec.jenis}
                          {rec.catatan ? ` · ${rec.catatan}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {rec.pihak_terkait || '-'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {rec.nominal > 0 ? formatRupiah(rec.nominal) : '-'}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {rec.jatuh_tempo || '-'}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <select
                          value={rec.status}
                          onChange={(e) =>
                            onSetAdminStatus(
                              rec,
                              e.target.value as AdminRecordStatus
                            )
                          }
                          aria-label={`Ubah status ${rec.judul}`}
                          className={`h-7 rounded border px-2 text-[11px] font-medium ${
                            rec.status === 'Selesai'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : rec.status === 'Proses'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-slate-300 bg-white text-slate-800'
                          }`}
                        >
                          {ADMIN_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditAdminModal(rec)}
                            className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAdminRecord(rec)}
                            aria-label={`Hapus ${rec.judul}`}
                            className="inline-flex h-7 items-center rounded border border-red-200 bg-white px-2 text-[11px] text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: Add / Edit Stock Item */}
      {stockModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-form-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <h3
                id="stock-form-title"
                className="truncate pr-2 text-base font-semibold text-slate-900"
              >
                {editingStock
                  ? `Edit Stok: ${editingStock.nama_item}`
                  : 'Tambah Item Stok Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setStockModalOpen(false)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={handleSubmitStock}
              className="flex-1 overflow-y-auto space-y-4 p-4 text-xs sm:p-6"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Kode SKU (opsional)
                  </label>
                  <input
                    type="text"
                    value={stKode}
                    onChange={(e) => setStKode(e.target.value)}
                    placeholder="KMS-250"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-slate-900 uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-medium text-slate-700">
                    Nama Bahan / Barang *
                  </label>
                  <input
                    type="text"
                    value={stNama}
                    onChange={(e) => setStNama(e.target.value)}
                    placeholder="Contoh: Susu UHT Full Cream 1L"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Kategori
                  </label>
                  <select
                    value={stKategori}
                    onChange={(e) => setStKategori(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900"
                  >
                    {STOCK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Satuan
                  </label>
                  <select
                    value={stSatuan}
                    onChange={(e) => setStSatuan(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900"
                  >
                    {STOCK_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Stok Saat Ini
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={stQty}
                    onChange={(e) => setStQty(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-right font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Stok Minimum
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={stMin}
                    onChange={(e) => setStMin(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-right font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Harga Beli / Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={stHarga}
                    onChange={(e) => setStHarga(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-right font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Supplier / Toko Langganan (opsional)
                </label>
                <input
                  type="text"
                  value={stSupplier}
                  onChange={(e) => setStSupplier(e.target.value)}
                  placeholder="Contoh: Toko Bahan Kue Jaya"
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900"
                />
              </div>

              {stError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {stError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setStockModalOpen(false)}
                  className="h-9 rounded-md border border-slate-300 bg-white px-4 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-md bg-slate-900 px-5 font-semibold text-white hover:bg-slate-800"
                >
                  {editingStock ? 'Simpan Perubahan' : 'Simpan Item Stok'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Stock Mutation (MASUK / KELUAR / OPNAME) */}
      {mutItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-mutation-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0 pr-2">
                <h3
                  id="stock-mutation-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {mutType === 'MASUK'
                    ? 'Stok Masuk (Restock)'
                    : mutType === 'KELUAR'
                      ? 'Stok Keluar (Pemakaian)'
                      : 'Stock Opname (Penyesuaian)'}
                </h3>
                <p className="truncate text-xs text-slate-500">
                  {mutItem.nama_item} · Stok saat ini:{' '}
                  <strong className="font-mono text-slate-800">
                    {mutItem.stok_saat_ini} {mutItem.satuan}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMutItem(null)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitMutation}
              className="flex-1 overflow-y-auto space-y-4 p-4 text-xs sm:p-6"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={mutTanggal}
                    onChange={(e) => setMutTanggal(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    {mutType === 'OPNAME'
                      ? `Stok Fisik Baru (${mutItem.satuan})`
                      : `Jumlah (${mutItem.satuan})`}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={mutQty}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMutQty(val);
                      if (mutType === 'MASUK') {
                        const n = Math.max(0, Number(val) || 0);
                        setMutBiaya(
                          String(Math.round(n * mutItem.harga_beli_satuan))
                        );
                      }
                    }}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-right font-mono text-slate-900"
                  />
                </div>
              </div>

              {mutType === 'MASUK' && (
                <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">
                      Total Biaya Belanja (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={mutBiaya}
                      onChange={(e) => setMutBiaya(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-right font-mono text-slate-900"
                    />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={mutRecordExpense}
                      onChange={(e) => setMutRecordExpense(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                    />
                    <span>
                      Catat otomatis sebagai Pengeluaran (OUT) di tab keuangan
                    </span>
                  </label>
                  {mutRecordExpense && (
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">
                        Sumber Akun Kas
                      </label>
                      <select
                        value={mutAkunKas}
                        onChange={(e) => setMutAkunKas(e.target.value)}
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-slate-800"
                      >
                        <option value="Bank Jago">Bank Jago</option>
                        <option value="Kas Tunai">Kas Tunai</option>
                        <option value="QRIS">QRIS</option>
                        <option value="Lainnya">Lainnya</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={mutKet}
                  onChange={(e) => setMutKet(e.target.value)}
                  placeholder={
                    mutType === 'MASUK'
                      ? 'Restock mingguan dari supplier'
                      : mutType === 'KELUAR'
                        ? 'Pemakaian produksi harian'
                        : 'Hasil hitung stok fisik gudang'
                  }
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900"
                />
              </div>

              {mutError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {mutError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setMutItem(null)}
                  className="h-9 rounded-md border border-slate-300 bg-white px-4 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-md bg-slate-900 px-5 font-semibold text-white hover:bg-slate-800"
                >
                  Simpan Mutasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Add / Edit Admin Record */}
      {adminModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-form-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <h3
                id="admin-form-title"
                className="truncate pr-2 text-base font-semibold text-slate-900"
              >
                {editingAdmin
                  ? `Edit Agenda #${editingAdmin.id}`
                  : 'Catat Agenda / Administrasi Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitAdmin}
              className="flex-1 overflow-y-auto space-y-4 p-4 text-xs sm:p-6"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Tanggal Catat
                  </label>
                  <input
                    type="date"
                    value={adTanggal}
                    onChange={(e) => setAdTanggal(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Jenis Administrasi
                  </label>
                  <select
                    value={adJenis}
                    onChange={(e) => setAdJenis(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900"
                  >
                    {ADMIN_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Judul / Agenda / Dokumen *
                </label>
                <input
                  type="text"
                  value={adJudul}
                  onChange={(e) => setAdJudul(e.target.value)}
                  placeholder="Contoh: Pelunasan invoice botol ke Supplier Kemasan"
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Pihak Terkait / PIC
                  </label>
                  <input
                    type="text"
                    value={adPihak}
                    onChange={(e) => setAdPihak(e.target.value)}
                    placeholder="Contoh: Vendor / Customer"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Nominal (Rp, opsional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={adNominal}
                    onChange={(e) => setAdNominal(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-right font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Jatuh Tempo (opsional)
                  </label>
                  <input
                    type="date"
                    value={adTempo}
                    onChange={(e) => setAdTempo(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Status
                  </label>
                  <select
                    value={adStatus}
                    onChange={(e) =>
                      setAdStatus(e.target.value as AdminRecordStatus)
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-slate-900"
                  >
                    {ADMIN_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Catatan / Tindak Lanjut
                </label>
                <textarea
                  rows={2}
                  value={adCatatan}
                  onChange={(e) => setAdCatatan(e.target.value)}
                  placeholder="Detail nomor rekening, no. resi, atau keterangan arsip..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>

              {adError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {adError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(false)}
                  className="h-9 rounded-md border border-slate-300 bg-white px-4 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-md bg-slate-900 px-5 font-semibold text-white hover:bg-slate-800"
                >
                  {editingAdmin ? 'Simpan Perubahan' : 'Simpan Agenda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

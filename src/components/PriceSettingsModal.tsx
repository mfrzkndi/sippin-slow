import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Plus,
  Power,
  QrCode,
  Search,
  Table2,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  MenuPriceMap,
  PaymentSettings,
  PriceItemDraft,
  PriceSheetData,
  PriceSheetItem,
} from '../types/order';
import { DEFAULT_MENU_ITEMS, formatRupiah } from '../utils/orderUtils';
import {
  parseEmvQrisInfo,
  probeStaticQrisUrl,
  processUploadedQrisImage,
  sanitizeSafeImageSrc,
} from '../utils/qrisUtils';

type ModalTab = 'prices' | 'store';
type StatusFilter = 'all' | 'active' | 'inactive';

interface PriceSettingsModalProps {
  isOpen: boolean;
  hasSheetConnection: boolean;
  canSync: boolean;
  isReconnecting?: boolean;
  onReconnectSheets?: () => void;
  priceSheetData: PriceSheetData | null;
  menuPrices: MenuPriceMap;
  paymentSettings: PaymentSettings;
  knownMenuNames: string[];
  onSaveLocalSettings: (
    prices: MenuPriceMap,
    settings: PaymentSettings
  ) => Promise<void> | void;
  onCreatePriceSheet: () => void;
  onAddPriceItem: (draft: PriceItemDraft) => void;
  onUpdatePriceItem: (item: PriceSheetItem, draft: PriceItemDraft) => void;
  onTogglePriceItemActive: (item: PriceSheetItem) => void;
  onDeletePriceItem: (item: PriceSheetItem) => void;
  onClose: () => void;
}

function calcMargin(harga: number, hpp: number): {
  profit: number;
  percent: number | null;
} {
  const profit = harga - hpp;
  if (harga <= 0) return { profit, percent: null };
  return {
    profit,
    percent: Math.round((profit / harga) * 100),
  };
}

export const PriceSettingsModal: React.FC<PriceSettingsModalProps> = ({
  isOpen,
  hasSheetConnection,
  canSync,
  isReconnecting = false,
  onReconnectSheets,
  priceSheetData,
  menuPrices,
  paymentSettings,
  knownMenuNames,
  onSaveLocalSettings,
  onCreatePriceSheet,
  onAddPriceItem,
  onUpdatePriceItem,
  onTogglePriceItemActive,
  onDeletePriceItem,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('prices');
  const [pricesDraft, setPricesDraft] = useState<MenuPriceMap>({
    ...menuPrices,
  });
  const [settingsDraft, setSettingsDraft] = useState<PaymentSettings>({
    ...paymentSettings,
  });
  const [isStoreDirty, setIsStoreDirty] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSettingsError, setSaveSettingsError] = useState<string | null>(null);

  // Price sheet controls
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Add item form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newHarga, setNewHarga] = useState<string>('');
  const [newHpp, setNewHpp] = useState<string>('');
  const [newActive, setNewActive] = useState(true);
  const [addError, setAddError] = useState<string | null>(null);

  // Inline row editing state
  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editHarga, setEditHarga] = useState<string>('0');
  const [editHpp, setEditHpp] = useState<string>('0');
  const [editActive, setEditActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isProcessingQris, setIsProcessingQris] = useState(false);
  const [qrisUploadError, setQrisUploadError] = useState<string | null>(null);
  const [staticQrisUrl, setStaticQrisUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || isStoreDirty) return;
    setSettingsDraft({ ...paymentSettings });
  }, [isOpen, isStoreDirty, paymentSettings]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    probeStaticQrisUrl().then((url) => {
      if (!cancelled) setStaticQrisUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const sheetItems = useMemo(
    () => priceSheetData?.items ?? [],
    [priceSheetData]
  );

  const priceCounts = useMemo(() => {
    const active = sheetItems.filter((i) => i.isActive).length;
    return {
      all: sheetItems.length,
      active,
      inactive: sheetItems.length - active,
    };
  }, [sheetItems]);

  const filteredSheetItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sheetItems.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;
      if (!q) return true;
      return item.nama_item.toLowerCase().includes(q);
    });
  }, [sheetItems, searchQuery, statusFilter]);

  if (!isOpen) return null;

  const allLocalItems = Array.from(
    new Set([
      ...DEFAULT_MENU_ITEMS,
      ...knownMenuNames,
      ...Object.keys(pricesDraft),
    ])
  );

  const handleSubmitStoreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingSettings) return;
    setIsSavingSettings(true);
    setSaveSettingsError(null);
    try {
      await onSaveLocalSettings(pricesDraft, settingsDraft);
      setIsStoreDirty(false);
      onClose();
    } catch (err) {
      setSaveSettingsError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan & menyinkronkan pengaturan toko ke Google Sheets.'
      );
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleUploadQrisFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsProcessingQris(true);
    setQrisUploadError(null);
    try {
      const processed = await processUploadedQrisImage(file);
      setIsStoreDirty(true);
      setSettingsDraft((prev) => ({
        ...prev,
        qrisImageDataUrl: processed.dataUrl,
        qrisPayload: processed.qrisPayload ?? '',
      }));
    } catch (err) {
      setQrisUploadError(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto QRIS. Gunakan format PNG/JPG.'
      );
    } finally {
      setIsProcessingQris(false);
    }
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newName.trim().toUpperCase();
    if (!cleanedName) {
      setAddError('Nama item wajib diisi.');
      return;
    }
    const hargaNum = Math.max(0, Number(newHarga) || 0);
    const hppNum = Math.max(0, Number(newHpp) || 0);
    setAddError(null);

    onAddPriceItem({
      nama_item: cleanedName,
      harga: hargaNum,
      hpp: hppNum,
      isActive: newActive,
    });

    setNewName('');
    setNewHarga('');
    setNewHpp('');
    setNewActive(true);
    setShowAddForm(false);
  };

  const startEditingRow = (item: PriceSheetItem) => {
    setEditingRowNumber(item.rowNumber);
    setEditName(item.nama_item);
    setEditHarga(String(item.harga));
    setEditHpp(String(item.hpp));
    setEditActive(item.isActive);
    setEditError(null);
  };

  const handleSaveRowEdit = (item: PriceSheetItem) => {
    const cleanedName = editName.trim().toUpperCase();
    if (!cleanedName) {
      setEditError('Nama item wajib diisi.');
      return;
    }
    setEditError(null);
    onUpdatePriceItem(item, {
      rowNumber: item.rowNumber,
      nama_item: cleanedName,
      harga: Math.max(0, Number(editHarga) || 0),
      hpp: Math.max(0, Number(editHpp) || 0),
      isActive: editActive,
      rawRow: item.rawRow,
    });
    setEditingRowNumber(null);
  };

  const addPreviewMargin = calcMargin(
    Math.max(0, Number(newHarga) || 0),
    Math.max(0, Number(newHpp) || 0)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="price-settings-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2
              id="price-settings-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              Harga Menu, HPP &amp; Rekening Pembayaran
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {priceSheetData
                ? `Terhubung langsung ke sheet "${priceSheetData.schema.sheetName}" di Google Sheets`
                : 'Atur daftar harga menu, HPP, dan informasi rekening invoice'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 pt-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('prices')}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'prices'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Harga &amp; HPP ({priceSheetData ? sheetItems.length : allLocalItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('store')}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'store'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            Identitas Toko &amp; Rekening
          </button>
        </div>

        {/* Body */}
        {activeTab === 'prices' ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            {hasSheetConnection && !canSync && onReconnectSheets && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:px-6">
                <span>
                  Akses Google Sheets perlu diaktifkan ulang setelah refresh tab
                  untuk menyinkronkan &amp; menyimpan perubahan harga.
                </span>
                <button
                  type="button"
                  onClick={onReconnectSheets}
                  disabled={isReconnecting}
                  className="rounded border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap"
                >
                  {isReconnecting
                    ? 'Menghubungkan...'
                    : 'Aktifkan Sinkronisasi'}
                </button>
              </div>
            )}
            {hasSheetConnection && priceSheetData ? (
              <div className="flex-1 overflow-y-auto space-y-4 p-4 sm:p-6">
                {/* Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <div className="relative w-full sm:w-52">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama item..."
                        className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    <div className="flex w-full flex-wrap rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs sm:w-auto">
                      {(
                        [
                          ['all', `Semua (${priceCounts.all})`],
                          ['active', `Aktif (${priceCounts.active})`],
                          ['inactive', `Nonaktif (${priceCounts.inactive})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStatusFilter(key)}
                          className={`flex-1 rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap sm:flex-initial ${
                            statusFilter === key
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm((prev) => !prev);
                      setAddError(null);
                    }}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap sm:w-auto"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {showAddForm ? 'Tutup Form' : 'Tambah Item'}
                  </button>
                </div>

                {/* Add Item Inline Form */}
                {showAddForm && (
                  <form
                    onSubmit={handleSubmitAdd}
                    className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        Tambah Item Baru ke Sheet &ldquo;{priceSheetData.schema.sheetName}&rdquo;
                      </span>
                      {(Number(newHarga) > 0 || Number(newHpp) > 0) && (
                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                          Margin: {formatRupiah(addPreviewMargin.profit)}
                          {addPreviewMargin.percent !== null
                            ? ` (${addPreviewMargin.percent}%)`
                            : ''}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor="new-price-item-name"
                          className="mb-1 block text-[11px] font-medium text-slate-700"
                        >
                          Nama Item *
                        </label>
                        <input
                          id="new-price-item-name"
                          type="text"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="Contoh: MATCHA LATTE 250ML"
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor="new-price-item-harga"
                          className="mb-1 block text-[11px] font-medium text-slate-700"
                        >
                          Harga Jual (Rp)
                        </label>
                        <input
                          id="new-price-item-harga"
                          type="number"
                          min={0}
                          step={1}
                          value={newHarga}
                          onChange={(e) => setNewHarga(e.target.value)}
                          placeholder="18000"
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor="new-price-item-hpp"
                          className="mb-1 block text-[11px] font-medium text-slate-700"
                        >
                          HPP (Rp)
                        </label>
                        <input
                          id="new-price-item-hpp"
                          type="number"
                          min={0}
                          step={1}
                          value={newHpp}
                          onChange={(e) => setNewHpp(e.target.value)}
                          placeholder="8500"
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-end sm:col-span-2">
                        <label className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={newActive}
                            onChange={(e) => setNewActive(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                          />
                          Aktif
                        </label>
                      </div>
                    </div>

                    {addError && (
                      <div className="text-xs font-medium text-red-600">
                        {addError}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddForm(false)}
                        className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="h-8 rounded-md bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        Tambah Item
                      </button>
                    </div>
                  </form>
                )}

                {editError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                    {editError}
                  </div>
                )}

                {/* Sheet Items Table */}
                {filteredSheetItems.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-500">
                    {sheetItems.length === 0
                      ? 'Belum ada data item di sheet harga. Klik "Tambah Item" untuk mulai mengisi.'
                      : 'Tidak ada item yang sesuai dengan pencarian/filter.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <th className="px-4 py-2.5 font-semibold">Nama Item</th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Harga Jual
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            HPP
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Margin
                          </th>
                          <th className="px-3 py-2.5 text-center font-semibold">
                            Status
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {filteredSheetItems.map((item) => {
                          const isEditing = editingRowNumber === item.rowNumber;
                          const margin = calcMargin(
                            isEditing ? Number(editHarga) || 0 : item.harga,
                            isEditing ? Number(editHpp) || 0 : item.hpp
                          );

                          return (
                            <tr
                              key={`${item.rowNumber}-${item.nama_item}`}
                              className={
                                item.isActive || isEditing
                                  ? 'hover:bg-slate-50/70'
                                  : 'bg-slate-50/60 text-slate-400'
                              }
                            >
                              <td className="px-4 py-2.5">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    aria-label="Edit nama item"
                                    className="h-8 w-full min-w-[160px] rounded border border-slate-300 px-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
                                  />
                                ) : (
                                  <span
                                    className={`font-medium ${
                                      item.isActive
                                        ? 'text-slate-900'
                                        : 'text-slate-400 line-through'
                                    }`}
                                  >
                                    {item.nama_item}
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    min={0}
                                    step={1}
                                    value={editHarga}
                                    onChange={(e) => setEditHarga(e.target.value)}
                                    aria-label="Edit harga jual"
                                    className="h-8 w-24 rounded border border-slate-300 px-2 text-right font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                                  />
                                ) : (
                                  <span
                                    className={
                                      item.isActive
                                        ? 'font-medium text-slate-900'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {formatRupiah(item.harga)}
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    min={0}
                                    step={1}
                                    value={editHpp}
                                    onChange={(e) => setEditHpp(e.target.value)}
                                    aria-label="Edit HPP"
                                    className="h-8 w-24 rounded border border-slate-300 px-2 text-right font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                                  />
                                ) : (
                                  <span
                                    className={
                                      item.isActive
                                        ? 'text-slate-600'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {formatRupiah(item.hpp)}
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    margin.profit < 0
                                      ? 'text-red-600'
                                      : item.isActive || isEditing
                                        ? 'text-emerald-700'
                                        : 'text-slate-400'
                                  }
                                >
                                  {formatRupiah(margin.profit)}
                                  {margin.percent !== null
                                    ? ` (${margin.percent}%)`
                                    : ''}
                                </span>
                              </td>

                              <td className="px-3 py-2.5 text-center">
                                {isEditing ? (
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                                    <input
                                      type="checkbox"
                                      checked={editActive}
                                      onChange={(e) =>
                                        setEditActive(e.target.checked)
                                      }
                                      className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                                    />
                                    Aktif
                                  </label>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePriceItemActive(item)}
                                    title={
                                      item.isActive
                                        ? 'Klik untuk menonaktifkan item'
                                        : 'Klik untuk mengaktifkan item'
                                    }
                                    className={`inline-flex h-7 items-center gap-1.5 rounded border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                      item.isActive
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                        : 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800'
                                    }`}
                                  >
                                    <Power className="h-3 w-3" />
                                    {item.isActive ? 'Aktif' : 'Nonaktif'}
                                  </button>
                                )}
                              </td>

                              <td className="px-4 py-2.5 text-right">
                                {isEditing ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveRowEdit(item)}
                                      className="inline-flex h-7 items-center gap-1 rounded bg-slate-900 px-2.5 text-[11px] font-medium text-white hover:bg-slate-800"
                                    >
                                      <Check className="h-3 w-3" />
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingRowNumber(null);
                                        setEditError(null);
                                      }}
                                      className="inline-flex h-7 items-center rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => startEditingRow(item)}
                                      className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeletePriceItem(item)}
                                      aria-label={`Hapus ${item.nama_item}`}
                                      className="inline-flex h-7 items-center gap-1 rounded border border-red-200 bg-white px-2 text-[11px] font-medium text-red-600 hover:bg-red-50"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <p className="text-[11px] text-slate-500">
                  Item berstatus <strong>Aktif</strong> otomatis muncul di form
                  Catat Order dan digunakan untuk menghitung harga di Invoice.
                </p>
              </div>
            ) : hasSheetConnection && !priceSheetData ? (
              <div className="flex-1 overflow-y-auto p-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-3">
                  <Table2 className="mx-auto h-7 w-7 text-slate-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Tab &ldquo;harga&rdquo; Belum Ditemukan di Spreadsheet
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Buat tab <strong>harga</strong> otomatis di Google Sheets
                      Anda untuk mengelola harga jual, HPP, dan status aktif
                      tiap item secara real-time.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onCreatePriceSheet}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Buat Tab &ldquo;harga&rdquo; Sekarang
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmitStoreSettings}
                className="flex-1 overflow-y-auto space-y-4 p-4 sm:p-6"
              >
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {allLocalItems.map((name) => (
                    <div
                      key={name}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4"
                    >
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800">
                        {name}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={pricesDraft[name] ?? 0}
                        onChange={(e) =>
                          setPricesDraft((prev) => ({
                            ...prev,
                            [name]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        aria-label={`Harga default ${name}`}
                        className="h-8 w-24 shrink-0 rounded border border-slate-300 px-2.5 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none sm:w-32"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-md bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800"
                  >
                    Simpan Pengaturan
                  </button>
                </div>
              </form>
            )}

            {hasSheetConnection && priceSheetData && (
              <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Tutup
                </button>
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleSubmitStoreSettings}
            className="flex-1 overflow-y-auto space-y-5 p-4 sm:p-6"
          >
            {hasSheetConnection ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                Pengaturan Identitas Toko &amp; Rekening disinkronkan ke tab{' '}
                <span className="font-mono font-semibold">pengaturan_toko</span>{' '}
                di Google Sheets agar otomatis sama di semua perangkat.
              </div>
            ) : (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Spreadsheet belum terhubung. Pengaturan saat ini hanya disimpan
                lokal di perangkat ini.
              </div>
            )}

            {saveSettingsError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {saveSettingsError}
              </div>
            )}

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="store-name"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Nama Brand / Toko
                  </label>
                  <input
                    id="store-name"
                    type="text"
                    value={settingsDraft.storeName}
                    onChange={(e) => {
                      setIsStoreDirty(true);
                      setSettingsDraft((s) => ({
                        ...s,
                        storeName: e.target.value,
                      }));
                    }}
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-wa"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Nomor WhatsApp Toko (opsional)
                  </label>
                  <input
                    id="store-wa"
                    type="text"
                    value={settingsDraft.storeWhatsapp}
                    onChange={(e) => {
                      setIsStoreDirty(true);
                      setSettingsDraft((s) => ({
                        ...s,
                        storeWhatsapp: e.target.value,
                      }));
                    }}
                    placeholder="08xx-xxxx-xxxx"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="store-tagline"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Tagline Invoice
                </label>
                <input
                  id="store-tagline"
                  type="text"
                  value={settingsDraft.storeTagline}
                  onChange={(e) => {
                    setIsStoreDirty(true);
                    setSettingsDraft((s) => ({
                      ...s,
                      storeTagline: e.target.value,
                    }));
                  }}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="store-bank"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Info Transfer Bank / E-Wallet (tampil di invoice &amp; caption
                  saat Belum Lunas)
                </label>
                <textarea
                  id="store-bank"
                  rows={3}
                  value={settingsDraft.bankInfo}
                  onChange={(e) => {
                    setIsStoreDirty(true);
                    setSettingsDraft((s) => ({
                      ...s,
                      bankInfo: e.target.value,
                    }));
                  }}
                  placeholder="Transfer Bank Jago 103951912025 a.n. Rizka Ayu Prastiwi"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <QrCode className="h-3.5 w-3.5" />
                      Foto QRIS Pembayaran
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Tampil otomatis di invoice sebagai metode pembayaran saat
                      status Belum Lunas.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-100">
                      <Upload className="h-3.5 w-3.5" />
                      {isProcessingQris
                        ? 'Memproses...'
                        : settingsDraft.qrisImageDataUrl
                          ? 'Ganti Foto QRIS'
                          : 'Upload Foto QRIS'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadQrisFile}
                        disabled={isProcessingQris}
                        className="sr-only"
                      />
                    </label>
                    {settingsDraft.qrisImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsStoreDirty(true);
                          setSettingsDraft((s) => ({
                            ...s,
                            qrisImageDataUrl: '',
                            qrisPayload: '',
                          }));
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    )}
                  </div>
                </div>

                {staticQrisUrl ? (
                  <div className="flex flex-wrap items-start gap-4 rounded-md border border-emerald-200 bg-emerald-50/70 p-3">
                    <img
                      src={staticQrisUrl}
                      alt="QRIS Aset GitHub"
                      className="h-28 w-auto rounded border border-emerald-200 bg-white object-contain p-1"
                    />
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <div className="font-semibold text-emerald-800">
                        Aset GitHub aktif: {staticQrisUrl.replace('./', 'public/')}
                      </div>
                      <p className="text-[11px] leading-relaxed text-emerald-900/80">
                        Foto QRIS otomatis tampil di invoice pelanggan dan tidak
                        disematkan ke URL sehingga link invoice tetap pendek.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                    Simpan foto QRIS Anda di repository GitHub pada folder{' '}
                    <span className="font-mono font-semibold text-slate-800">
                      public/sippinslowQRIS.jpeg
                    </span>{' '}
                    atau{' '}
                    <span className="font-mono font-semibold text-slate-800">
                      public/qris.png
                    </span>{' '}
                    lalu push agar tampil otomatis di invoice pelanggan.
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={settingsDraft.preferStaticQris ?? true}
                    onChange={(e) => {
                      setIsStoreDirty(true);
                      setSettingsDraft((s) => ({
                        ...s,
                        preferStaticQris: e.target.checked,
                      }));
                    }}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900"
                  />
                  <span>
                    Gunakan QRIS dari aset GitHub saja (jangan sematkan kode QRIS
                    ke link agar URL lebih pendek)
                  </span>
                </label>

                {qrisUploadError && (
                  <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {qrisUploadError}
                  </div>
                )}

                {sanitizeSafeImageSrc(settingsDraft.qrisImageDataUrl) && (
                  <div className="flex flex-wrap items-start gap-4 border-t border-slate-200 pt-3">
                    <img
                      src={sanitizeSafeImageSrc(settingsDraft.qrisImageDataUrl)}
                      alt="Pratinjau QRIS Toko"
                      className="h-36 w-auto rounded border border-slate-200 bg-white object-contain p-1"
                    />
                    <div className="min-w-0 flex-1 space-y-2 text-xs">
                      {settingsDraft.qrisPayload ? (
                        <>
                          <div className="font-semibold text-emerald-700">
                            Foto QRIS lokal tersimpan
                            {(() => {
                              const info = parseEmvQrisInfo(
                                settingsDraft.qrisPayload
                              );
                              return info.merchantName
                                ? ` · ${info.merchantName}`
                                : '';
                            })()}
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-600">
                            {staticQrisUrl
                              ? 'Aset GitHub sudah aktif; foto lokal ini hanya dipakai untuk pratinjau di perangkat ini.'
                              : 'Foto lokal tersimpan; pastikan public/sippinslowQRIS.jpeg sudah di-push ke GitHub agar tampil ke pelanggan.'}
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="font-semibold text-amber-800">
                            Foto QRIS tersimpan
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-600">
                            {staticQrisUrl
                              ? 'Aset GitHub sudah aktif untuk pelanggan.'
                              : 'Unduh file di bawah lalu simpan ke folder public/ di GitHub agar tampil juga di halaman invoice pelanggan.'}
                          </p>
                        </>
                      )}
                      <div>
                        <a
                          href={sanitizeSafeImageSrc(settingsDraft.qrisImageDataUrl)}
                          download="sippinslowQRIS.jpeg"
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-[11px] font-medium text-slate-800 hover:bg-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download sippinslowQRIS.jpeg
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={isSavingSettings}
                className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingSettings}
                className="h-10 rounded-md bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingSettings
                  ? hasSheetConnection
                    ? 'Menyimpan & Menyinkronkan...'
                    : 'Menyimpan...'
                  : 'Simpan Pengaturan Toko'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

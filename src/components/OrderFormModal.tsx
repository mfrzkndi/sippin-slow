import React, { useMemo, useState } from 'react';
import { Minus, Plus, Trash2, X, Clock } from 'lucide-react';
import {
  CustomerDirectoryEntry,
  DeliveryMethod,
  GroupedOrder,
  OrderDraft,
  OrderLineItem,
} from '../types/order';
import {
  formatCurrentTanggal,
  formatRupiah,
} from '../utils/orderUtils';

interface OrderFormModalProps {
  isOpen: boolean;
  editingOrder: GroupedOrder | null;
  nextOrderId: number;
  menuItems: Array<{ name: string; count: number }>;
  menuPrices?: Record<string, number>;
  customers: CustomerDirectoryEntry[];
  onClose: () => void;
  onSubmitDraft: (draft: OrderDraft) => void;
}

const FEE_PRESETS = [0, 8000, 10000, 12000, 16000];

export const OrderFormModal: React.FC<OrderFormModalProps> = ({
  isOpen,
  editingOrder,
  nextOrderId,
  menuItems,
  menuPrices,
  customers,
  onClose,
  onSubmitDraft,
}) => {
  const [tanggal, setTanggal] = useState<string>(
    editingOrder?.tanggal ?? formatCurrentTanggal()
  );
  const [customer, setCustomer] = useState<string>(
    editingOrder?.customer ?? ''
  );
  const [nomorWhatsapp, setNomorWhatsapp] = useState<string>(
    editingOrder?.nomor_whatsapp ?? ''
  );
  const [alamat, setAlamat] = useState<string>(
    editingOrder?.alamat && editingOrder.alamat !== '-'
      ? editingOrder.alamat
      : ''
  );
  const [delivery, setDelivery] = useState<DeliveryMethod>(
    editingOrder?.delivery === 'Delivery' ? 'Delivery' : 'Ambil sendiri'
  );
  const [notes, setNotes] = useState<string>(
    editingOrder?.notes && editingOrder.notes !== '-' ? editingOrder.notes : ''
  );
  const [deliveryFee, setDeliveryFee] = useState<number>(
    editingOrder?.deliveryFee ?? 0
  );
  const [items, setItems] = useState<OrderLineItem[]>(
    editingOrder?.items.length
      ? editingOrder.items.map((item) => ({
          nama_item: item.nama_item,
          qty: item.qty,
        }))
      : []
  );
  const [customItemName, setCustomItemName] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const matchingCustomers = useMemo(() => {
    const q = customer.trim().toLowerCase();
    if (!q || q.length < 1) return [];
    return customers
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [customer, customers]);

  if (!isOpen) return null;

  const activeOrderId = editingOrder ? editingOrder.id : nextOrderId;

  const addOrIncrementItem = (itemName: string) => {
    const normalized = itemName.trim().toUpperCase();
    if (!normalized) return;
    setItems((prev) => {
      const idx = prev.findIndex(
        (i) => i.nama_item.toUpperCase() === normalized
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { nama_item: normalized, qty: 1 }];
    });
    setValidationError(null);
  };

  const updateItemQty = (index: number, delta: number) => {
    setItems((prev) =>
      prev
        .map((item, idx) =>
          idx === index ? { ...item, qty: item.qty + delta } : item
        )
        .filter((item) => item.qty > 0)
    );
  };

  const setExactQty = (index: number, value: number) => {
    if (Number.isNaN(value) || value < 0) return;
    if (value === 0) {
      setItems((prev) => prev.filter((_, idx) => idx !== index));
      return;
    }
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, qty: value } : item))
    );
  };

  const handleSelectCustomer = (entry: CustomerDirectoryEntry) => {
    setCustomer(entry.name);
    if (entry.nomor_whatsapp) setNomorWhatsapp(entry.nomor_whatsapp);
    if (entry.alamat) setAlamat(entry.alamat);
    setDelivery(entry.delivery);
    setShowSuggestions(false);
  };

  const handleAddCustomItem = () => {
    if (!customItemName.trim()) return;
    addOrIncrementItem(customItemName);
    setCustomItemName('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.trim()) {
      setValidationError('Nama customer wajib diisi.');
      return;
    }
    const validItems = items.filter((i) => i.nama_item.trim() && i.qty > 0);
    if (validItems.length === 0) {
      setValidationError('Pilih minimal 1 item minuman atau produk.');
      return;
    }

    onSubmitDraft({
      id: editingOrder?.id,
      tanggal: tanggal.trim() || formatCurrentTanggal(),
      customer: customer.trim(),
      nomor_whatsapp: nomorWhatsapp.trim(),
      alamat: alamat.trim() || '-',
      delivery,
      notes: notes.trim(),
      items: validItems,
      deliveryFee: delivery === 'Delivery' ? deliveryFee : 0,
    });
  };

  const totalItemsQty = items.reduce((acc, i) => acc + i.qty, 0);
  const totalSheetRows =
    items.length + (delivery === 'Delivery' && deliveryFee > 0 ? 1 : 0);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-form-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2
              id="order-form-title"
              className="truncate text-base font-semibold text-slate-900 sm:text-lg"
            >
              {editingOrder
                ? `Edit Order #${editingOrder.id}`
                : `Catat Order Baru #${activeOrderId}`}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Format otomatis mengikuti struktur kolom Google Sheets SippinSlow
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form"
            className="shrink-0 rounded-md p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left column: Menu Picker */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-900">
                  Pilih Item Menu
                </label>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {totalItemsQty} item dipilih
                </span>
              </div>

              <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {menuItems.map((item) => {
                  const selected = items.find(
                    (i) => i.nama_item.toUpperCase() === item.name.toUpperCase()
                  );
                  const unitPrice = menuPrices?.[item.name.toUpperCase()] ?? 0;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => addOrIncrementItem(item.name)}
                      className={`flex min-h-[44px] items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span
                        className={`shrink-0 font-mono text-[11px] tabular-nums ${
                          selected ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {selected
                          ? `x${selected.qty}`
                          : unitPrice > 0
                            ? formatRupiah(unitPrice)
                            : '+'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customItemName}
                  onChange={(e) => setCustomItemName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomItem();
                    }
                  }}
                  placeholder="Tambah nama item kustom (misal: MATCHA LATTE 250ML)"
                  className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCustomItem}
                  className="h-10 rounded-md border border-slate-300 bg-slate-50 px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 sm:px-4"
                >
                  + Item
                </button>
              </div>

              {/* Selected Items List */}
              <div className="rounded-md border border-slate-200 bg-slate-50">
                <div className="border-b border-slate-200 px-4 py-2.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Daftar Item Order #{activeOrderId}
                  </span>
                </div>
                {items.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    Klik menu di atas untuk menambahkan item ke pesanan ini.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200 bg-white">
                    {items.map((item, idx) => (
                      <li
                        key={item.nama_item}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-900">
                          {item.nama_item}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, -1)}
                            aria-label={`Kurangi ${item.nama_item}`}
                            className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) =>
                              setExactQty(idx, Number(e.target.value))
                            }
                            aria-label={`Jumlah ${item.nama_item}`}
                            className="h-8 w-12 rounded border border-slate-200 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, 1)}
                            aria-label={`Tambah ${item.nama_item}`}
                            className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExactQty(idx, 0)}
                            aria-label={`Hapus ${item.nama_item}`}
                            className="ml-1 flex h-8 w-8 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Right column: Customer & Delivery Details */}
            <div className="space-y-4 lg:col-span-5">
              <div className="relative">
                <label
                  htmlFor="order-customer"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Nama Customer *
                </label>
                <input
                  id="order-customer"
                  type="text"
                  value={customer}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                  onChange={(e) => {
                    setCustomer(e.target.value);
                    setShowSuggestions(true);
                    setValidationError(null);
                  }}
                  placeholder="Contoh: Ti's Cake, Kak Bela, Maiza"
                  className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
                {showSuggestions && matchingCustomers.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
                    <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500">
                      Pelanggan sebelumnya (klik untuk isi otomatis)
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {matchingCustomers.map((entry) => (
                        <li key={entry.name}>
                          <button
                            type="button"
                            onMouseDown={() => handleSelectCustomer(entry)}
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                          >
                            <div>
                              <div className="font-medium text-slate-900">
                                {entry.name}
                              </div>
                              <div className="truncate text-[11px] text-slate-500">
                                {entry.alamat || entry.delivery}
                                {entry.nomor_whatsapp
                                  ? ` · ${entry.nomor_whatsapp}`
                                  : ''}
                              </div>
                            </div>
                            <span className="ml-2 font-mono text-[11px] text-slate-400 tabular-nums">
                              {entry.orderCount}x
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Metode Pengiriman
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setDelivery('Delivery')}
                    className={`h-9 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                      delivery === 'Delivery'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Delivery
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDelivery('Ambil sendiri');
                      setDeliveryFee(0);
                    }}
                    className={`h-9 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                      delivery === 'Ambil sendiri'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ambil sendiri
                  </button>
                </div>
              </div>

              {delivery === 'Delivery' && (
                <div>
                  <label
                    htmlFor="order-fee"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Ongkir (DELIVERY FEE @1)
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {FEE_PRESETS.map((fee) => (
                      <button
                        key={fee}
                        type="button"
                        onClick={() => setDeliveryFee(fee)}
                        className={`rounded border px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                          deliveryFee === fee
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                        }`}
                      >
                        {fee === 0 ? 'Tanpa ongkir' : formatRupiah(fee)}
                      </button>
                    ))}
                  </div>
                  <input
                    id="order-fee"
                    type="number"
                    min={0}
                    step={1}
                    value={deliveryFee}
                    onChange={(e) =>
                      setDeliveryFee(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="h-10 w-full rounded-md border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="order-wa"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Nomor WhatsApp
                </label>
                <input
                  id="order-wa"
                  type="text"
                  value={nomorWhatsapp}
                  onChange={(e) => setNomorWhatsapp(e.target.value)}
                  placeholder="Contoh: 081255082162"
                  className="h-10 w-full rounded-md border border-slate-300 px-3 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="order-alamat"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Alamat / Titik Ambil
                </label>
                <textarea
                  id="order-alamat"
                  rows={2}
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  placeholder="Contoh: Mess PAMA / MIO / Jl. Hidayatullah"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="order-notes"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Catatan Pesanan (Notes)
                </label>
                <input
                  id="order-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: roasted less sugar, kirim jam 15.00"
                  className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="order-tanggal"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Waktu Order (DD/MM/YYYY HH:mm)
                </label>
                <div className="flex gap-2">
                  <input
                    id="order-tanggal"
                    type="text"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="h-10 flex-1 rounded-md border border-slate-300 px-3 font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setTanggal(formatCurrentTanggal())}
                    title="Gunakan waktu sekarang"
                    className="flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Sekarang
                  </button>
                </div>
              </div>
            </div>
          </div>

          {validationError && (
            <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
              {validationError}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 sm:gap-4">
            <div className="text-xs text-slate-500">
              Akan menulis{' '}
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {totalSheetRows} baris
              </span>{' '}
              ke Google Sheets untuk Order{' '}
              <span className="font-mono font-semibold text-slate-800">
                #{activeOrderId}
              </span>
            </div>
            <div className="flex w-full items-center justify-end gap-2 sm:w-auto sm:gap-3">
              <button
                type="button"
                onClick={onClose}
                className="h-10 flex-1 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:flex-initial"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-10 flex-1 rounded-md bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap sm:flex-initial sm:px-5"
              >
                {editingOrder ? 'Simpan Perubahan' : 'Lanjut Konfirmasi'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

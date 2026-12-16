import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Printer,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import {
  GroupedOrder,
  MenuPriceMap,
  PaymentSettings,
  PaymentStatus,
} from '../types/order';
import {
  buildInvoiceCaption,
  buildInvoicePayloadFromOrder,
  buildInvoiceShareUrl,
  formatInvoiceNumber,
  getUnitPriceForItem,
} from '../utils/invoiceUtils';
import { InvoiceDocument } from './InvoiceDocument';

interface InvoiceModalProps {
  order: GroupedOrder | null;
  menuPrices: MenuPriceMap;
  paymentSettings: PaymentSettings;
  hasStaticQris?: boolean;
  onUpdateDefaultPrice: (itemName: string, price: number) => void;
  onOpenPriceSettings: () => void;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  order,
  menuPrices,
  paymentSettings,
  hasStaticQris = false,
  onUpdateDefaultPrice,
  onOpenPriceSettings,
  onClose,
}) => {
  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatus>('BELUM_LUNAS');
  const [showPrices, setShowPrices] = useState(true);
  const [includeQrisInLink, setIncludeQrisInLink] = useState(
    !(hasStaticQris || (paymentSettings.preferStaticQris ?? true))
  );
  const [overridePrices, setOverridePrices] = useState<Record<string, number>>(
    {}
  );
  const [customCaption, setCustomCaption] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'caption' | 'link' | null>(null);

  const payload = useMemo(() => {
    if (!order) return null;
    return buildInvoicePayloadFromOrder(order, menuPrices, paymentSettings, {
      showPrices,
      paymentStatus,
      overrideItemPrices: overridePrices,
      includeQris: !hasStaticQris && includeQrisInLink,
    });
  }, [
    order,
    menuPrices,
    paymentSettings,
    hasStaticQris,
    showPrices,
    paymentStatus,
    overridePrices,
    includeQrisInLink,
  ]);

  const shareUrl = useMemo(() => {
    if (!payload) return '';
    return buildInvoiceShareUrl(payload);
  }, [payload]);

  const generatedCaption = useMemo(() => {
    if (!payload || !shareUrl) return '';
    return buildInvoiceCaption(payload, shareUrl);
  }, [payload, shareUrl]);

  if (!order || !payload) return null;

  const activeCaption = customCaption ?? generatedCaption;

  const handleCopyCaption = async () => {
    await navigator.clipboard.writeText(activeCaption);
    setCopiedType('caption');
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopiedType('link');
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  const uniqueOrderItemNames = Array.from(
    new Set(order.items.map((i) => i.nama_item.trim().toUpperCase()))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-6 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-50 shadow-2xl print:max-h-none print:border-0 print:bg-white print:shadow-none">
        {/* Modal Header (hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6 sm:py-4 print:hidden">
          <div className="min-w-0">
            <h2
              id="invoice-modal-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              Invoice {formatInvoiceNumber(order.id)} · {order.customer}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Pratinjau invoice, atur status pembayaran, dan salin caption
              beserta link invoice untuk dikirim ke pelanggan
            </p>
          </div>
          <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
            <button
              type="button"
              onClick={handlePrint}
              className="flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup invoice"
              className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:block">
            {/* Left: Invoice Paper Preview */}
            <div className="lg:col-span-7 print:w-full">
              <InvoiceDocument
                payload={payload}
                qrisImageDataUrl={paymentSettings.qrisImageDataUrl}
              />
            </div>

            {/* Right: Controls & Caption Share (hidden on print) */}
            <div className="space-y-4 lg:col-span-5 print:hidden">
              {/* Payment Status & Price Controls */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Status Pembayaran
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('BELUM_LUNAS');
                        setCustomCaption(null);
                      }}
                      className={`h-8 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        paymentStatus === 'BELUM_LUNAS'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Belum Lunas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('LUNAS');
                        setCustomCaption(null);
                      }}
                      className={`h-8 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        paymentStatus === 'LUNAS'
                          ? 'bg-white text-emerald-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Lunas
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showPrices}
                        onChange={(e) => {
                          setShowPrices(e.target.checked);
                          setCustomCaption(null);
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-slate-900"
                      />
                      Tampilkan harga &amp; total
                    </label>
                    <button
                      type="button"
                      onClick={onOpenPriceSettings}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Atur Harga &amp; Rekening
                    </button>
                  </div>

                  {hasStaticQris ? (
                    <div className="text-[11px] font-medium text-emerald-700">
                      QRIS otomatis dimuat dari aset GitHub — link invoice tetap
                      pendek.
                    </div>
                  ) : (
                    paymentSettings.qrisPayload && (
                      <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeQrisInLink}
                          onChange={(e) => {
                            setIncludeQrisInLink(e.target.checked);
                            setCustomCaption(null);
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-slate-900"
                        />
                        <span>
                          Sematkan QRIS di link (nonaktifkan untuk link lebih
                          pendek)
                        </span>
                      </label>
                    )
                  )}
                </div>

                {showPrices && uniqueOrderItemNames.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="text-[11px] font-medium text-slate-500">
                      Harga satuan item di invoice ini (Rp):
                    </div>
                    <div className="space-y-2">
                      {uniqueOrderItemNames.map((itemKey) => {
                        const currentVal =
                          overridePrices[itemKey] ??
                          getUnitPriceForItem(itemKey, menuPrices);
                        return (
                          <div
                            key={itemKey}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="min-w-0 flex-1 truncate text-xs text-slate-700">
                              {itemKey}
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={currentVal}
                              onChange={(e) => {
                                const nextPrice = Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                );
                                setOverridePrices((prev) => ({
                                  ...prev,
                                  [itemKey]: nextPrice,
                                }));
                                onUpdateDefaultPrice(itemKey, nextPrice);
                                setCustomCaption(null);
                              }}
                              aria-label={`Harga ${itemKey}`}
                              className="h-8 w-24 rounded border border-slate-300 px-2.5 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none sm:w-28"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Share Link Box */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Link2 className="h-3.5 w-3.5" />
                    Link Invoice Pelanggan
                  </span>
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Buka Halaman
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="Link invoice pelanggan"
                    onClick={(e) => e.currentTarget.select()}
                    className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11px] text-slate-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {copiedType === 'link' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Salin Link
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Caption Copy Box */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Caption WhatsApp + Link Invoice
                  </span>
                  {customCaption !== null && (
                    <button
                      type="button"
                      onClick={() => setCustomCaption(null)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset Otomatis
                    </button>
                  )}
                </div>

                <textarea
                  rows={10}
                  value={activeCaption}
                  onChange={(e) => setCustomCaption(e.target.value)}
                  aria-label="Caption WhatsApp beserta link invoice"
                  className="w-full rounded-md border border-slate-300 p-3 text-xs leading-relaxed text-slate-800 focus:border-slate-900 focus:outline-none"
                />

                <button
                  type="button"
                  onClick={handleCopyCaption}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
                >
                  {copiedType === 'caption' ? (
                    <>
                      <Check className="h-4 w-4" />
                      Caption &amp; Link Berhasil Disalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Salin Caption + Link Invoice
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

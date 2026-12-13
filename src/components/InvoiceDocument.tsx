import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download } from 'lucide-react';
import { InvoicePayload } from '../types/order';
import {
  calculateInvoiceTotals,
  formatInvoiceNumber,
} from '../utils/invoiceUtils';
import { formatRupiah } from '../utils/orderUtils';
import {
  generateQrisImageDataUrl,
  parseEmvQrisInfo,
  probeStaticQrisUrl,
} from '../utils/qrisUtils';

interface InvoiceDocumentProps {
  payload: InvoicePayload;
  qrisImageDataUrl?: string;
}

export const InvoiceDocument: React.FC<InvoiceDocumentProps> = ({
  payload,
  qrisImageDataUrl,
}) => {
  const invoiceNo = formatInvoiceNumber(payload.id);
  const totals = calculateInvoiceTotals(payload);
  const isPaid = payload.paymentStatus === 'LUNAS';
  const totalQty = payload.items.reduce((acc, i) => acc + i.qty, 0);
  const [generatedQrisUrl, setGeneratedQrisUrl] = useState<string>('');
  const [staticQrisUrl, setStaticQrisUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    probeStaticQrisUrl().then((url) => {
      if (!cancelled) setStaticQrisUrl(url ?? '');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!qrisImageDataUrl && payload.qrisPayload) {
      generateQrisImageDataUrl(payload.qrisPayload)
        .then((url) => {
          if (!cancelled) setGeneratedQrisUrl(url);
        })
        .catch(() => {
          if (!cancelled) setGeneratedQrisUrl('');
        });
    } else {
      setGeneratedQrisUrl('');
    }
    return () => {
      cancelled = true;
    };
  }, [qrisImageDataUrl, payload.qrisPayload]);

  const activeQrisSrc = qrisImageDataUrl || generatedQrisUrl || staticQrisUrl;
  const qrisMeta = payload.qrisPayload
    ? parseEmvQrisInfo(payload.qrisPayload)
    : null;
  const hasPaymentSection =
    !isPaid && (Boolean(payload.bankInfo.trim()) || Boolean(activeQrisSrc));

  return (
    <div className="mx-auto w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6 text-slate-900 sm:p-10 print:border-0 print:p-0 print:shadow-none">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
        <div>
          <img
            src="./logo.svg"
            alt={payload.storeName}
            className="h-11 w-auto object-contain sm:h-12"
          />
          {payload.storeName.trim().toLowerCase() !== 'sippinslow' && (
            <div className="mt-1.5 font-display text-base font-bold tracking-tight text-slate-900">
              {payload.storeName}
            </div>
          )}
          {payload.storeTagline && (
            <p className="mt-1.5 text-xs text-slate-500">
              {payload.storeTagline}
            </p>
          )}
          {payload.storeWhatsapp && (
            <p className="mt-1 font-mono text-xs text-slate-500">
              WA: {payload.storeWhatsapp}
            </p>
          )}
        </div>

        <div className="text-left sm:text-right">
          <div className="font-mono text-xs font-medium tracking-wider text-slate-400">
            INVOICE PESANAN
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {invoiceNo}
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold">
            {isPaid ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Lunas
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-700">
                <Clock className="h-3.5 w-3.5" />
                Menunggu Pembayaran
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Customer & Order Meta */}
      <div className="grid grid-cols-1 gap-6 border-b border-slate-200 py-6 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-400">
            Ditagihkan Kepada
          </div>
          <div className="text-base font-semibold text-slate-900">
            {payload.customer}
          </div>
          {payload.nomor_whatsapp && (
            <div className="font-mono text-xs text-slate-600">
              {payload.nomor_whatsapp}
            </div>
          )}
          {payload.alamat && payload.alamat !== '-' && (
            <p className="pt-1 text-xs leading-relaxed text-slate-600">
              {payload.alamat}
            </p>
          )}
        </div>

        <div className="space-y-2 text-xs sm:text-right">
          <div className="flex justify-between sm:justify-end sm:gap-4">
            <span className="text-slate-400">Nomor Order</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              #{payload.id}
            </span>
          </div>
          <div className="flex justify-between sm:justify-end sm:gap-4">
            <span className="text-slate-400">Tanggal Order</span>
            <span className="font-mono text-slate-800 tabular-nums">
              {payload.tanggal}
            </span>
          </div>
          <div className="flex justify-between sm:justify-end sm:gap-4">
            <span className="text-slate-400">Pengiriman</span>
            <span className="font-medium text-slate-800">
              {payload.delivery}
            </span>
          </div>
          <div className="flex justify-between sm:justify-end sm:gap-4">
            <span className="text-slate-400">Total Item</span>
            <span className="font-mono text-slate-800 tabular-nums">
              {totalQty} item
            </span>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <div className="py-6">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="pb-3 font-medium">Item Menu</th>
              <th className="pb-3 text-right font-medium">Qty</th>
              {payload.showPrices && (
                <>
                  <th className="pb-3 text-right font-medium">Harga</th>
                  <th className="pb-3 text-right font-medium">Subtotal</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payload.items.map((item, idx) => (
              <tr key={`${item.name}-${idx}`}>
                <td className="py-3 pr-3 font-medium text-slate-900">
                  {item.name}
                </td>
                <td className="py-3 text-right font-mono text-slate-700 tabular-nums">
                  {item.qty}
                </td>
                {payload.showPrices && (
                  <>
                    <td className="py-3 text-right font-mono text-slate-600 tabular-nums">
                      {item.unitPrice > 0 ? formatRupiah(item.unitPrice) : '-'}
                    </td>
                    <td className="py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {item.unitPrice > 0
                        ? formatRupiah(item.qty * item.unitPrice)
                        : '-'}
                    </td>
                  </>
                )}
              </tr>
            ))}

            {payload.deliveryFee > 0 && (
              <tr>
                <td className="py-3 pr-3 font-medium text-slate-700">
                  Ongkos Kirim (Delivery Fee)
                </td>
                <td className="py-3 text-right font-mono text-slate-500 tabular-nums">
                  1
                </td>
                {payload.showPrices && (
                  <>
                    <td className="py-3 text-right font-mono text-slate-600 tabular-nums">
                      {formatRupiah(payload.deliveryFee)}
                    </td>
                    <td className="py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatRupiah(payload.deliveryFee)}
                    </td>
                  </>
                )}
              </tr>
            )}
          </tbody>
        </table>

        {/* Totals Summary */}
        {(payload.showPrices || payload.deliveryFee > 0) && (
          <div className="mt-4 border-t border-slate-200 pt-4">
            <div className="ml-auto max-w-xs space-y-2 text-xs">
              {payload.showPrices && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Subtotal Menu</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(totals.subtotal)}
                  </span>
                </div>
              )}
              {payload.deliveryFee > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Ongkos Kirim</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(totals.deliveryFee)}
                  </span>
                </div>
              )}
              {payload.showPrices && (
                <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm font-semibold text-slate-900">
                  <span>Total Tagihan</span>
                  <span className="font-mono text-base font-bold tabular-nums">
                    {formatRupiah(totals.grandTotal)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Notes & Payment Instructions */}
      {(payload.notes && payload.notes !== '-') || hasPaymentSection ? (
        <div className="space-y-3 border-t border-slate-200 pt-5">
          {payload.notes && payload.notes !== '-' && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-700">Catatan: </span>
              <span className="text-slate-600">{payload.notes}</span>
            </div>
          )}

          {hasPaymentSection && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-800">
                    Informasi Pembayaran
                  </div>
                  {payload.bankInfo.trim() && (
                    <p className="mt-1.5 whitespace-pre-line leading-relaxed text-slate-600">
                      {payload.bankInfo.trim()}
                    </p>
                  )}
                  {activeQrisSrc && (
                    <p className="mt-2 text-[11px] text-slate-500">
                      Atau scan kode QRIS di samping menggunakan aplikasi
                      m-Banking maupun e-Wallet apa saja.
                    </p>
                  )}
                </div>

                {activeQrisSrc && (
                  <div className="flex flex-col items-center rounded-md border border-slate-200 bg-white p-3 shrink-0 sm:w-44">
                    <div className="text-[11px] font-semibold tracking-wide text-slate-800">
                      QRIS
                      {qrisMeta?.merchantName
                        ? ` · ${qrisMeta.merchantName}`
                        : ''}
                    </div>
                    <img
                      src={activeQrisSrc}
                      alt={`QRIS Pembayaran ${payload.storeName}`}
                      className="mt-2 h-36 w-36 rounded object-contain bg-white"
                    />
                    <a
                      href={activeQrisSrc}
                      download={`QRIS-${payload.storeName.replace(/\s+/g, '-')}-${invoiceNo}.png`}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:text-slate-900 hover:underline print:hidden"
                    >
                      <Download className="h-3 w-3" />
                      Simpan QRIS
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Footer */}
      <div className="mt-6 border-t border-slate-100 pt-4 text-center text-[11px] text-slate-400">
        Terima kasih telah memesan di {payload.storeName} · Dokumen ini dibuat
        otomatis dari catatan order resmi.
      </div>
    </div>
  );
};

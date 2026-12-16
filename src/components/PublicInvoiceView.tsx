import React from 'react';
import { Printer } from 'lucide-react';
import { InvoicePayload } from '../types/order';
import { InvoiceDocument } from './InvoiceDocument';

interface PublicInvoiceViewProps {
  payload: InvoicePayload | null;
}

export const PublicInvoiceView: React.FC<PublicInvoiceViewProps> = ({
  payload,
}) => {
  if (!payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 text-center">
          <img
            src="./logo.svg"
            alt="SippinSlow"
            className="mx-auto mb-4 h-10 w-auto object-contain"
          />
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Link Invoice Tidak Valid
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Data invoice tidak dapat dibaca dari tautan ini. Silakan hubungi
            admin SippinSlow untuk meminta ulang tautan invoice pesanan Anda.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-3 sm:py-8 sm:px-6 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-2xl flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="font-display text-sm font-semibold text-slate-700">
          {payload.storeName} · Invoice Resmi
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Printer className="h-3.5 w-3.5" />
          Cetak / Simpan PDF
        </button>
      </div>

      <InvoiceDocument payload={payload} />
    </div>
  );
};

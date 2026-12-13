import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { InvoicePayload } from '../types/order';
import { InvoiceDocument } from './InvoiceDocument';

interface PublicInvoiceViewProps {
  payload: InvoicePayload | null;
  onGoToDashboard: () => void;
}

export const PublicInvoiceView: React.FC<PublicInvoiceViewProps> = ({
  payload,
  onGoToDashboard,
}) => {
  if (!payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 text-center">
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Link Invoice Tidak Valid
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Data invoice tidak dapat dibaca dari tautan ini. Pastikan Anda
            membuka tautan lengkap yang dikirim oleh SippinSlow.
          </p>
          <button
            type="button"
            onClick={onGoToDashboard}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Buka Halaman Utama
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 sm:px-6 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-2xl items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onGoToDashboard}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Dashboard Order
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
        >
          <Printer className="h-3.5 w-3.5" />
          Cetak / Simpan PDF
        </button>
      </div>

      <InvoiceDocument payload={payload} />
    </div>
  );
};

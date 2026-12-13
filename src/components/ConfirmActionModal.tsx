import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { PendingConfirmation } from '../types/order';

interface ConfirmActionModalProps {
  confirmation: PendingConfirmation | null;
  onClose: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  confirmation,
  onClose,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!confirmation) return null;

  const handleConfirm = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await confirmation.onConfirm();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memperbarui data.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDanger = confirmation.variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                isDanger
                  ? 'bg-red-50 text-red-600'
                  : 'bg-slate-100 text-slate-900'
              }`}
            >
              {isDanger ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2
                id="confirm-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                {confirmation.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {confirmation.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup dialog"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {confirmation.details.length > 0 && (
          <div className="border-b border-slate-200 bg-slate-50 px-6 py-4">
            <p className="mb-2 text-xs font-medium text-slate-500">
              Rincian perubahan yang akan dikirim:
            </p>
            <ul className="max-h-48 space-y-1.5 overflow-y-auto font-mono text-xs text-slate-700">
              {confirmation.details.map((line, idx) => (
                <li key={idx} className="leading-relaxed">
                  {line}
                </li>
              ))}
            </ul>
          </div>
        )}

        {errorMsg && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting}
            className={`h-10 rounded-md px-4 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700 disabled:bg-red-400'
                : 'bg-slate-900 hover:bg-slate-800 disabled:bg-slate-500'
            }`}
          >
            {isSubmitting ? 'Menyimpan...' : confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

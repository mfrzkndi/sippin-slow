import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FolderPlus,
  Link2,
  RefreshCw,
  X,
} from 'lucide-react';
import { BookkeepingConnection, SheetConnection } from '../types/order';
import { extractSpreadsheetId } from '../services/googleSheets';

interface BookkeepingSetupModalProps {
  isOpen: boolean;
  orderSheetConnection: SheetConnection | null;
  currentBookkeeping: BookkeepingConnection | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  onReconnectSheets: () => void;
  onInitInCurrentSheet: () => Promise<void>;
  onCreateSeparateSpreadsheet: (title: string) => Promise<void>;
  onConnectExistingSpreadsheet: (spreadsheetId: string) => Promise<void>;
  onClose: () => void;
}

export const BookkeepingSetupModal: React.FC<BookkeepingSetupModalProps> = ({
  isOpen,
  orderSheetConnection,
  currentBookkeeping,
  hasAccessToken,
  isSigningIn,
  onReconnectSheets,
  onInitInCurrentSheet,
  onCreateSeparateSpreadsheet,
  onConnectExistingSpreadsheet,
  onClose,
}) => {
  const [newTitle, setNewTitle] = useState('SippinSlow Pembukuan & Stok');
  const [existingInput, setExistingInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleInitSameSheet = async () => {
    setBusyAction('same');
    setErrorMsg(null);
    try {
      await onInitInCurrentSheet();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membuat tab pembukuan di spreadsheet saat ini.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateSeparate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('separate');
    setErrorMsg(null);
    try {
      await onCreateSeparateSpreadsheet(newTitle);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membuat spreadsheet baru untuk pembukuan.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(existingInput);
    if (!id) {
      setErrorMsg(
        'URL atau ID Google Spreadsheet tidak valid. Pastikan Anda menyalin link spreadsheet dengan benar.'
      );
      return;
    }
    setBusyAction('existing');
    setErrorMsg(null);
    try {
      await onConnectExistingSpreadsheet(id);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menghubungkan ke spreadsheet tersebut.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bookkeeping-setup-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2
              id="bookkeeping-setup-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              Penyimpanan Spreadsheet Pembukuan &amp; Stok
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Simpan data tab <strong>keuangan</strong>, <strong>stok</strong>,{' '}
              <strong>mutasi_stok</strong>, dan <strong>administrasi</strong> di
              sheet saat ini atau spreadsheet baru terpisah
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan pembukuan"
            className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-5 p-4 sm:p-6">
          {!hasAccessToken && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <span>
                Aktifkan sinkronisasi Google Sheets terlebih dahulu untuk
                membuat atau menghubungkan spreadsheet pembukuan.
              </span>
              <button
                type="button"
                onClick={onReconnectSheets}
                disabled={isSigningIn}
                className="inline-flex h-8 items-center gap-1.5 rounded border border-amber-300 bg-white px-3 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSigningIn ? 'animate-spin' : ''}`}
                />
                {isSigningIn ? 'Menghubungkan...' : 'Aktifkan Sinkronisasi'}
              </button>
            </div>
          )}

          {currentBookkeeping && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span>
                    Terhubung: {currentBookkeeping.spreadsheetTitle} (
                    {currentBookkeeping.mode === 'separate_spreadsheet'
                      ? 'Spreadsheet Terpisah'
                      : 'Spreadsheet Utama Order'}
                    )
                  </span>
                </div>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${currentBookkeeping.spreadsheetId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
                >
                  Buka Spreadsheet
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-emerald-800">
                Tab aktif: {currentBookkeeping.tabs.finance},{' '}
                {currentBookkeeping.tabs.stock},{' '}
                {currentBookkeeping.tabs.stockLog},{' '}
                {currentBookkeeping.tabs.admin}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Option 1: Tabs inside current order spreadsheet */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FolderPlus className="h-4 w-4 text-slate-700" />
                1. Buat Tab Baru di Spreadsheet Saat Ini
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Menambahkan tab <strong>keuangan</strong>,{' '}
                <strong>stok</strong>, <strong>mutasi_stok</strong>, dan{' '}
                <strong>administrasi</strong> langsung di dalam spreadsheet{' '}
                <strong>
                  {orderSheetConnection?.spreadsheetTitle || 'Pesanan Aktif'}
                </strong>
                .
              </p>
            </div>
            <button
              type="button"
              disabled={!hasAccessToken || !orderSheetConnection || busyAction !== null}
              onClick={handleInitSameSheet}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {busyAction === 'same'
                ? 'Menyiapkan Tab...'
                : 'Gunakan Spreadsheet Order + Buat Tab'}
            </button>
          </div>

          {/* Option 2: Create a brand-new separate spreadsheet */}
          <form
            onSubmit={handleCreateSeparate}
            className="rounded-lg border border-slate-200 p-4 space-y-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FilePlus2 className="h-4 w-4 text-emerald-700" />
                2. Buat Google Spreadsheet Baru Khusus Pembukuan
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Membuat file Google Sheets terpisah agar pembukuan keuangan,
                stok bahan baku, dan administrasi rapi dan terpisah dari file
                order harian.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Nama spreadsheet baru..."
                className="h-9 w-full min-w-0 rounded-md border border-slate-300 px-3 text-xs text-slate-900 focus:border-slate-900 focus:outline-none sm:flex-1 sm:min-w-[200px]"
              />
              <button
                type="submit"
                disabled={!hasAccessToken || busyAction !== null}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap sm:w-auto"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                {busyAction === 'separate'
                  ? 'Membuat Spreadsheet...'
                  : 'Buat Spreadsheet Baru'}
              </button>
            </div>
          </form>

          {/* Option 3: Link existing spreadsheet */}
          <form
            onSubmit={handleConnectExisting}
            className="rounded-lg border border-slate-200 p-4 space-y-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Link2 className="h-4 w-4 text-slate-700" />
                3. Hubungkan ke Spreadsheet Pembukuan yang Sudah Ada
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Tempel link URL atau Spreadsheet ID lain. Tab yang belum ada
                akan otomatis dibuatkan kolomnya.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={existingInput}
                onChange={(e) => setExistingInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="h-9 w-full min-w-0 rounded-md border border-slate-300 px-3 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-slate-900 focus:outline-none sm:flex-1 sm:min-w-[200px]"
              />
              <button
                type="submit"
                disabled={!hasAccessToken || !existingInput.trim() || busyAction !== null}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap sm:w-auto"
              >
                {busyAction === 'existing' ? 'Menghubungkan...' : 'Hubungkan'}
              </button>
            </div>
          </form>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};

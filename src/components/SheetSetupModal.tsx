import React, { useState } from 'react';
import { FileSpreadsheet, Link2, PlusCircle, Upload, X } from 'lucide-react';
import { SheetConnection } from '../types/order';
import {
  extractSpreadsheetGid,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
} from '../services/googleSheets';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SheetSetupModalProps {
  isOpen: boolean;
  isAuthenticated: boolean;
  isSigningIn: boolean;
  accessToken: string | null;
  currentConnection: SheetConnection | null;
  externalError?: string | null;
  onSignIn: () => void;
  onConnectSheet: (connection: SheetConnection) => void;
  onCreateNewSheet: (title: string, seedCsvText?: string) => Promise<void>;
  onClose: () => void;
}

export const SheetSetupModal: React.FC<SheetSetupModalProps> = ({
  isOpen,
  isAuthenticated,
  isSigningIn,
  accessToken,
  currentConnection,
  externalError,
  onSignIn,
  onConnectSheet,
  onCreateNewSheet,
  onClose,
}) => {
  const [sheetInput, setSheetInput] = useState(
    currentConnection?.spreadsheetId ?? ''
  );
  const [loadedMeta, setLoadedMeta] = useState<SheetConnection | null>(
    currentConnection
  );
  const [selectedTab, setSelectedTab] = useState<string>(
    currentConnection?.sheetName ?? ''
  );
  const [newSheetTitle, setNewSheetTitle] = useState('SippinSlow Orders');
  const [csvSeedText, setCsvSeedText] = useState<string | undefined>(undefined);
  const [csvFileName, setCsvFileName] = useState<string>('');
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleInspectSheet = async () => {
    if (!accessToken) return;
    setErrorMsg(null);
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setErrorMsg(
        'Masukkan URL Google Sheets yang valid (contoh: https://docs.google.com/spreadsheets/d/...) atau ID spreadsheet.'
      );
      return;
    }

    setIsLoadingMeta(true);
    try {
      const gid = extractSpreadsheetGid(sheetInput);
      const meta = await fetchSpreadsheetMetadata(
        accessToken,
        id,
        undefined,
        gid
      );
      setLoadedMeta(meta);
      setSelectedTab(meta.sheetName);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membaca metadata Google Sheets. Pastikan akun Google Anda memiliki akses edit ke file ini.'
      );
    } finally {
      setIsLoadingMeta(false);
    }
  };

  const handleApplyConnection = () => {
    if (!loadedMeta) return;
    const chosenTab =
      loadedMeta.availableSheets.find((s) => s.title === selectedTab) ??
      loadedMeta.availableSheets[0];

    onConnectSheet({
      ...loadedMeta,
      sheetName: chosenTab.title,
      sheetId: chosenTab.sheetId,
    });
    onClose();
  };

  const handleCsvFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) {
      setCsvSeedText(undefined);
      setCsvFileName('');
      return;
    }
    const text = await file.text();
    setCsvSeedText(text);
    setCsvFileName(file.name);
  };

  const handleCreate = async () => {
    if (!newSheetTitle.trim()) return;
    setErrorMsg(null);
    setIsCreating(true);
    try {
      await onCreateNewSheet(newSheetTitle.trim(), csvSeedText);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat spreadsheet baru.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-setup-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-700" />
            <h2
              id="sheet-setup-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              Hubungkan Google Sheets SippinSlow
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan sheet"
            className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 px-4 py-4 sm:px-6 sm:py-5">
          {!isAuthenticated || !accessToken ? (
            <div className="space-y-4 rounded-md border border-slate-200 bg-slate-50 p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Masuk dengan Akun Google Pemilik Spreadsheet
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Agar web dapat membaca dan menulis pesanan langsung ke Google
                  Sheets Anda secara real-time, masuk terlebih dahulu dengan
                  akun Google yang memiliki akses ke spreadsheet orderan.
                </p>
              </div>
              <div className="max-w-xs">
                <GoogleSignInButton
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  label={isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Option A: Connect Existing Spreadsheet */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-slate-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Hubungkan ke Spreadsheet yang Sudah Ada
                  </h3>
                </div>
                <p className="text-xs text-slate-600">
                  Tempel URL lengkap atau ID dari Google Sheets bot WhatsApp Anda
                  sebelumnya.
                </p>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 px-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleInspectSheet}
                    disabled={isLoadingMeta}
                    className="h-10 rounded-md bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:bg-slate-400 whitespace-nowrap shrink-0"
                  >
                    {isLoadingMeta ? 'Memeriksa...' : 'Periksa Sheet'}
                  </button>
                </div>

                {loadedMeta && (
                  <div className="space-y-3 rounded-md border border-emerald-200 bg-emerald-50/60 p-4">
                    <div className="text-xs text-slate-700">
                      Spreadsheet ditemukan:{' '}
                      <span className="font-semibold text-slate-900">
                        {loadedMeta.spreadsheetTitle}
                      </span>
                    </div>

                    <div>
                      <label
                        htmlFor="sheet-tab-select"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Pilih Nama Tab Lembar Kerja
                      </label>
                      <select
                        id="sheet-tab-select"
                        value={selectedTab}
                        onChange={(e) => setSelectedTab(e.target.value)}
                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        {loadedMeta.availableSheets.map((tab) => (
                          <option key={tab.sheetId} value={tab.title}>
                            {tab.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={handleApplyConnection}
                      className="h-10 w-full rounded-md bg-emerald-700 px-4 text-xs font-medium text-white transition-colors hover:bg-emerald-800"
                    >
                      Gunakan Tab &ldquo;{selectedTab}&rdquo; &amp; Sinkronkan
                    </button>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200 pt-5">
                <div className="flex items-center gap-2">
                  <PlusCircle className="h-4 w-4 text-slate-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Atau Buat Spreadsheet Baru di Google Drive Anda
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Buat file baru dengan struktur 10 kolom SippinSlow, atau unggah
                  file backup CSV dari perangkat Anda secara opsional.
                </p>

                <div className="mt-3 space-y-3">
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder="Nama spreadsheet baru"
                    className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />

                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 hover:bg-slate-100">
                    <span className="flex items-center gap-2 truncate">
                      <Upload className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      {csvFileName
                        ? `File CSV: ${csvFileName}`
                        : 'Impor file CSV lokal (opsional)'}
                    </span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleCsvFileChange}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleCreate}
                    disabled={isCreating}
                    className="h-10 rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    {isCreating
                      ? 'Membuat Spreadsheet...'
                      : 'Buat Spreadsheet Baru'}
                  </button>
                </div>
              </div>
            </>
          )}

          {(errorMsg || externalError) && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              {errorMsg || externalError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { MenuPriceMap, PaymentSettings } from '../types/order';
import { DEFAULT_MENU_ITEMS } from '../utils/orderUtils';

interface PriceSettingsModalProps {
  isOpen: boolean;
  menuPrices: MenuPriceMap;
  paymentSettings: PaymentSettings;
  knownMenuNames: string[];
  onSave: (prices: MenuPriceMap, settings: PaymentSettings) => void;
  onClose: () => void;
}

export const PriceSettingsModal: React.FC<PriceSettingsModalProps> = ({
  isOpen,
  menuPrices,
  paymentSettings,
  knownMenuNames,
  onSave,
  onClose,
}) => {
  const [pricesDraft, setPricesDraft] = useState<MenuPriceMap>({
    ...menuPrices,
  });
  const [settingsDraft, setSettingsDraft] = useState<PaymentSettings>({
    ...paymentSettings,
  });

  if (!isOpen) return null;

  const allItems = Array.from(
    new Set([...DEFAULT_MENU_ITEMS, ...knownMenuNames, ...Object.keys(pricesDraft)])
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(pricesDraft, settingsDraft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="price-settings-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="price-settings-title"
              className="text-base font-semibold text-slate-900"
            >
              Pengaturan Harga Menu &amp; Info Pembayaran Invoice
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Digunakan untuk menghitung tagihan otomatis di halaman dan caption
              invoice
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Identitas Toko &amp; Rekening Pembayaran
            </h3>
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
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, storeName: e.target.value }))
                  }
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
                  onChange={(e) =>
                    setSettingsDraft((s) => ({
                      ...s,
                      storeWhatsapp: e.target.value,
                    }))
                  }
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
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    storeTagline: e.target.value,
                  }))
                }
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="store-bank"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Info Transfer Bank / E-Wallet / QRIS (tampil saat status Belum Lunas)
              </label>
              <textarea
                id="store-bank"
                rows={3}
                value={settingsDraft.bankInfo}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, bankInfo: e.target.value }))
                }
                placeholder="Contoh: BCA 1234567890 a.n. SippinSlow&#10;Mandiri 0987654321 a.n. SippinSlow"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Harga Satuan Menu (Rp)
            </h3>
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {allItems.map((name) => (
                <div
                  key={name}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="text-xs font-medium text-slate-800">
                    {name}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={pricesDraft[name] ?? 0}
                    onChange={(e) =>
                      setPricesDraft((prev) => ({
                        ...prev,
                        [name]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    aria-label={`Harga default ${name}`}
                    className="h-8 w-32 rounded border border-slate-300 px-2.5 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="h-10 rounded-md bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Simpan Pengaturan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

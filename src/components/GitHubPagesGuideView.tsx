import React, { useState } from 'react';
import { Check, Copy, Globe } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';

const WORKFLOW_YAML = `name: Deploy SippinSlow to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm install --legacy-peer-deps
      - run: npm run build
        env:
          sippinslow_order: \${{ secrets.sippinslow_order }}
          SIPPINSLOW_ORDER: \${{ secrets.SIPPINSLOW_ORDER }}
          VITE_DEFAULT_SPREADSHEET_ID: \${{ vars.VITE_DEFAULT_SPREADSHEET_ID }}
      - run: rm -rf ./dist/assets/aistudio
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4`;

export const GitHubPagesGuideView: React.FC = () => {
  const [copiedYaml, setCopiedYaml] = useState(false);

  const handleCopyYaml = async () => {
    await navigator.clipboard.writeText(WORKFLOW_YAML);
    setCopiedYaml(true);
    setTimeout(() => setCopiedYaml(false), 2000);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2 text-slate-900">
          <Globe className="h-5 w-5" />
          <h2 className="text-lg font-semibold">
            Panduan Deploy ke mfrzkndi.github.io/sippin-slow
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Aplikasi ini belum otomatis ter-upload ke repositori GitHub Anda.
          Unduh/export proyek ini (file workflow{' '}
          <code className="font-mono">.github/workflows/deploy.yml</code> sudah
          disertakan), lalu push ke repositori{' '}
          <code className="font-mono">mfrzkndi/sippin-slow</code>.
        </p>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            01. Daftarkan Domain GitHub Pages di Firebase Authorized Domains
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Agar tombol <strong>Sign in with Google</strong> berfungsi saat
            dibuka di{' '}
            <span className="font-mono">https://mfrzkndi.github.io/sippin-slow/</span>,
            tambahkan domain <span className="font-mono">mfrzkndi.github.io</span>{' '}
            di Firebase Console proyek Anda (<span className="font-mono">{firebaseConfig.projectId}</span>):
          </p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs text-slate-700">
            <li>
              Buka Firebase Console → pilih proyek{' '}
              <span className="font-mono font-medium">{firebaseConfig.projectId}</span>.
            </li>
            <li>
              Masuk ke menu <strong>Authentication</strong> → tab{' '}
              <strong>Settings</strong> → bagian{' '}
              <strong>Authorized domains</strong>.
            </li>
            <li>
              Klik <strong>Add domain</strong> lalu masukkan{' '}
              <span className="font-mono">mfrzkndi.github.io</span>.
            </li>
          </ol>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            02. Aktifkan GitHub Pages &amp; Push ke Branch main
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Di repositori <span className="font-mono">mfrzkndi/sippin-slow</span>,
            buka <strong>Settings → Pages → Source</strong> lalu pilih{' '}
            <strong>GitHub Actions</strong>. Agar spreadsheet juga otomatis
            ter-load di GitHub Pages, tambahkan secret{' '}
            <span className="font-mono">sippinslow_order</span> berisi URL
            Google Sheets di <strong>Settings → Secrets and variables → Actions → Repository secrets</strong>. File workflow berikut sudah ada di
            proyek ini (<span className="font-mono">.github/workflows/deploy.yml</span>):
          </p>

          <div className="relative mt-3 overflow-hidden rounded-md border border-slate-200 bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-[11px] text-slate-400">
              <span className="font-mono">.github/workflows/deploy.yml</span>
              <button
                type="button"
                onClick={handleCopyYaml}
                className="flex items-center gap-1.5 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                {copiedYaml ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Salin YAML
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              {WORKFLOW_YAML}
            </pre>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            03. Cara Sinkronisasi Real-Time Antar Perangkat
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Semua data order disimpan langsung ke Google Sheets Anda tanpa
            perantara database tambahan. Setiap kali admin atau kasir mencatat,
            mengedit, atau menghapus pesanan dari perangkat mana pun melalui
            halaman GitHub Pages Anda, Google Sheets langsung diperbarui dan
            tampilan web melakukan sinkronisasi otomatis secara berkala.
          </p>
        </div>
      </div>
    </div>
  );
};

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const defaultSheetInput =
    process.env.sippinslow_order ||
    env.sippinslow_order ||
    process.env.SIPPINSLOW_ORDER ||
    env.SIPPINSLOW_ORDER ||
    process.env.VITE_DEFAULT_SPREADSHEET_ID ||
    env.VITE_DEFAULT_SPREADSHEET_ID ||
    '';
  const defaultSheetTab =
    process.env.sippinslow_sheet_tab ||
    env.sippinslow_sheet_tab ||
    process.env.SIPPINSLOW_SHEET_TAB ||
    env.SIPPINSLOW_SHEET_TAB ||
    process.env.VITE_DEFAULT_SHEET_TAB ||
    env.VITE_DEFAULT_SHEET_TAB ||
    '';
  const adminEmailsInput =
    process.env.VITE_ADMIN_EMAILS ||
    env.VITE_ADMIN_EMAILS ||
    process.env.ADMIN_EMAILS ||
    env.ADMIN_EMAILS ||
    '';

  return {
    base: './',
    define: {
      __SIPPINSLOW_SHEET_INPUT__: JSON.stringify(defaultSheetInput),
      __SIPPINSLOW_SHEET_TAB__: JSON.stringify(defaultSheetTab),
      __SIPPINSLOW_ADMIN_EMAILS__: JSON.stringify(adminEmailsInput),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

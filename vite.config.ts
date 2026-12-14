import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {nodePolyfills} from 'vite-plugin-node-polyfills';

function orderlyUiSheetFixPlugin() {
  return {
    name: 'orderly-ui-sheet-fix',
    transform(code: string, id: string) {
      if (id.includes('@orderly.network/net/dist/index')) {
        if (!code.includes('console.error("public WebSocket error:", event)')) {
          return null;
        }
        return {
          code: code.replace(
            'console.error("public WebSocket error:", event)',
            'console.warn("public WebSocket reconnecting:", event)',
          ),
          map: null,
        };
      }
      if (!id.includes('@orderly.network/ui/dist/index')) {
        return null;
      }
      if (!code.includes('props?.closeClassName')) {
        return null;
      }
      const patched = code
        .replace(
          /overlayClassName,\s*children,\s*\.\.\.props/g,
          'overlayClassName,\n    closeClassName,\n    onClose,\n    children,\n    ...props',
        )
        .replace(/props\?\.closeClassName/g, 'closeClassName')
        .replace(/props\?\.onClose/g, 'onClose');
      return { code: patched, map: null };
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      orderlyUiSheetFixPlugin(),
      nodePolyfills({
        globals: {
          Buffer: true,
          global: true,
          process: true,
        },
        protocolImports: true,
      }),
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
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        '@orderly.network/hooks',
        '@orderly.network/markets',
        '@orderly.network/portfolio',
        '@orderly.network/react-app',
        '@orderly.network/trading',
        '@orderly.network/types',
        '@orderly.network/ui',
        '@orderly.network/ui-scaffold',
        '@orderly.network/wallet-connector',
      ],
      rolldownOptions: {
        plugins: [orderlyUiSheetFixPlugin()],
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: [
        { find: '@', replacement: path.resolve(__dirname, '.') },
        {
          find: /^@coral-xyz\/anchor$/,
          replacement: path.resolve(__dirname, 'node_modules/@coral-xyz/anchor/dist/cjs/index.js'),
        },
        {
          find: /^cross-fetch$/,
          replacement: path.resolve(__dirname, 'src/shims/cross-fetch.ts'),
        },
        {
          find: /^whatwg-fetch$/,
          replacement: path.resolve(__dirname, 'src/shims/cross-fetch.ts'),
        },
        {
          find: /^use-sync-external-store\/shim(\/index\.js)?$/,
          replacement: path.resolve(__dirname, 'src/shims/use-sync-external-store-shim.ts'),
        },
        {
          find: /^@amplitude\/analytics-browser$/,
          replacement: path.resolve(__dirname, 'src/shims/amplitude-noop.ts'),
        },
      ],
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

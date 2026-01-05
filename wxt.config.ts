import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { SUPPORTED_PLATFORM_PATTERNS } from './lib/platforms';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-vue'],
  vite: () => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    plugins: [tailwindcss() as any],
    resolve: {
      alias: {
        // Use runtime-only build of vue-i18n to avoid CSP 'unsafe-eval' errors
        'vue-i18n': 'vue-i18n/dist/vue-i18n.runtime.esm-bundler.js',
      },
    },
  }),
  manifest: {
    name: '派派流',
    description: '多直播画中画聚合插件 - 同时观看所有主播们的反应',
    version: '1.0.0',
    permissions: ['activeTab', 'scripting', 'storage', 'tabs'],
    host_permissions: [...SUPPORTED_PLATFORM_PATTERNS],
    action: {
      default_icon: 'logo.png',
    },
    icons: {
      '16': 'logo-small.png',
      '32': 'logo-small.png',
      '48': 'logo-small.png',
      '96': 'logo.png',
      '128': 'logo.png',
    },
  },
});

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
    default_locale: 'zh_CN',
    name: '__MSG_appName__',
    description: '__MSG_appDesc__',
    version: '1.2.4',
    permissions: ['activeTab', 'scripting', 'storage'],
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

import { createI18n } from 'vue-i18n';

// Import separate locale files
import en from './locales/en';
import zhCN from './locales/zh-CN';
import ja from './locales/ja';
import ko from './locales/ko';

const messages = {
  en,
  'zh-CN': zhCN,
  ja,
  ko,
};

const getBrowserLocale = () => {
  const lang = navigator.language;
  if (lang === 'zh-CN') return 'zh-CN';
  if (lang.startsWith('ja')) return 'ja';
  if (lang.startsWith('ko')) return 'ko';
  return 'en';
};

const i18n = createI18n({
  legacy: false,
  locale: getBrowserLocale(),
  fallbackLocale: 'en',
  messages,
});

export default i18n;

import { createI18n } from 'vue-i18n';

const messages = {
  en: {
    app: {
      title: 'Party Stream',
      status: {
        connecting: 'Connecting...',
        connected: 'Connected: {platform}',
        unsupported: 'Unsupported Page',
        error: 'Connection Failed',
      },
    },
    home: {
      selectRegion: 'Select Region',
      selectStreamArea: 'Select Stream Area',
      selectHint: 'Click to frame a video snippet for co-streaming.',
      dragToSelect: 'Drag to select stream area',
      pending: 'Pending',
      deployed: 'Active',
      emptyPending: 'No pending captures',
      emptyDeployed: 'No active windows',
      deployFailed: 'Deploy Failed',
      cannotDeployToSource: 'Cannot deploy to source tab',
      tryRefresh: 'Please try refreshing source/target pages.',
      deployError: 'Error during deployment',
    },
    actions: {
      deploy: 'Deploy',
      remove: 'Remove',
      mute: 'Mute',
      unmute: 'Unmute',
      close: 'Close',
      unpin: 'Unpin (Dock)',
      viewAll: 'View Details',
      clearAll: 'Clear All',
      toggleMuteAll: 'Mute All / Unmute All',
      confirmClearAll: 'Are you sure you want to close all windows?',
      confirmRemoveAllPending: 'Are you sure you want to remove all pending captures?',
    },
    settings: {
      title: 'Settings',
      theme: 'Theme',
      language: 'Language',
      themes: {
        system: 'System',
        light: 'Light',
        dark: 'Dark',
      },
      languages: {
        system: 'System',
        en: 'English',
        zh: 'Chinese',
      },
      quality: 'Streaming Quality',
      qualities: {
        low: 'Low (720p)',
        standard: 'Standard (1080p)',
        high: 'High (2K)',
        ultra: 'Ultra (4K)',
      },
    },
  },
  'zh-CN': {
    app: {
      title: '派派流',
      status: {
        connecting: '检测中...',
        connected: '已连接: {platform}',
        unsupported: '不支持的页面',
        error: '无法检测平台',
      },
    },
    home: {
      selectRegion: '框选区域',
      dragToSelect: '拖拽以选择直播区域',
      pending: '待部署捕获',
      deployed: '已部署窗口',
      emptyPending: '暂无待部署区域',
      emptyDeployed: '暂无已部署窗口',
      cannotDeployToSource: '无法部署到源标签页',
    },
    actions: {
      deploy: '部署',
      remove: '移除',
      mute: '静音',
      unmute: '取消静音',
      close: '关闭',
      clearAll: '全部关闭',
      toggleMuteAll: '全部静音/取消',
    },
    settings: {
      title: '设置',
      theme: '主题',
      language: '语言',
      themes: {
        system: '跟随系统',
        light: '浅色',
        dark: '深色',
      },
      languages: {
        system: '跟随系统',
        en: 'English',
        zh: '中文',
      },
      quality: '画质设置',
      qualities: {
        low: '流畅 (720p)',
        standard: '高清 (1080p)',
        high: '超清 (2K)',
        ultra: '蓝光 (4K)',
      },
    },
  },
};

const i18n = createI18n({
  legacy: false,
  locale: navigator.language === 'zh-CN' ? 'zh-CN' : 'en',
  fallbackLocale: 'en',
  messages,
});

export default i18n;

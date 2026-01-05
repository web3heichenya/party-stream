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
      pending: 'Pending',
      deployed: 'Active',
      emptyPending: 'No pending captures',
      emptyDeployed: 'No active windows',
      deployFailed: 'Deploy Failed',
      cannotDeployToSource: 'Cannot deploy to source tab',
      tryRefresh: 'Please try refreshing source/target pages.',
      deployError: 'Error during deployment',
      dragToSelect: 'Drag to select stream area',
      regionSelectedSuccess: 'Region selected, please switch to target page to deploy',
    },
    actions: {
      deploy: 'Deploy',
      remove: 'Remove',
      mute: 'Mute',
      unmute: 'Unmute',
      close: 'Close',
      unpin: 'Unpin (Dock)',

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
      pending: '待部署捕获',
      deployed: '已部署窗口',
      emptyPending: '暂无待部署区域',
      emptyDeployed: '暂无已部署窗口',
      cannotDeployToSource: '无法部署到源标签页',
      dragToSelect: '拖拽以选择直播区域',
      regionSelectedSuccess: '区域已选择，请切换到目标页面进行部署',
    },
    actions: {
      deploy: '部署',
      remove: '移除',
      mute: '静音',
      unmute: '取消静音',
      close: '关闭',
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

# Party Stream (派派流)

<p align="center">
  <img src="public/logo.png" alt="Logo" width="120" />
</p>

**Party Stream** 是一款强大的多直播画中画聚合浏览器插件，允许你在同一个页面上同时观看多个直播平台的直播流。通过 WebRTC 技术的高效传输，它能将不同直播间的画面以低延迟汇聚到一个屏幕上，并支持自由拖拽、缩放和静音控制。

## ✨ 核心特性

- **多平台支持**：支持 **Bilibili (B站)**、**斗鱼**、**虎牙**、**抖音**、**TikTok** 、**Twitch** 和 **Youtube** 直播平台。
- **画中画聚合**：将多个直播流以画中画 (PiP) 形式悬浮在当前页面，实现多视角同屏观看。
- **页面内快捷入口**：在有效视频元素悬停时显示快捷按钮，支持直接操作当前视频。
- **原生小窗播放**：支持对普通网页 `video` 直接调用浏览器原生 PiP，独立于 Party Stream 主流程。
- **智能识别**：自动识别直播间信息（主播名、房间号、平台），支持新版斗鱼页面。
- **自由操控**：
  - 🖱️ **拖拽移动**：随意调整窗口位置。
  - 📐 **自由缩放**：保持比例调整窗口大小。
  - 🔇 **独立静音**：单独控制每个画面的声音大小。
- **区域选择**：支持手动框选屏幕Video区域进行推流。
- **样式隔离**：采用 Shadow DOM 思想的样式隔离，不污染宿主页面布局。

## 🛠️ 技术栈

本项目基于现代化的前端技术栈构建：

- **核心框架**: [WXT](https://wxt.dev/) (Web Extension Tools) - 下一代浏览器扩展开发框架
- **UI 框架**: [Vue 3](https://vuejs.org/) - 响应式 UI 开发
- **语言**: [TypeScript](https://www.typescriptlang.org/) - 类型安全
- **样式**: [Tailwind CSS](https://tailwindcss.com/) (v4) - 原子化 CSS
- **流媒体传输**: WebRTC - 实现页面间低延迟视频流传输

## 📂 项目结构

```
party-stream/
├── assets/             # 静态资源 (图标, 样式)
│   └── styles/         # 全局和组件样式 (content.css)
├── components/         # UI 组件
│   ├── pip-overlay.ts  # 画中画悬浮窗组件
│   └── region-selector.ts # 区域选择器组件
├── entrypoints/        # WXT 入口文件
│   ├── background.ts   # 后台服务 Worker
│   ├── content.ts      # 注入脚本 (负责推流和渲染)
│   └── popup/          # 插件弹窗 UI
├── services/           # 核心业务逻辑
│   ├── dom-capture.ts  # DOM 元素捕获
│   ├── video-capture/  # 视频流捕获
│   ├── webrtc-streamer.ts # WebRTC 传输信令
│   └── info-capture/   # 平台信息提取策略 (B站/斗鱼/虎牙/抖音/TikTok/Twitch)
└── wxt.config.ts       # WXT 配置文件
```

## 🚀 开发指南

### 环境要求

- Node.js >= 18
- pnpm (推荐) 或 npm/yarn

### 安装依赖

```bash
pnpm install
```

### 启动开发服务器

```bash
pnpm dev
```

此命令会启动 WXT 开发服务器，并自动在 Chrome 中加载未打包的扩展。修改代码后会自动热重载 (HMR)。

### 构建生产版本

```bash
# 构建 Chrome 版本
pnpm build

# 构建 Firefox 版本
pnpm build:firefox
```

构建产物将输出到 `.output/` 目录。

## 📖 使用指南

### 流程 A：使用 Party Stream 主流程

1. **安装插件**：加载构建好的扩展。
2. **打开源页面**：
   - 支持平台：打开直播页后使用 **选区添加到待部署**
   - 普通视频页：对目标 `video` 使用 **添加到待部署**
3. **切换到目标页**：打开你希望承载悬浮窗的页面。
4. **部署到此页**：
   - 使用页面内快捷菜单里的 **部署到此页**
   - 或通过插件 popup 对待部署项执行部署
5. **管理窗口**：
   - 悬浮窗支持拖拽、缩放、音量控制、关闭与恢复待部署
   - 已部署窗口可保存为场景，后续一键恢复

### 流程 B：使用独立工具功能

1. 在任意包含有效 `video` 的网页上悬停视频。
2. 点击 Party Stream 图标按钮。
3. 选择 **原生小窗播放**。
4. 浏览器会直接进入原生 PiP，此流程不经过待部署、部署和场景管理。

### 使用说明

- 页面内快捷入口默认开启，可在 **设置 -> 页面内快捷操作** 中关闭。
- 页面内快捷入口会在有效视频元素上显示，不会对所有 `video` 无差别展示。
- 原生小窗播放依赖浏览器本身对 Picture-in-Picture 的支持。

## 🤝 贡献

欢迎提交 Issue 或 Pull Request 来改进项目！

## 📄 许可证

[MIT](LICENSE)

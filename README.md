# Poko Dashboard

一个基于 Next.js 的像素风控制台，用双屏界面展示 Bot 状态、Pixel Office 场景和 Bot 图鉴视图。

## 功能

- 双屏 dashboard 首页
- Pixel Office 独立页面
- Bot Info Dex 独立页面
- 基于 OpenClaw 本地数据的实时/演示状态接口

## 技术栈

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS 4

## 本地运行

```bash
npm install
npm run dev
```

默认运行在 [http://localhost:3002](http://localhost:3002)。

## 常用命令

```bash
npm run dev
npm run build
npm run start
npm run font:atlas
```

## 数据来源

项目会优先读取本机 OpenClaw 配置和运行状态；如果本地环境不可用，部分页面会回退到演示数据。

可选环境变量：

- `OPENCLAW_HOME`: 指定 OpenClaw 数据目录

## 发布到 GitHub

建议在首次发布前确认：

- `.DS_Store`、`.next`、`node_modules` 等本地文件已忽略
- README、许可证和截图等仓库信息已补充完整
- 如需开源，检查是否包含不适合公开的本地路径或私人配置

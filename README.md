# 金耀魔法记忆 · Goldy Magic Memory

Goldy 魔法系列记事本应用（初版）。用于随手记录想法、待办与提醒，数据保存在本机浏览器。

## 功能

- 新建 / 编辑 / 删除备忘，长文自动换行
- 备忘按时间倒序展示，记录创建时间
- 简体中文 / English 界面切换，语言选择本机记忆
- 数据持久化在浏览器 localStorage，初版不接账号与云同步
- 暖金珠光主题，适配 320 / 375 / 390 / 430 宽度

## 技术栈

- 单页静态页面，原生 HTML / CSS / JavaScript，无构建工具、无外部框架
- `index.html` 内联样式与脚本；`manifest.webmanifest` 为 PWA 清单；`favicon.svg` 为应用图标

## 本地运行

直接用浏览器打开 `index.html`，或在目录下起静态服务：

```bash
python3 -m http.server 8080
# 访问 http://localhost:8080
```

## 数据与隐私

未登录时所有备忘仅保存在当前设备浏览器内；清除浏览器数据会一并删除备忘。后续版本再考虑账号登录与跨设备同步。

## 版本口径

版本号按时间戳命名（`YYYYMMDD-HHMM`）。

## 共用模板

共用布局、时间栏、使用指引和分享规则来自 [Goldy Apps 通用规则](GOLDY-APPS-COMMON-RULES.md) 与 [通用代码本](GOLDY-APPS-COMMON-CODE.md)。默认主题为月光暖金。底部导航进入写备忘或我的备忘，列表时间栏按创建时间筛选。

备忘沿用 `goldy.notepad.v1` 本地存储。当前版本适合日常备忘，请使用专门的密码管理器保存密码。

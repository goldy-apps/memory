# Goldy Magic Memory｜共享首页接入记录 20261215-1509

- 通用规则唯一入口：[Goldy Apps 通用规则本](https://github.com/goldy-apps/goldy-apps.github.io/blob/main/GOLDY-APPS-COMMON-RULES.md)。遵循 GA-COMMON-LIVE：只引用正式共享运行组件，备份不作为运行来源。
- 保留 `/english/shared-home.html?app=memory`，重新加载读取英语实际最新共享首页 DOM、CSS、标记的运行脚本和素材；不复制天使换装代码、场景或素材。记忆本自己的气泡、快捷分类、备忘、日期及过去/现在/未来栏目独立维护。
- 表头及导航使用 `/english/shared/chrome/current/goldy-header.css`、`/english/shared/chrome/current/goldy-header.js`、`/english/shared/chrome/current/goldy-nav.css`、`/english/shared/chrome/current/goldy-nav-space.js`；当前45px、5px底留白、30%透明度由英语母版管理。母版发布并重新加载即可跟随；旧本地表头与备份导航引用移除。保留原五栏目、图标、品牌、主题色（含原月光暖金）、语言和用户存储键。场景主题变化调用共享 setTheme 接口，记忆本设置入口调用共享主题窗口。
- 账号接入英语共享 Goldy Account；备忘数据仍只在本机，不上传、不迁移、不清空。源已接入，实际账号、Pages 和手机显示未验收。

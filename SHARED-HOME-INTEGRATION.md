# Goldy Magic Memory｜共享首页接入记录 20261215-1509

- 通用规则唯一入口：[Goldy Apps 通用规则本](https://github.com/goldy-apps/goldy-apps.github.io/blob/main/GOLDY-APPS-COMMON-RULES.md)。遵循 GA-COMMON-LIVE：只引用正式共享运行组件，备份不作为运行来源。
- 保留 `/english/shared-home.html?app=memory`，重新加载读取英语实际最新共享首页 DOM、CSS、标记的运行脚本和素材；不复制天使换装代码、场景或素材。记忆本自己的气泡、快捷分类、备忘、日期及过去/现在/未来栏目独立维护。
- 表头及导航使用 `/english/shared/chrome/current/goldy-header.css`、`/english/shared/chrome/current/goldy-header.js`、`/english/shared/chrome/current/goldy-nav.css`、`/english/shared/chrome/current/goldy-nav-space.js`；当前45px、5px底留白、30%透明度由英语母版管理。母版发布并重新加载即可跟随；旧本地表头与备份导航引用移除。保留原五栏目、图标、品牌、主题色（含原月光暖金）、语言和用户存储键。场景主题变化调用共享 setTheme 接口，记忆本设置入口调用共享主题窗口。
- 账号接入英语共享 Goldy Account；备忘数据仍只在本机，不上传、不迁移、不清空。源已接入，实际账号、Pages 和手机显示未验收。

- 20261215-1512-shared：修正1512英语半圆菜单未纳入共享标记的问题。记忆本不再渲染旧独立悬浮卡片，传入自身原七个快捷分类、图标和真实编辑入口；直接使用母版半圆菜单及定位交互，不引入英语听说读写。先注册宿主接口再加载实时共享首页，校验 ready/error 与母版版本；保留底部完整分类及原备忘数据。母版脚本仍为唯一运行源。真机及部署待验。

- 20261215-1522：按用户要求仅清理记忆本旧独立悬浮框及背景冲突，不另写悬浮框，不执行新一轮母版同步。删除历史 memory-float、独立工具/角色样式、滑动提示及重复场景背景。原共享首页入口、已接入的英语母版菜单参数及真实备忘功能保留；气泡与下方普通业务分类保留。背景原失效原因：中央通用普通页面背景选择器优先级更高，覆盖了宿主场景；首页明确标记 data-goldy-page-bg=preserve，离开首页即移除标记，场景只接收英语共享首页发布的真实图片地址，不设独立固定图。底部业务分类回归正常文档流，不再负边距覆盖共享场景。静态检查通过，部署及真机待验。

- 20261215-shared-cards：气泡原形状、文字及位置保留，主体背景各色停止点与两小圆泡均70%不透明/30%透明。下方所有业务分类及自定义分类删除本地卡片外观/渲染，直接加载英语实际 `/english/shared/home/current/goldy-home-cards.js`，调用 GoldyHomeCards.renderGrid，仅提供名称、图标和真实业务回调；继承英语听说读写卡片四列、尺寸、圆角、主题渐变透明、光影和单行标签。旧卡片CSS不再加载，原业务及数据不动。母版发布后重新加载自动跟随。真机待验。

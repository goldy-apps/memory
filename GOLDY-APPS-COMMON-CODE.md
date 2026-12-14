# Goldy Apps 通用代码本

## 通用模板——表头、时间、导航栏（GA-HEADER / GA-TIME / GA-NAV）

用户指定视觉母版：2026-12-15 08:42 营销 App 中文截图。来源固定提交： [marketing/31076263ee615f02befe15431ee10c737b29528f](https://github.com/goldy-apps/marketing/tree/31076263ee615f02befe15431ee10c737b29528f)。本次是可复用候选代码归档，非跨应用上线；英文同布局、加粗为本次新增，尚未真机验收。旧通用代码本历史档案保留。

- [通用 CSS](common-code/header-time-navigation/goldy-header-time-navigation.css)：从营销原 CSS 提取首页表头布局及底部导航尺寸、原时间 CSS 全文；仅适配通用选择器、主题变量、取消英文特殊布局与轻字重。
- [通用 JS](common-code/header-time-navigation/goldy-header-time-navigation.js)：原时间 JS 全文 + 品牌名称和长名适配（不重建真实按钮、不修改存储、账号或业务）。
- [通用规则](GOLDY-APPS-COMMON-RULES.md)。

### GA-PAGE-BG｜通用主题与1号浅度

- [规则本第3节](GOLDY-APPS-COMMON-RULES.md) 与同一通用 CSS 的 GA-PAGE-BG 段一一对应。默认跟随应用真实当前主题；通过 `--goldy-theme-base` 映射实际主题实色（默认 `--ga-deep`、其次 `--gh-selected`），保持其他主题变量及组件配色不变。
- `--goldy-page-bg` 为主体独立变量。代码实现候选：白96% + 当前主题色4%，金色参考 `#FFFDF8`（真实当前金色主题标记 `data-goldy-active-theme="gold"`）；非金色不锁定色号。现有主题切换函数须同步更新主色与该标记；不能把应用默认色标记当成当前选择。旧浏览器混色不支持时以白色兜底。
- 通用 CSS 接入后，普通 body 自动应用1号底色；真正覆盖页面底层的包装容器单独标 `data-goldy-page-surface`，已确认特殊场景可在 body 标 `data-goldy-page-bg="preserve"`。不要把标记加到 header、导航、统计卡片、弹窗或按钮上。不要全局覆盖 `--ga-soft`、`--gh-soft` 等组件变量。
- 本次新增代码只归档，尚未进行各应用集成、实际主题切换及真机视觉验收。验收须检查金、粉、绿、蓝、紫及实际其他可选主题，所有页面主体、表头/卡片/导航保留原色。 

### 接入
1. 先读目标应用最新 main 和规则。保留实际 header、时间组件、导航以及其事件；body 增加 `data-goldy-common-shell`，并设置 `data-title-zh`、`data-title-en` 为应用实际品牌。已有 `#goldy-onboarding.goldy-header-controls` 及子结构沿用；无相同结构的应用需在保留原功能前提下映射类名。语言按钮按原顺序、使用 aria-pressed 真实状态；先确认语言事件能更新该状态。
2. 在原 CSS 后引入通用 CSS；清除目标应用对三模块的冲突旧覆盖，而不是并存两套布局。保留应用主题变量 --ga-* / --gh-*，保留英语透明背景。导航实际容器加 `data-goldy-main-nav`；原栏目、图标及路由不动，非 SVG 图标与标签分别可标 `data-goldy-nav-icon` / `data-goldy-nav-label`。保留应用实际导航宽度及内容安全区。
3. 通用 JS 替换原 goldy-time.js（不能重复加载两个时间监听器）；应按原业务使用 GoldyTime.markup / range 等接口，绑定原日期事件。已有 header.js 继续负责真实分享、语言、登录、设置；新适配器只补名称及字号。不直接复制营销 header.js 的营销专属账号和业务逻辑。旧标题缩放逻辑如有冲突须先删除/适配。
4. 对照用户截图验收；不同语言只换文字，不改变固定区域；窄屏长名自适应；真实按钮、滚轮、日期统计、导航选中状态、原路由和安全区均需验证。没有业务日期栏或主导航的页面不新增假功能。没有验证不得宣称像素级一致。

### 固定源码索引
- [goldy-header.css](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/goldy-header.css) · blob `d9e5d8f82174e99f468245ffba76e00c2235308f`
- [marketing-approved.css](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/marketing-approved.css) · blob `03961f501f1d2bcbef35d3b66b334976fd5b59db`
- [goldy-time.css](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/goldy-time.css) · blob `ec04b2b64d53e6a08f80c8e640af03591616d184`
- [goldy-time.js](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/goldy-time.js) · blob `70ba28267c790bdbbb9e8aa54fa7c0fb738de2e9`
- [goldy-compact-nav.css](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/goldy-compact-nav.css) · blob `6e68d611a9f1772350dd8a73bc76d543e0bc4947`
- [marketing-v1.css](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/marketing-v1.css) · blob `d170affead3d21dea7de5e72d6fa8f8f8e1a3d68`
- [goldy-header.js](https://github.com/goldy-apps/marketing/blob/31076263ee615f02befe15431ee10c737b29528f/goldy-header.js) · blob `f3c3568c18b98182e522874a16405f3655833dbe`


## 通用模板——使用指引、分享、账号与注册（生理期母版）

GA-FIRST / GA-SHARE / GA-INSTALL / GA-ACCOUNT / GA-REGISTER / GA-SETTINGS 对应 [通用规则本](GOLDY-APPS-COMMON-RULES.md) 同名章节。现阶段固定真实源码参考，不另行重写、复制或跨应用发布；用户还有待确认调整。1016 已验收安装指引和当前首次使用/账号实现应区分；当前所有跨应用适配尚未验收。

固定来源：[period dc230dd6e1ca0817e10b94828fa77fb0920cf2b5](https://github.com/goldy-apps/period/tree/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5)。

- [index.html](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/index.html) · blob `3c47024fa5a18978c37df8800b2e79fdfa9c14f3` — 真实依赖加载顺序、主题与入口。
- [goldy-header.js](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/goldy-header.js) · blob `8314390c10aea1d3fee88ac434c1b461549f842c` — 首次指引、分享、设备路径、语言、主题、账号页面切换和设置适配。
- [goldy-header.css](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/goldy-header.css) · blob `94f3102784bdaffe1dfa4671a2a56653d8c0d666` — 窗口与安装指引基础样式。
- [goldy-marketing-ui.css](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/goldy-marketing-ui.css) · blob `e7d927418ae0c0f7ec66cb477c1287babd4ef359` — 生理期实际首次页与注册页面样式（历史文件名不代表营销母版）。
- [goldy-marketing-account-ui.css](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/goldy-marketing-account-ui.css) · blob `bed2a3a164f1a82e013066108671adc276ce06f0` — 生理期实际账号样式及独立入口高度例外。
- [goldy-period-account.js](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/goldy-period-account.js) · blob `0490470d5246c8783b074820acbab4720e9d1d9b` — 实际账号表单、Firebase 身份校验与邮箱验证；不得直接照搬业务数据声明。
- [goldy-language-hint.js](https://github.com/goldy-apps/period/blob/dc230dd6e1ca0817e10b94828fa77fb0920cf2b5/goldy-language-hint.js) · blob `5e1e9b88266c4cfd82d92c76fbacb40bc8ab346f` — 未选语言点击锁定控件时的提示及选择后消失。

接入时抽取实际指引模块与组件级 CSS，替换应用专属品牌、链接、主题和真实账号/设置适配器；保留业务数据、既有存储、正式安装身份与授权边界。不要整体覆盖现有 header.js，不要引入营销专属选择器/历史覆盖导致表头回退。未开放账号不得伪造真实注册；注册、验证、登录与隐私声明按应用真实能力配置。保留已定稿通用表头与 GA-PAGE-BG，不用1号主体背景替代指引纯白底。

### GA-SHARE / GA-INSTALL 用户验收定稿（2026-12-15）

- [通用分享菜单 CSS](common-code/onboarding/goldy-share-menu.css)：直接提取用户确认的营销 20261215-0909 代码（[固定发布源码](https://github.com/goldy-apps/marketing/tree/817eafe04a16abf4e2e898f6a65186414dbb02f9)），仅将主题与语言选择器通用化。170px左对齐白框、1号浅底描边按钮、真实选中加深、11px灰字小勾反馈。
- [定点迁移脚本](common-code/onboarding/apply-share-guide.mjs)：按已确认营销实际代码修正分享菜单与主动安装指引；运行 `node apply-share-guide.mjs path/to/goldy-header.js`，旧源码不匹配停止，已经集成的应用不得重复执行。保留原有品牌、账号、设置和安装流程。用 `data-goldy-active-theme` 映射当前主题（不锁定其他应用色相）；必要时用 `--goldy-page-bg` 和 `--goldy-share-active` 提供当前主题颜色。CSS 后加载以替换旧样式。
- 已用原营销源码逐字重建已确认的 JS；营销 0909 分享菜单由用户确认。其他 App 未授权同步发布，不宣称已验收。桌面独立模式仅阻止自动弹出，主动入口保留，Android 不调用不可用原生安装提示。

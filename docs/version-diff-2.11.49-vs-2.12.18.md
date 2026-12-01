# 狗东 2.11.49 → 2.12.18 变更清单（第四次上游跟进）

- 官方包：`build/up/goudong-2.12.18-official.apk`（`versionName 2.12.18` / `versionCode 213`，13 dex，arm64-v8a）
- 判定基准：官方 2.11.49（`build/up/goudong-2.11.49-official.apk`，175 / 13 dex）
- 差异口径：**类描述符级**（dex 重新分区不算变更）。原始报告在 `build/up212/diff-49-21218.txt`（不入库）

## 规模

| 指标 | 数值 |
| --- | --- |
| 类总数 | 10,123 → 11,244（+1,121） |
| 新增类 | 1,352（含 17 个「纯重命名」对，实际新增 1,335） |
| 删除类 | 231 |
| 改动类 | 849（方法 +1,457 / −1,134 / ~2,727，字段与注解变更 213 个类） |
| 应用侧（`com.goudong.jd.*`）新增类 | 342 |
| 应用侧改动类 | 776 |

> 注意：2.12.18 把包**重新拆到了不同 dex**（gson / tink / jiguang 整体换 dex），
> 按路径比对会报出约 900 个假重命名。工具链一律按 descriptor 对齐。

## 1. 新功能族

### 1.1 高德抢兑（全新）
`GaodeRushFragment`（+14 个内部类）、`GaodeTimeHelper`（提现时间窗/北京时间换算）、
模型 `GaodeAccount` / `GaodeLevel` / `GaodeLevelsResult` / `GaodeActiveWithdrawTasks` /
`GaodeWithdrawTask` / `GaodeWithdrawSessionsPage` / `GaodePortalConfig`(`Store`/`Load`) /
`GaodeMallCatalog` / `GaodeMallProduct` / `GaodeFruitBalanceResult`；
`PortalRepository` 新增 `fetchGaodeAccounts` / `queryGaodeLevels` / `scheduleGaodeWithdraw` /
`cancelGaodeWithdraw` / `fetchGaodeWithdrawSessions` / `fetchGaodeWithdrawStatus` /
`loadGaodePortalConfig` / `setGaodeRushModePref` / `checkGaodeAuth` / `fetchGaodeMallCatalog` /
`fetchGaodeFruitBalance` / `fetchGaodeActiveWithdrawTasks`。

### 1.2 农行 · 农商抢兑（全新）
`NcmRushFragment`（+18 个内部类）、`NcmTimeHelper`、`NcmAccount` / `NcmWithdrawTask` /
`NcmWithdrawSessionsPage` / `NcmActiveWithdrawTasks` / `NcmScheduleResult` /
`NcmPortalConfig`(`Store`/`Load`)；`PortalRepository` 对称的一组 `ncm*` 方法。

### 1.3 登录位 / 频道位 / 京东位
`LoginSlotSession`、`PortalLoginSlot` / `PortalLoginSlotList` / `PortalLoginSlotProtocol` /
`PortalLoginSlotLivenessResult`、`ChannelSlotScan` / `ChannelSlotSpec` / `ChannelSlotLoginResult`、
`PortalJdSlotView` / `PortalJdSlotRefreshResult` / `PortalJdSlotJdInfo`；
`PortalRepository` 新增 `fetchLoginSlots` / `purchaseLoginSlot` / `reorderLoginSlots` /
`checkLoginSlotLiveness` / `createChannelSlotQr` / `pollChannelSlotQr` / `confirmChannelSlotQr` /
`fetchJdSlots` / `refreshJdSlot` / `continueJdSlotRisk` / `refreshChannelAccount` / `checkChannelAccount`。
`ProjectsFragment` 因此重写：`wxDeviceCard` / `renderWxProtocol` / `renderProtocolHub` /
`renderYybProtocol` / `gaSlotScanPanel` 等 40+ 个新方法。

### 1.4 协议中心重构
`ProtocolSlotPanel` / `ProtocolGaPanel` / `ProtocolActivityPicker` / `ProtocolProxyScanHelper` /
`ProtocolScanQuotaSource` / `WxProtocolScanFlow` / `QrCountdown`；
原来的「协议绑定」整页（`ProtocolBindActivity`）下线。

### 1.5 通知弹窗体系
`NotificationPopupDialog` / `NotificationPopupHtmlKt` / `NotificationPopupSuppressStore` /
`PortalDisplayMask`：启动弹窗 + HTML 渲染 + 抑制策略。

### 1.6 安全与存储
`SecurePrefs`；随包新增 **Tink**（`com.google.crypto.tink`，871 个类）用于本地加密。

### 1.7 设计系统宿主
`AppTheme` / `AppThemeKt.themeColor` / `AppTypography` / `AppTypographyKt`（`appText` /
`applyAppTextStyle` / `setTextSp`）/ `AppRadius` / `AppSpacing` / `AppSize`。全 App 颜色与字号
改走这一层 —— 第 46 轮的 Fathom Veil 就挂在 `themeColor` + `applyAppTextStyle` 上。

## 2. 既有功能的常规迭代

- **首页**：新增 `notificationCard`、`loadData` 拆成 `wxDeferred` / `slotsDeferred` 两路并发；
  `renderHome(snapshot, animateStagger)` 多了一个「入场错峰」参数。
- **任务页**：充值中心卡片重写（`renderRechargeHubCard`）、`convertCashToPoints`（`PortalCashConvertResult`）。
- **京东任务页**：`renderSlotPanel` / `buildJdSlotCard` / `refreshSlot(All)` / `loadJdSlots` 全量重写，
  `taskStickyBar` 相关方法改签名。
- **抢兑入口**：`ProjectRushListFragment.onCreateView` 增加大量卡片（新增入口 `onCreateView$11..19`）。
- **杂项**：`WechatFragment` / `ElmDailyRushFragment` / `ElmRushFragment` / `KuwoRushFragment` /
  `KugouRushFragment` 的日志与状态机调整，`AboutVersionActivity` 增加崩溃卡，`MoreFragment` 增加通知磁贴。

## 3. 对移植的影响（本轮处理）

| 现象 | 处理 |
| --- | --- |
| `smali/` 里塞进 Tink 后 dex1 索引溢出（`Unsigned short value out of range: 74027`） | Tink 整体搬进新的 `smali_classes15`（871 个类 / 9.3k 方法），dex 总数 13 → 15 |
| `HomeFragment.renderHome` 改签名 | 保留 `(snapshot, Z)`，方法体换回我方的 `HomeFirstCut` 委派 |
| `MainActivity` 55 个方法级变更（登录态重构继续） | 我方 3 处注入按锚点重贴；旧的 `$authLauncher$1$1` 类由上游删除 |
| `JPushHelper.ensureInitialized` 返回类型 `V` → `Z` | 按新签名短路（`return false`），推送继续屏蔽 |
| `UiKitKt` 新增 `applyCompactTabs(TabLayout)` | 删除该重载 + 对应 r8 lambda，全 App 只留玻璃实现 |
| `ProtocolBindActivity` 下线 | 清单条目删除 |
| 颜色 id 整体后移（新增 6 个 `slot_proto_*`） | `public.xml` / `R$color` 整份取上游，我方调色按**名字**重贴 |

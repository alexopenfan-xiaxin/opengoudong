# tools/upstream-2.12.18 — 第四次上游跟进（2.11.49 → 2.12.18）

把官方狗东 **2.12.18（versionCode 213）** 的功能变更移植进本仓库开源版所需的全部产物。
（前三次见 `tools/upstream-2.11.34/`、`tools/upstream-2.11.40/`、`tools/upstream-2.11.49/`。）

主题：**高德抢兑**（`GaodeRushFragment` / `GaodeTimeHelper` / 果园商城）、**农行·农商抢兑**（`Ncm*`）、
**登录位与频道位**（`LoginSlot*` / `ChannelSlot*` / `JdSlot*` + 扫码登录 + 续期风控）、
**协议中心重构**（`ProtocolSlotPanel` / `ChannelSlotScan` / 微信协议扫码）、
**通知弹窗**（`NotificationPopupDialog` + HTML 引擎）、`SecurePrefs` + Tink 加密，
以及设计系统宿主换成 `AppTheme` / `AppTypography` / `AppRadius` / `AppSpacing` / `AppSize`。
变更清单：`docs/version-diff-2.11.49-vs-2.12.18.md`。

## 目录

| 路径 | 说明 |
| --- | --- |
| `files/` | 需要覆盖到补丁树上的差异文件（smali 2,3xx 个 + `res/values/{colors,public}.xml` + 2 个 `unknown/`） |
| `delete.txt` | 上游已删除、必须一并移除的类（185 个） |
| `tooling/mkoverlay.mjs` | 差异产物生成器（描述符级比对，见下） |
| `tooling/README.md` | 判定链与「为什么不逐个 patch」的说明 |

## 应用方式

```bash
node tools/patch-round45.mjs build/dec      # 已接入 tools/local-build.sh 与 CI（2.12.18 / 213）
```

## 关键机制

这一次跨度大（28 个 versionCode、13 个新功能族），所以没有沿用「每个文件写一个 patch 脚本」，
而是做**描述符级方法三方合并**：

1. `base` = 官方 2.11.49、`ours` = 我方全链树（第 44 轮之后）、`theirs` = 官方 2.12.18；
2. 类按 **descriptor** 对齐 —— 2.12.18 把包重新拆到了不同 dex（gson/tink/jiguang 整体换 dex），
   按路径比对会产出约 900 个假「重命名」；
3. 方法粒度：一侧没改就取另一侧；两侧都改就做行级三方合并，**冲突保留我方行**
   （我方改动多数是一行替换：`Button`→`GlassButton`、`addView`→`nop`、常量微调）；
4. 合并结果做**结构复检**：坏标签（引用未定义 / 重复定义）、越界寄存器、non-range invoke 超过 v15
   → 该**整方法回退我方**（实测 10 个方法：`MainActivity.onCreate`、`HomeFragment.onCreateView`、
   `ProjectsFragment.activityCard`、`ProtocolGaPanel.renderShell`、两个充值页 `ensurePayDialog` 等）；
5. 我方 `smali_classes14` 里的「同名 drop-in 类」（`ui/common/LiquidGlassNavBar`）与全部 shim 类
   **整文件胜出**，上游同名类的内部类一并丢弃（否则会出现两个同名类分别落在 classes11 / classes14）；
6. 上游删除的类整块删除，但按**引用闭包**把我方保留方法仍在用的内部类补回来（实测补 63 个）。

## 落地时的人工定夺（`patch-round45.mjs` 之外）

| 事项 | 处理 |
| --- | --- |
| `HomeFragment.renderHome` | 上游加了 `animateStagger` 参数并重写方法体；保留新签名、方法体换回我方的 `HomeFirstCut` 委派 |
| `UiKitKt` 的 material `TabLayout` 重载 | 上游新增的 `applyCompactTabs(TabLayout)` 与 r8 lambda 删除，全 App 只留玻璃实现（verify #13d） |
| JPush | 上游把 `ensureInitialized(Context)` 改成返回 `Z`；按新签名短路成 `return false`（verify #23） |
| `ProtocolBindActivity` | 上游下线该页，清单同步移除条目 |
| 资源 | `colors.xml` 按**名字**合并（上游 6 个 `slot_proto_*` + 我方调色板 + `goudong_bg_scrim`），`public.xml` / `R$color` 整份取上游（id 已整体后移） |

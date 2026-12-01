#!/usr/bin/env node
// 第 45 轮：跟进上游狗东 2.11.49 → 2.12.18（第四次上游跟进；补丁链尾权威）。
//
// Usage: node tools/patch-round45.mjs <decoded-dir> [overlay-dir]
//
// 上游 2.12.18 的主题（详见 tools/upstream-2.12.18/README.md 与
// docs/version-diff-2.11.49-vs-2.12.18.md）：
//   1) 高德抢兑（GaodeRushFragment / GaodeTimeHelper / 果园商城）+ 农行·农商抢兑（Ncm*）。
//   2) 登录位与频道位（LoginSlot / ChannelSlot / JdSlot + 扫码登录 + 续期风控）。
//   3) 协议中心重构（ProtocolSlotPanel / ChannelSlotScan / 微信协议扫码）。
//   4) 设计系统换了宿主：AppTheme / AppTypography / AppRadius / AppSpacing / AppSize。
//   5) 通知弹窗（NotificationPopupDialog + HTML 引擎）、SecurePrefs + Tink 加密。
//
// 移植方式：以我方全链树（round 44 之后）为 ours、官方 2.11.49 为 base、官方 2.12.18 为
// theirs 做**描述符级方法三方合并**（判定链 tools/upstream-2.12.18/tooling/threeway.py）：
//   * 我方 classes14 里的「同名 drop-in 类」（如 ui/common/LiquidGlassNavBar）永远整文件胜出；
//   * 方法冲突默认保留我方行（我方多为一行替换），合并出坏标签/越界寄存器时整方法回退我方
//     （repair_methods.py 复检）；
//   * 上游新增方法/类整块接收，上游删除的类整块删除，再按引用闭包把「我方方法仍在用」的
//     内部类补回来。
// 产物落在 tools/upstream-2.12.18/files/**（差异文件）+ delete.txt（删除清单）。
//
// 本脚本只做「落地 + 确定性编辑」：复制差异文件、删死类、改清单（allowBackup / 协议绑定页
// 下线 / JPush 版本号）、校验版本号 2.12.18 / 213、跑自检。语义合并全在 tooling 里完成。

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, rmSync, renameSync, rmdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [decDirArg, overlayArg] = process.argv.slice(2);
if (!decDirArg) {
  console.error('usage: patch-round45.mjs <decoded-dir> [overlay-dir]');
  process.exit(2);
}
const root = resolve(decDirArg);
const overlay = resolve(overlayArg || join(HERE, 'upstream-2.12.18'));
const TARGET_VERSION_NAME = '2.12.18';
const TARGET_VERSION_CODE = 213;

function fail(msg) {
  console.error(`[patch-round45] FATAL: ${msg}`);
  process.exit(1);
}
function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
function count(hay, needle) {
  let n = 0, i = hay.indexOf(needle);
  while (i !== -1) { n++; i = hay.indexOf(needle, i + needle.length); }
  return n;
}

if (!existsSync(join(root, 'apktool.yml'))) fail(`not a decoded tree: ${root}`);
const filesDir = join(overlay, 'files');
if (!existsSync(filesDir)) fail(`overlay missing: ${filesDir}`);

// ---- 1) 差异文件落地 -------------------------------------------------------
const files = walk(filesDir);
let copied = 0;
for (const p of files) {
  const rel = p.slice(filesDir.length + 1);
  const dest = join(root, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, readFileSync(p));
  copied++;
}

// ---- 2) 上游删除的类 -------------------------------------------------------
const delFile = join(overlay, 'delete.txt');
let removed = 0;
if (existsSync(delFile)) {
  for (const rel of readFileSync(delFile, 'utf8').split('\n')) {
    const r = rel.trim();
    if (!r) continue;
    const p = join(root, r);
    if (existsSync(p)) { rmSync(p); removed++; }
  }
}

// ---- 2b) dex 再分配 -------------------------------------------------------
// 2.12.18 把 Tink（com/google/crypto，871 个类 / 9.3k 方法）塞进 dex1。我方 dex1 本来就
// 比官方满，原样叠加会把 const-string/方法索引顶过 65,535（apktool 报
// "Unsigned short value out of range: 74027"）。把它整体挪进新的 smali_classes15：
// 类可以放在任意 dex 里，重建后索引重新分配。
{
  const src = join(root, 'smali/com/google/crypto');
  const dst = join(root, 'smali_classes15/com/google/crypto');
  let moved = 0;
  if (existsSync(src)) {
    for (const p of walk(src)) {
      const rel = p.slice(src.length + 1);
      const to = join(dst, rel);
      mkdirSync(dirname(to), { recursive: true });
      renameSync(p, to);
      moved++;
    }
    // 清理空目录（自底向上）
    const prune = (dir) => {
      for (const n of readdirSync(dir)) {
        const p2 = join(dir, n);
        if (statSync(p2).isDirectory()) prune(p2);
      }
      if (!readdirSync(dir).length) rmdirSync(dir);
    };
    prune(src);
  }
  if (moved) console.log(`[patch-round45] moved ${moved} Tink classes to smali_classes15`);
}

// ---- 3) 清单：上游改了的三处 ----------------------------------------------
const manifestPath = join(root, 'AndroidManifest.xml');
let mf = readFileSync(manifestPath, 'utf8');
const before = mf;
mf = mf.replace(/android:allowBackup="true"/g, 'android:allowBackup="false"');
// 上游 2.12.18 下线了「协议绑定」页（改为协议位面板），清单里同步移除
mf = mf.replace(/\s*<activity[^>]*com\.goudong\.[a-z]*\.ui\.projects\.ProtocolBindActivity"[^>]*\/>/g, '');
mf = mf.replace(/android:value="r5570"/g, 'android:value="r506000"');
mf = mf.replace(/android:value="1:557:6b31dd84:325:r:"/g, 'android:value="1:50600:ebf15037:330:r:"');
if (mf !== before) writeFileSync(manifestPath, mf);

// ---- 4) 版本号（patch-brand 已按 2.12.18 写入，这里只做权威校验+兜底）------
const ymlPath = join(root, 'apktool.yml');
let yml = readFileSync(ymlPath, 'utf8');
yml = yml.replace(/^(\s*versionCode:).*$/m, `$1 ${TARGET_VERSION_CODE}`);
yml = yml.replace(/^(\s*versionName:).*$/m, `$1 ${TARGET_VERSION_NAME}`);
writeFileSync(ymlPath, yml);

// ---- 5) 自检 ---------------------------------------------------------------
const problems = [];
const appSmali = [];
for (const dex of readdirSync(root)) {
  if (!/^smali(_classes\d+)?$/.test(dex)) continue;
  const dir = join(root, dex, 'com/goudong');
  if (existsSync(dir)) appSmali.push(...walk(dir));
}
function anyFile(needle) {
  return appSmali.some((p) => readFileSync(p, 'utf8').includes(needle));
}
if (!anyFile('Lcom/example/liquidglass/HomeFirstCut;')) problems.push('HomeFirstCut hook lost');
if (!anyFile('Lcom/example/liquidglass/RushEntryPicker;')) problems.push('RushEntryPicker hook lost');
if (!anyFile('Lcom/example/liquidglass/RushDockInset;')) problems.push('RushDockInset hook lost');
if (!anyFile('Lcom/example/liquidglass/DailyAutoCheckin;')) problems.push('DailyAutoCheckin hook lost');
if (anyFile('Lcom/google/android/material/tabs/TabLayout;->')) problems.push('material TabLayout call site survived');
// 2.12.18 的新功能必须真的在包里（抽样）
for (const cls of ['GaodeRushFragment', 'NcmRushFragment', 'ProtocolSlotPanel', 'ChannelSlotScan', 'NotificationPopupDialog']) {
  if (!appSmali.some((p) => p.endsWith(`/${cls}.smali`))) problems.push(`upstream 2.12.18 class missing: ${cls}`);
}
if (problems.length) fail(problems.join('; '));

console.log(`[patch-round45] overlay files=${copied} copied, ${removed} deleted, manifest rewired, version ${TARGET_VERSION_NAME} (${TARGET_VERSION_CODE})`);

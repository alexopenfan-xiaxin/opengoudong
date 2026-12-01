#!/usr/bin/env node
// 第 46 轮：界面按 Fathom Veil 重构（暮色深海蓝地面 + 半透明静卡 + 唯一白胶囊）。
//
// Usage: node tools/patch-fathom.mjs <decoded-dir>
//
// 参考规范（stringers.io/styles · fathom-veil）落到 Android 上的对应关系：
//   地面     res/drawable/gd_fathom_ground.xml = 竖向三段 #175E91→#1B5290→#234685
//            + 左上 #3C8FC4 42% bloom + 右下 #1C3379 55% undertow
//   静卡     FathomVeil.veil()：白 10% 填充 + 1dp 渐变描边（顶 30% → 底 7%），圆角 26
//   胶囊     主按钮 = 全屏唯一实心白胶囊（深海军蓝字 #12305F）
//   文字     白 100 / 76 / 62 / 58%，只有 Regular(400) 与 Medium(500)
//   底栏     #20427F 94%（dock 的玻璃染色，库材质不变）
//   图片     代码绘制的海景小景（FathomVeil.SeascapeDrawable）
// 玻璃材质一律沿用库（用户要求），只调参数。

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const decDir = process.argv[2];
if (!decDir) {
  console.error('usage: patch-fathom.mjs <decoded-dir>');
  process.exit(2);
}
const root = resolve(decDir);
if (!existsSync(join(root, 'apktool.yml'))) {
  console.error(`[patch-fathom] not a decoded tree: ${root}`);
  process.exit(2);
}
function fail(m) { console.error(`[patch-fathom] FATAL: ${m}`); process.exit(1); }
function count(h, n) { let c = 0, i = h.indexOf(n); while (i !== -1) { c++; i = h.indexOf(n, i + n.length); } return c; }
function edit(file, pairs) {
  if (!existsSync(file)) fail(`missing ${file}`);
  let t = readFileSync(file, 'utf8');
  for (const [needle, repl, expect = 1] of pairs) {
    const n = count(t, needle);
    if (n === 0 && t.includes(repl)) continue; // already applied (idempotent re-run)
    if (n !== expect) fail(`${file.replace(root + '/', '')}: anchor "${needle.slice(0, 60)}" matched ${n}, expected ${expect}`);
    t = t.split(needle).join(repl);
  }
  writeFileSync(file, t);
}

// ---- 1) 地面 ---------------------------------------------------------------
const GROUND = `<?xml version="1.0" encoding="utf-8"?>
<!-- Fathom Veil ground: one body of water, edge to edge (round 46) -->
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="rectangle">
            <gradient
                android:angle="270"
                android:centerColor="#ff1B5290"
                android:endColor="#ff234685"
                android:startColor="#ff175E91"
                android:type="linear" />
        </shape>
    </item>
    <item>
        <shape android:shape="rectangle">
            <gradient
                android:centerX="0.12"
                android:centerY="0.0"
                android:endColor="#003C8FC4"
                android:gradientRadius="430dp"
                android:startColor="#6B3C8FC4"
                android:type="radial" />
        </shape>
    </item>
    <item>
        <shape android:shape="rectangle">
            <gradient
                android:centerX="0.92"
                android:centerY="1.04"
                android:endColor="#001C3379"
                android:gradientRadius="470dp"
                android:startColor="#8C1C3379"
                android:type="radial" />
        </shape>
    </item>
</layer-list>
`;
writeFileSync(join(root, 'res/drawable/gd_fathom_ground.xml'), GROUND);

// ---- 2) 主题：窗口背景换地面、状态栏白字 -----------------------------------
for (const rel of ['res/values/styles.xml', 'res/values-night/styles.xml']) {
  edit(join(root, rel), [
    ['<item name="android:windowBackground">@drawable/goudong_bg_window</item>',
     '<item name="android:windowBackground">@drawable/gd_fathom_ground</item>'],
  ]);
  // 深色/浅色两套外观都钉成「白字压在深蓝上」：只在还是 true 时改写
  const p2 = join(root, rel);
  let t2 = readFileSync(p2, 'utf8');
  t2 = t2.split('<item name="android:windowLightStatusBar">true</item>')
         .join('<item name="android:windowLightStatusBar">false</item>');
  t2 = t2.split('<item name="android:windowLightNavigationBar">true</item>')
         .join('<item name="android:windowLightNavigationBar">false</item>');
  t2 = t2.split('<item name="android:navigationBarColor">@color/surface_soft</item>')
         .join('<item name="android:navigationBarColor">@android:color/transparent</item>');
  if (t2 !== readFileSync(p2, 'utf8')) writeFileSync(p2, t2);
}

// ---- 3) 调色板（按名字改，不碰 id） ----------------------------------------
const WHITE = '#FFFFFFFF';
const W76 = '#C2FFFFFF';
const W62 = '#9EFFFFFF';
const W58 = '#94FFFFFF';
const W28 = '#47FFFFFF';
const W17 = '#2BFFFFFF';
const W12 = '#1FFFFFFF';
const W10 = '#1AFFFFFF';
const ICE = '#FFD7F0FF';
const NAVY = '#FF12305F';
const CLEAR = '#00000000';

function veilColor(name, cur) {
  const n = name.toLowerCase();
  if (n === 'text_primary') return WHITE;
  if (n === 'text_secondary') return W76;
  if (n === 'text_muted') return W62;
  if (n === 'text_hint') return W58;
  if (n === 'text_on_accent') return NAVY;
  if (n === 'surface_soft' || n === 'page_background' || n === 'background') return CLEAR;
  if (n === 'surface_card' || n.endsWith('_card_bg') || n === 'card_background') return W10;
  if (n === 'surface_elevated') return W17;
  if (n === 'brand_primary') return WHITE;
  if (n === 'brand_secondary') return ICE;
  if (n === 'brand_green' || n === 'positive') return ICE;
  if (n === 'brand_red' || n === 'negative') return W76;
  if (n === 'brand_orange' || n === 'warning') return W76;
  if (n === 'border_default' || n === 'chip_outline') return W28;
  if (n === 'border_light' || n === 'hairline') return W12;
  if (n === 'chip_bg' || n === 'input_background') return W10;
  if (n === 'chip_active_text' || n === 'text_on_capsule') return WHITE;
  if (n.startsWith('tag_') && n.endsWith('_bg')) return W10;
  if (n.startsWith('tag_') && n.endsWith('_text')) return WHITE;
  if (n.startsWith('slot_proto_')) return W76;
  if (n === 'goudong_bg_scrim') return '#59FFFFFF';
  if (n === 'input_bg') return W10;
  if (n === 'input_border') return W28;
  if (n === 'nav_inactive') return W58;
  if (n === 'unread_badge_bg') return WHITE;
  if (n === 'unread_badge_text') return NAVY;
  if (n === 'tint_negative_soft' || n.startsWith('partner_')) return W76;
  if (n.endsWith('_accent')) return ICE;
  if (n.endsWith('_stroke')) return W28;
  if (n.endsWith('_bg') && !n.startsWith('m3_') && !n.startsWith('material_') && !n.startsWith('design_') && !n.startsWith('abc_')) return W10;
  if (n.endsWith('_text') && !n.startsWith('m3_') && !n.startsWith('material_') && !n.startsWith('design_') && !n.startsWith('abc_')) return WHITE;
  if (n.startsWith('sort_no_')) return n.endsWith('text') ? W62 : W12;
  if (n.endsWith('_divider') || n === 'divider') return W12;
  if (n === 'scrim' || n.endsWith('_scrim')) return '#8C0B1F4C';
  return null;
}

let recolored = 0, untouched = [];
for (const rel of ['res/values/colors.xml', 'res/values-night/colors.xml']) {
  const file = join(root, rel);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  const out = text.replace(/<color\s+name="([^"]+)"\s*>([^<]*)<\/color>/g, (m, name, val) => {
    const c = veilColor(name, val);
    if (!c) { untouched.push(name); return m; }
    recolored++;
    return `<color name="${name}">${c}</color>`;
  });
  writeFileSync(file, out);
}

// ---- 4) 工厂挂点：卡片 / 按钮 / chip / 输入框 / 文字 ------------------------
const UIKIT = ['smali_classes11/com/goudong/jd/ui/common/UiKitKt.smali'];
const TYPO = ['smali_classes11/com/goudong/jd/ui/common/AppTypographyKt.smali'];
const VEIL = 'Lcom/example/liquidglass/FathomVeil;';

function insertBeforeReturn(file, sigPrefix, call) {
  const p = join(root, file);
  if (!existsSync(p)) fail(`missing ${file}`);
  let t = readFileSync(p, 'utf8');
  const at = t.indexOf(`.method public static final ${sigPrefix}`);
  if (at === -1) fail(`${file}: method ${sigPrefix} not found`);
  const end = t.indexOf('.end method', at);
  const body = t.slice(at, end);
  if (body.includes('FathomVeil;->')) return; // already hooked (idempotent re-run)
  const rets = body.match(/^ {4}return[^\n]*$/gm) || [];
  if (rets.length !== 1) fail(`${file}: ${sigPrefix} has ${rets.length} returns (need exactly 1)`);
  const ret = rets[0];
  // 返回寄存器**因方法而异**（如 heroCard 返回 v4、outlineActionButton 返回 v5）。
  // 钩子必须传这个寄存器：写死 v0 会让其它方法传入错误类型 → ART VerifyError（整类加载失败，
  // 表现为「进 App 先看到背景，然后闪退」）。return-void 的方法（chip 样式那类以 p0 为主体）
  // 不需要返回寄存器。
  let callText = call;
  if (call.includes('{v0}')) {
    const rm = ret.match(/([vp]\d+)/);
    if (!rm) fail(`${file}: ${sigPrefix} needs a return register but has ${ret.trim()}`);
    callText = call.replace('{v0}', `{${rm[1]}}`);
  }
  const idx = at + body.indexOf(ret);
  t = t.slice(0, idx) + `    # 第 46 轮 Fathom Veil\n    ${callText}\n\n` + t.slice(idx);
  writeFileSync(p, t);
}

// 卡片 / 大卡 / 小卡 → veil 材质
for (const sig of [
  'cardView(Landroid/content/Context;)Landroid/widget/LinearLayout;',
  'heroCard(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;II)Landroid/widget/LinearLayout;',
  'compactHeroCard(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;I)Landroid/widget/LinearLayout;',
]) {
  insertBeforeReturn(UIKIT[0], sig, `invoke-static {v0}, ${VEIL}->styleVeil(Landroid/view/View;)V`);
}
// 主按钮 → 唯一白胶囊
for (const sig of [
  'primaryButton(Landroid/content/Context;Ljava/lang/String;I)Landroid/widget/Button;',
  'compactPrimaryButton(Landroid/content/Context;Ljava/lang/String;I)Landroid/widget/Button;',
  'compactPrimaryButton(Landroid/content/Context;Ljava/lang/String;Lkotlin/jvm/functions/Function0;)Landroid/widget/Button;',
]) {
  insertBeforeReturn(UIKIT[0], sig, `invoke-static {v0}, ${VEIL}->stylePrimary(Landroid/widget/TextView;)V`);
}
// 次级按钮 → 描边玻璃胶囊
insertBeforeReturn(UIKIT[0], 'outlineActionButton(Landroid/content/Context;Ljava/lang/String;Lcom/goudong/jd/ui/common/OutlineActionTone;FII)Landroid/widget/Button;',
  `invoke-static {v0}, ${VEIL}->styleSecondary(Landroid/widget/TextView;)V`);
// chip / 分段控件
for (const sig of [
  'applyFilterChipStyle(Landroid/widget/TextView;Landroid/content/Context;Z)V',
  'applySegmentTabStyle(Landroid/widget/TextView;Landroid/content/Context;Z)V',
]) {
  insertBeforeReturn(UIKIT[0], sig, `invoke-static {p0, p2}, ${VEIL}->styleChip(Landroid/widget/TextView;Z)V`);
}
insertBeforeReturn(UIKIT[0], 'filledChip(Landroid/content/Context;Ljava/lang/String;II)Landroid/widget/TextView;',
  `invoke-static {v0}, ${VEIL}->styleChipIdle(Landroid/widget/TextView;)V`);
// 输入框 / 搜索框
for (const sig of [
  'inputField(Landroid/content/Context;Ljava/lang/String;ZZ)Landroid/widget/EditText;',
  'searchField(Landroid/content/Context;Ljava/lang/String;)Landroid/widget/EditText;',
]) {
  insertBeforeReturn(UIKIT[0], sig, `invoke-static {v0}, ${VEIL}->styleInput(Landroid/view/View;)V`);
}
// 全 App 文字：字重 / 字距交给 FathomVeil
insertBeforeReturn(TYPO[0], 'applyAppTextStyle(Landroid/widget/TextView;Landroid/content/Context;Lcom/goudong/jd/ui/common/AppTextStyle;)V',
  `invoke-static {p0}, ${VEIL}->styleTextAuto(Landroid/widget/TextView;)V`);

console.log(`[patch-fathom] ground + theme + palette (${recolored} colours) + factory hooks OK`);
console.log(`[patch-fathom] palette untouched: ${[...new Set(untouched)].join(', ') || '-'}`);

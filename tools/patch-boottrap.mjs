#!/usr/bin/env node
// 启动探针注入（排查「蓝色背景后闪退」用；诊断构建专用，不进正式发版链）。
// usage: node tools/patch-boottrap.mjs <decoded-dir>

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] || '');
if (!existsSync(join(root, 'apktool.yml'))) {
  console.error('usage: patch-boottrap.mjs <decoded-dir>');
  process.exit(2);
}
function find(rel) {
  for (const dex of readdirSync(root)) {
    if (!/^smali(_classes\d+)?$/.test(dex)) continue;
    const p = join(root, dex, rel);
    if (existsSync(p)) return p;
  }
  return null;
}
const APP = 'com/goudong/jd/AndroidApp.smali';
const MAIN = 'com/goudong/jd/MainActivity.smali';
const BT = 'Lcom/example/liquidglass/BootTrap;';
const report = [];

// AndroidApp.onCreate：第一行装探针，之后每个初始化步骤打点
{
  const p = find(APP);
  if (!p) { console.error('AndroidApp.smali missing'); process.exit(1); }
  let t = readFileSync(p, 'utf8');
  const at = t.indexOf('.method public onCreate()V');
  const localsEnd = t.indexOf('\n', t.indexOf('.locals', at)) + 1;
  t = t.slice(0, localsEnd) + `\n    invoke-static {p0}, ${BT}->begin(Landroid/content/Context;)V\n` + t.slice(localsEnd);
  const marks = [
    ['invoke-super {p0}, Landroid/app/Application;->onCreate()V', 'afterSuper'],
    ['Lcom/example/liquidglass/CrashCatcher;->installEarly(Landroid/content/Context;)V', 'afterCrashCatcher'],
    ['Lcom/goudong/jd/AppServices;->init(Landroid/content/Context;)V', 'afterAppServices'],
    ['Lcom/goudong/jd/push/PushManager;->init(Landroid/content/Context;)V', 'afterPushManager'],
    ['Landroid/app/Application$ActivityLifecycleCallbacks;)V', 'afterLifecycleCallbacks'],
  ];
  for (const [anchor, stage] of marks) {
    const i = t.indexOf(anchor, at);
    if (i === -1) { report.push(`AndroidApp: anchor ${stage} not found`); continue; }
    const lineEnd = t.indexOf('\n', i) + 1;
    t = t.slice(0, lineEnd) + `    const-string v0, "${stage}"\n\n    invoke-static {v0}, ${BT}->mark(Ljava/lang/String;)V\n` + t.slice(lineEnd);
  }
  writeFileSync(p, t);
  report.push('AndroidApp.onCreate instrumented');
}

// MainActivity.onCreate：入口打点
{
  const p = find(MAIN);
  if (p) {
    let t = readFileSync(p, 'utf8');
    const at = t.indexOf('.method protected onCreate(Landroid/os/Bundle;)V');
    if (at !== -1) {
      const localsEnd = t.indexOf('\n', t.indexOf('.locals', at)) + 1;
      t = t.slice(0, localsEnd) +
        `\n    const-string v0, "main.onCreate"\n\n    invoke-static {v0}, ${BT}->mark(Ljava/lang/String;)V\n` +
        t.slice(localsEnd);
      writeFileSync(p, t);
      report.push('MainActivity.onCreate instrumented');
    }
  }
}
console.log(report.join('\n'));

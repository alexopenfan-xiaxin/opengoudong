#!/usr/bin/env python3
"""反向注入验证 #42–#45（round-44 日志体系）不是永真断言。

基线跑一次 verify.py 应 ALL PASS；随后逐条把关键实现改坏，
期望 verify 失败且失败清单包含目标断言编号；最后恢复现场。
"""
import os
import subprocess
import sys

ROOT = '/data/dsh/home/work/goudong'
DEC = os.path.join(ROOT, 'build/dec')
APK = os.path.join(ROOT, 'build/goudong-patched.apk')
SM14 = os.path.join(ROOT, 'build/dec/smali_classes14')
SRC = os.path.join(ROOT, 'build/lg-src')
BT = os.path.join(ROOT, 'build/tools/x/android-15')
SHIM = os.path.join(ROOT, 'tools/liquidglass/shim')


def run_verify():
    cmd = [sys.executable, os.path.join(ROOT, 'tools/liquidglass/verify.py'),
           '--apk', APK, '--smali14', SM14, '--smali-dec', DEC, '--src', SRC,
           '--zipalign', os.path.join(BT, 'zipalign'),
           '--apksigner', os.path.join(BT, 'apksigner'),
           '--expect-dex', '14']
    p = subprocess.run(cmd, capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


def shim(name):
    return os.path.join(SHIM, name)


MUTATIONS = [
    ('DiagLog 退化成同步 ArrayDeque（无线程安全队列）', shim('DiagLog.kt'),
     lambda t: t.replace('ArrayBlockingQueue<Rec>(QUEUE_MAX)', 'java.util.ArrayDeque<Rec>()', 1), 42),
    ('导出退回旧的固定文件名', shim('DiagExport.kt'),
     lambda t: t.replace('const val LATEST = "goudong-diag-latest.txt"',
                         'const val LATEST = "goudong-diag.txt"', 1), 43),
    ('Fragment 生命周期覆盖被摘掉', shim('DiagTrace.kt'),
     lambda t: t.replace('fm.registerFragmentLifecycleCallbacks(',
                         'fm.unusedCallbacks(', 1), 44),
    ('OkHttp 钩子方法名被改（织入点失效）',
     os.path.join(DEC, 'smali_classes8/com/goudong/jd/data/network/ApiClient$client$2.smali'),
     lambda t: t.replace('DiagNet;->install(', 'DiagNet;->installX(', 1), 45),
]


def main():
    rc, out = run_verify()
    if rc != 0:
        print('[baseline] verify failed; abort')
        print(out[-3000:])
        return 2
    print('[baseline] ALL 45 PASSED')

    failures = 0
    for label, path, mutate, expect in MUTATIONS:
        if not os.path.exists(path):
            print(f'[skip] {label}: missing {path}')
            failures += 1
            continue
        original = open(path, encoding='utf-8').read()
        mutated = mutate(original)
        if mutated == original:
            print(f'[skip] {label}: mutation did not apply')
            failures += 1
            continue
        try:
            open(path, 'w', encoding='utf-8').write(mutated)
            rc, out = run_verify()
            failed = [n for n in range(1, 46) if f'[FAIL] #{n}:' in out]
            ok = rc != 0 and expect in failed
            print(f'[{"OK" if ok else "BAD"}] {label}: rc={rc} failed={failed[:8]} expect=#{expect}')
            if not ok:
                failures += 1
        finally:
            open(path, 'w', encoding='utf-8').write(original)

    rc, out = run_verify()
    print(f'[restore] verify rc={rc}')
    if rc != 0:
        failures += 1
        print(out[-2000:])
    print(f'== reverse injection: {"OK" if failures == 0 else str(failures) + " problem(s)"} ==')
    return 0 if failures == 0 else 1


if __name__ == '__main__':
    sys.exit(main())

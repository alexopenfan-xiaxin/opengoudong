# 判定链（2.11.49 → 2.12.18）

```bash
# 1) 解码两棵官方树（apktool 必须带 -Duser.home / -Djava.io.tmpdir，见 AGENTS.md §2）
java -Duser.home=build/home -Djava.io.tmpdir=build/tmp -jar build/tools/apktool.jar d \
     build/up/goudong-2.11.49-official.apk -o build/up-2.11.49
java -Duser.home=build/home -Djava.io.tmpdir=build/tmp -jar build/tools/apktool.jar d \
     build/up/goudong-2.12.18-official.apk -o build/up-2.12.18

# 2) 我方全链树（第 44 轮 after）：直接取一次成功构建的 build/dec
cp -a build/dec build/ref-our45

# 3) 描述符级三方合并 -> build/m45（产出报告 build/up212/merge-report.txt）
#    我方 classes14 整文件胜出；冲突保留我方行；坏结构整方法回退我方
python3 tooling/threeway.py build/up-2.11.49 build/ref-our45 build/up-2.12.18 build/m45 build/up212/merge-report.txt

# 4) 结构复检 + 整方法回退（引用闭包 + 坏标签 + 寄存器越界）
python3 tooling/refaudit.py build/m45                      # 悬空引用清单（应只剩平台可选类）
python3 tooling/repair_methods.py build/m45 build/ref-our45 build/up-2.12.18 build/up-2.11.49

# 5) 合并树落地 + 后处理（HomeFirstCut 重贴 / TabLayout 收口 / UiKitKt 重载删除）
node tooling/fixup.mjs build/m45

# 6) 组合差异产物（本目录 files/ + delete.txt）
node tooling/mkoverlay.mjs build/m45 build/ref-our45 build/up-2.11.49 build/up-2.12.18 .
```

> 说明：`threeway.py` / `repair_methods.py` / `refaudit.py` 是这一轮新增的通用工具（按 descriptor 对齐，
> 不依赖目录布局），后续跟进可以原样复用；只有 `fixup.mjs` 里的三处「我方语义重贴」需要按新版本复核。

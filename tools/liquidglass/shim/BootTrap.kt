@file:Suppress("unused")

package com.example.liquidglass

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.provider.MediaStore
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 启动探针（第 46 轮 hotfix 排查用）：在 Application.onCreate 第一行之前装好，
 * 之后每一步写一行 stage 标记；未捕获异常直接把栈写进同一个文件。
 *
 * 落盘位置（三条都试，任一成功即可取证）：
 *   1. /sdcard/Android/data/com.goudong.open/files/boot.log   （外部私有目录，文件管理器可直接看）
 *   2. /data/data/com.goudong.open/files/boot.log             （内部私有目录）
 *   3. /sdcard/Download/goudong-diag/boot.log                 （旧式公共路径，能否写取决于系统）
 */
object BootTrap {

    private val ts = SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US)

    private fun targets(ctx: Context): List<File> {
        val out = ArrayList<File>(3)
        runCatching {
            ctx.getExternalFilesDir(null)?.let { out.add(File(it, "boot.log")) }
        }
        runCatching { out.add(File(ctx.filesDir, "boot.log")) }
        runCatching {
            val legacy = File("/sdcard/Download/goudong-diag")
            if (legacy.isDirectory || legacy.mkdirs()) out.add(File(legacy, "boot.log"))
        }
        return out
    }

    private fun write(ctx: Context, text: String) {
        val line = "${ts.format(Date())} $text\n"
        for (f in targets(ctx)) {
            runCatching { f.appendText(line) }
        }
        // 公共 Download 走 MediaStore（该机型上旧版导出成功过，说明这条路可写）
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            runCatching {
                val resolver = ctx.contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, "goudong-boot.log")
                    put(MediaStore.MediaColumns.MIME_TYPE, "text/plain")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/goudong-diag")
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    runCatching {
                        resolver.openOutputStream(uri, "wa")?.use { it.write(line.toByteArray()) }
                    }
                }
            }
        }
    }

    @JvmStatic
    fun begin(ctx: Context) {
        app = ctx.applicationContext ?: ctx
        write(ctx, "stage=begin pkg=${ctx.packageName}")
        runCatching {
            val prev = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { t, e ->
                val sw = StringWriter()
                PrintWriter(sw).use { e.printStackTrace(it) }
                var cur: Throwable? = e
                var depth = 0
                val sb = StringBuilder()
                while (cur != null && depth < 5) {
                    sb.append("caused: ").append(cur.javaClass.name).append(": ").append(cur.message).append('\n')
                    cur = cur.cause
                    depth++
                }
                write(ctx, "CRASH thread=${t.name}\n$sb$sw")
                runCatching { prev?.uncaughtException(t, e) }
            }
        }
    }

    @JvmStatic
    fun mark(ctx: Context, stage: String) {
        write(ctx, "stage=$stage")
    }

    private var app: Context? = null

    /** 单参版本：注入点只有 v0 可用（工厂/Activity 方法 .locals 常 > 15，p0 落在 v16+）。 */
    @JvmStatic
    fun mark(stage: String) {
        app?.let { write(it, "stage=$stage") }
    }
}

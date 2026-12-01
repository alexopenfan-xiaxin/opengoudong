@file:Suppress("unused", "MemberVisibilityCanBePrivate")

package com.example.liquidglass

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.View
import android.widget.TextView

/**
 * Fathom Veil —— 第 46 轮的界面语言（暮色深海蓝地面上浮着半透明静卡）。
 *
 * 设计令牌逐字取自参考规范：
 *   ground     竖向三段 `#175E91 → #1B5290 → #234685`，左上 `#3C8FC4` 42% bloom，
 *              右下 `#1C3379` 55% undertow（由 res/drawable/gd_ground.xml 承担）
 *   veil       白色 10% 填充 + 1dp 渐变描边（顶部白 30% → 底部白 7%），圆角 22–26
 *   current    当前项白 17%
 *   capsule    全屏唯一的实心白胶囊（文字 `#12305F`）
 *   text       白 100 / 76 / 62 / 58%，只有 Regular(400) 与 Medium(500)
 *   tab bar    `#20427F` 94% + 顶部 1dp 白 12% 细线
 *   picture    代码绘制的海景小景（dusk / dawn / moonlit / mist），圆角 18/28
 *
 * 玻璃材质按用户要求继续走库（[LiquidGlassView]）——本类只负责「色彩 / 描边 / 字体 /
 * 胶囊 / 地面」这些非玻璃材质，以及给玻璃部件提供 tint 与圆角参数。
 */
object FathomVeil {

    // ---------------- tokens ----------------
    val GROUND_TOP = 0xFF175E91.toInt()
    val GROUND_MID = 0xFF1B5290.toInt()
    val GROUND_FOOT = 0xFF234685.toInt()
    val BLOOM = 0xFF3C8FC4.toInt()
    val UNDERTOW = 0xFF1C3379.toInt()
    val TAB_BAR = 0xFF20427F.toInt()

    const val VEIL_ALPHA = 0.10f
    const val CURRENT_ALPHA = 0.17f
    const val KEYLINE_TOP = 0x4DFFFFFF  // white 30%
    const val KEYLINE_FOOT = 0x12FFFFFF // white 7%
    const val CHIP_OUTLINE = 0x47FFFFFF // white 28%
    const val HAIRLINE = 0x1FFFFFFF     // white 12%
    val TEXT_SECONDARY = 0xC2FFFFFF.toInt()
    val TEXT_LABEL = 0x9EFFFFFF.toInt()
    val TEXT_IDLE = 0x94FFFFFF.toInt()
    val CAPSULE = 0xFFFFFFFF.toInt()
    val ON_CAPSULE = 0xFF12305F.toInt()
    val ICE = 0xFFD7F0FF.toInt()

    const val RADIUS_ROW = 26f
    const val RADIUS_TILE = 22f
    const val RADIUS_PICTURE = 28f
    const val RADIUS_THUMB = 18f

    private var mediumTypeface: Typeface? = null
    private var regularTypeface: Typeface? = null

    // ---------------- units ----------------
    @JvmStatic
    fun dp(ctx: Context, v: Float): Float = v * ctx.resources.displayMetrics.density

    @JvmStatic
    fun dpI(ctx: Context, v: Float): Int = Math.round(dp(ctx, v))

    /** 圆角几何字体：SF Rounded 在 Android 上的最近似家族（中文回落到系统无衬线）。 */
    @JvmStatic
    fun typeface(medium: Boolean): Typeface {
        if (medium) {
            mediumTypeface?.let { return it }
            val t = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            mediumTypeface = t
            return t
        }
        regularTypeface?.let { return it }
        val t = Typeface.create("sans-serif", Typeface.NORMAL)
        regularTypeface = t
        return t
    }

    // ---------------- materials ----------------
    /**
     * 一层静止的「海玻璃」：白色 10% 填充 + 1dp 渐变描边（顶白 30% → 底白 7%）。
     * 没有阴影、没有模糊 —— 深度只靠描边顶部那一下反光。
     */
    @JvmStatic
    @JvmOverloads
    fun veil(ctx: Context, radiusDp: Float, fillAlpha: Float = VEIL_ALPHA): Drawable {
        val r = dp(ctx, radiusDp)
        val keyline = GradientDrawable()
        keyline.shape = GradientDrawable.RECTANGLE
        keyline.cornerRadius = r
        keyline.setStroke(1, 0xFFFFFFFF.toInt())
        keyline.gradientType = GradientDrawable.LINEAR_GRADIENT
        keyline.orientation = GradientDrawable.Orientation.TOP_BOTTOM
        keyline.colors = intArrayOf(KEYLINE_TOP, KEYLINE_FOOT)

        val fill = GradientDrawable()
        fill.shape = GradientDrawable.RECTANGLE
        fill.cornerRadius = r
        fill.setColor(withAlpha(0xFFFFFFFF.toInt(), fillAlpha))

        val layer = LayerDrawable(arrayOf<Drawable>(keyline, fill))
        layer.setLayerInset(1, 1, 1, 1, 1)
        return layer
    }

    /** 实心白胶囊（每屏只有一枚）：白底 + 深海军蓝字。 */
    @JvmStatic
    fun capsule(ctx: Context, heightDp: Float = 56f): Drawable {
        val d = GradientDrawable()
        d.shape = GradientDrawable.RECTANGLE
        d.cornerRadius = dp(ctx, heightDp / 2f)
        d.setColor(CAPSULE)
        return d
    }

    /** 描边玻璃胶囊（次级动作 / 未选中 chip）：白 10% + 白 28% 描边。 */
    @JvmStatic
    fun outlineCapsule(ctx: Context, radiusDp: Float = 18f): Drawable {
        val d = GradientDrawable()
        d.shape = GradientDrawable.RECTANGLE
        d.cornerRadius = dp(ctx, radiusDp)
        d.setColor(withAlpha(0xFFFFFFFF.toInt(), VEIL_ALPHA))
        d.setStroke(1, CHIP_OUTLINE)
        return d
    }

    /** 顶栏 / 底栏那层「水面」：`#20427F` 94% + 顶部 1dp 白 12% 细线。 */
    @JvmStatic
    fun bar(ctx: Context, topRadiusDp: Float = 0f): Drawable {
        val fill = GradientDrawable()
        fill.shape = GradientDrawable.RECTANGLE
        fill.cornerRadii = floatArrayOf(
            dp(ctx, topRadiusDp), dp(ctx, topRadiusDp), dp(ctx, topRadiusDp), dp(ctx, topRadiusDp), 0f, 0f, 0f, 0f
        )
        fill.setColor(withAlpha(TAB_BAR, 0.94f))
        val hair = GradientDrawable()
        hair.shape = GradientDrawable.RECTANGLE
        hair.setColor(HAIRLINE)
        val layer = LayerDrawable(arrayOf<Drawable>(fill, hair))
        layer.setLayerInset(1, 0, 0, 0, 0)
        layer.setLayerHeight(1, Math.max(1, dpI(ctx, 1f)))
        layer.setLayerGravity(1, android.view.Gravity.TOP)
        return layer
    }

    @JvmStatic
    fun withAlpha(color: Int, alpha: Float): Int {
        val a = Math.max(0, Math.min(255, (alpha * 255f).toInt()))
        return (a shl 24) or (color and 0x00FFFFFF)
    }

    // ---------------- view hooks (called from patched smali) ----------------

    /** 卡片 / 行 / 分组：换成 veil 材质并保持既有内边距。 */
    @JvmStatic
    @JvmOverloads
    fun styleVeil(view: View, ctx: Context, radiusDp: Float = RADIUS_ROW, fillAlpha: Float = VEIL_ALPHA) {
        view.background = veil(ctx, radiusDp, fillAlpha)
        view.clipToOutline = false
    }

    /** 当前项 / 正在发生的那一行：白 17%。 */
    @JvmStatic
    fun styleCurrent(view: View, ctx: Context) {
        styleVeil(view, ctx, RADIUS_ROW, CURRENT_ALPHA)
    }

    /** 主按钮：全屏唯一的实心白胶囊。 */
    @JvmStatic
    fun stylePrimary(view: TextView, ctx: Context) {
        view.background = capsule(ctx)
        view.setTextColor(ON_CAPSULE)
        view.typeface = typeface(true)
        view.includeFontPadding = false
    }

    /** 次级按钮：描边玻璃胶囊，白 16sp Medium。 */
    @JvmStatic
    fun styleSecondary(view: TextView, ctx: Context) {
        view.background = outlineCapsule(ctx, 18f)
        view.setTextColor(Color.WHITE)
        view.typeface = typeface(true)
    }

    /** chip：未选中白 10% + 28% 描边；选中换成白色胶囊（深蓝字）。 */
    @JvmStatic
    fun styleChip(view: TextView, ctx: Context, selected: Boolean) {
        if (selected) {
            view.background = capsule(ctx, 36f)
            view.setTextColor(ON_CAPSULE)
        } else {
            view.background = outlineCapsule(ctx, 18f)
            view.setTextColor(0xE6FFFFFF.toInt())
        }
        view.typeface = typeface(true)
    }

    /**
     * 文字：只调字族 / 字重 / 字距，颜色与字号继续由 AppTypography 的资源决定
     * （避免和主题色打架）。role: 0 = 标题, 1 = 正文, 2 = 说明, 3 = kicker。
     */
    @JvmStatic
    fun styleText(view: TextView, ctx: Context, role: Int) {
        when (role) {
            0 -> {
                view.typeface = typeface(true)
                view.includeFontPadding = false
            }
            1 -> view.typeface = typeface(false)
            2 -> view.typeface = typeface(false)
            else -> {
                view.typeface = typeface(true)
                view.letterSpacing = 0.05f
            }
        }
    }

    /** 未选中的 chip（工厂调用点没有布尔值时就近用这个重载）。 */
    @JvmStatic
    fun styleChipIdle(view: TextView, ctx: Context) = styleChip(view, ctx, false)

    /** 输入框 / 搜索框：r22 的 veil（比卡片小一档）。 */
    @JvmStatic
    fun styleInput(view: View, ctx: Context) {
        view.background = veil(ctx, RADIUS_TILE, 0.10f)
    }

    /**
     * 文字自动档：按当前字号挑字重（≥17sp 用 Medium，其余 Regular），12sp 以下的
     * kicker 补上 +0.05 的字距。颜色与字号继续归 AppTypography / 主题所有。
     */
    @JvmStatic
    fun styleTextAuto(view: TextView, ctx: Context) {
        val sp = try {
            view.textSize / ctx.resources.displayMetrics.scaledDensity
        } catch (t: Throwable) {
            15f
        }
        view.typeface = typeface(sp >= 17f)
        view.includeFontPadding = false
        if (sp <= 12.5f) view.letterSpacing = 0.05f
    }

    // ---- 只吃 View 的重载：工厂挂点里 p0 常落在 v16+（`.locals > 15`），
    //      smali 的 non-range invoke 只能寻址 v0..v15，所以签名里不出现 Context，
    //      由 view.context 自己取。 ----
    @JvmStatic
    fun styleVeil(view: View) = styleVeil(view, view.context)

    @JvmStatic
    fun stylePrimary(view: TextView) = stylePrimary(view, view.context)

    @JvmStatic
    fun styleSecondary(view: TextView) = styleSecondary(view, view.context)

    @JvmStatic
    fun styleInput(view: View) = styleInput(view, view.context)

    @JvmStatic
    fun styleChipIdle(view: TextView) = styleChip(view, view.context, false)

    @JvmStatic
    fun styleChip(view: TextView, selected: Boolean) = styleChip(view, view.context, selected)

    @JvmStatic
    fun styleTextAuto(view: TextView) = styleTextAuto(view, view.context)

    /** 底部 dock：库玻璃照旧，只把「水面色」压到规格（`#20427F` 94%）。 */
    @JvmStatic
    fun tintDock(view: View) {
        if (view is LiquidGlassView) {
            runCatching { view.setGlassTint(TAB_BAR, 0.94f) }
        }
    }

    // ---------------- pictures (drawn in code, never a photo) ----------------

    const val MOOD_DUSK = 0
    const val MOOD_DAWN = 1
    const val MOOD_MOONLIT = 2
    const val MOOD_MIST = 3

    @JvmStatic
    @JvmOverloads
    fun seascape(ctx: Context, mood: Int, radiusDp: Float = RADIUS_PICTURE): Drawable =
        SeascapeDrawable(mood, dp(ctx, radiusDp))

    /** 海景小景：地平线 60%，天上日/月 + 光晕，两片岬角，五道水带 + 倒影。 */
    class SeascapeDrawable(private val mood: Int, private val radiusPx: Float) : Drawable() {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val rect = RectF()
        private val clip = Path()

        private val sky = when (mood) {
            MOOD_DAWN -> intArrayOf(0xFF4A78B9.toInt(), 0xFFE8A7AC.toInt(), 0xFFFBDABF.toInt())
            MOOD_MOONLIT -> intArrayOf(0xFF0A1A44.toInt(), 0xFF173A79.toInt(), 0xFF2D5EA3.toInt())
            MOOD_MIST -> intArrayOf(0xFF2C7DA5.toInt(), 0xFF7ABFD6.toInt(), 0xFFD6EFF1.toInt())
            else -> intArrayOf(0xFF15306F.toInt(), 0xFF3F66AE.toInt(), 0xFFF0B49C.toInt())
        }
        private val disc = when (mood) {
            MOOD_DAWN -> 0xFFFFEBC9.toInt()
            MOOD_MOONLIT -> 0xFFF3F7FF.toInt()
            MOOD_MIST -> 0xFFFFFFFF.toInt()
            else -> 0xFFFFF2D8.toInt()
        }
        private val headland = when (mood) {
            MOOD_DAWN -> 0xFF3B548F.toInt()
            MOOD_MOONLIT -> 0xFF091537.toInt()
            MOOD_MIST -> 0xFF2A6B8E.toInt()
            else -> 0xFF13265A.toInt()
        }
        private val bands = when (mood) {
            MOOD_DAWN -> intArrayOf(0xFFB9A3C0.toInt(), 0xFF6E8EC6.toInt(), 0xFF5878B5.toInt(), 0xFF4564A3.toInt(), 0xFF375391.toInt())
            MOOD_MOONLIT -> intArrayOf(0xFF2A5697.toInt(), 0xFF173B7D.toInt(), 0xFF12306D.toInt(), 0xFF0E275D.toInt(), 0xFF0B1F4D.toInt())
            MOOD_MIST -> intArrayOf(0xFFA5D6E2.toInt(), 0xFF4E9EBC.toInt(), 0xFF3B88AB.toInt(), 0xFF2C7399.toInt(), 0xFF215F87.toInt())
            else -> intArrayOf(0xFF5C73B4.toInt(), 0xFF2F539E.toInt(), 0xFF24428B.toInt(), 0xFF1B3479.toInt(), 0xFF152A67.toInt())
        }

        override fun draw(canvas: Canvas) {
            val b = bounds
            if (b.isEmpty) return
            rect.set(b)
            clip.reset()
            clip.addRoundRect(rect, radiusPx, radiusPx, Path.Direction.CW)
            canvas.save()
            canvas.clipPath(clip)

            val L = b.left.toFloat()
            val R = b.right.toFloat()
            val TOP = b.top.toFloat()
            val BOT = b.bottom.toFloat()
            val horizon = TOP + b.height() * 0.60f
            // sky
            paint.shader = LinearGradient(
                b.left.toFloat(), b.top.toFloat(), b.left.toFloat(), horizon,
                sky, floatArrayOf(0f, 0.62f, 1f), Shader.TileMode.CLAMP
            )
            canvas.drawRect(L, TOP, R, horizon, paint)
            paint.shader = null

            // stars for the night moods
            if (mood == MOOD_MOONLIT || mood == MOOD_DUSK) {
                val stars = if (mood == MOOD_MOONLIT) 34 else 18
                var seed = 20261218L + mood
                for (i in 0 until stars) {
                    seed = seed * 6364136223846793005L + 1442695040888963407L
                    val rx = ((seed ushr 16) and 0xFFFF).toFloat() / 0xFFFF
                    seed = seed * 6364136223846793005L + 1442695040888963407L
                    val ry = ((seed ushr 16) and 0xFFFF).toFloat() / 0xFFFF
                    val x = L + b.width() * (0.04f + rx * 0.92f)
                    val y = TOP + (horizon - TOP) * (0.05f + ry * 0.78f)
                    paint.color = withAlpha(0xFFFFFFFF.toInt(), 0.25f + 0.6f * ry)
                    canvas.drawCircle(x, y, Math.max(0.6f, b.width() * 0.0016f), paint)
                }
            }

            // sun / moon + glow
            val discR = when (mood) {
                MOOD_DAWN -> b.width() * 0.12f
                MOOD_MIST -> b.width() * 0.07f
                MOOD_MOONLIT -> b.width() * 0.105f
                else -> b.width() * 0.06f
            }
            val cx = L + b.width() * (if (mood == MOOD_DAWN) 0.60f else 0.68f)
            val cy = if (mood == MOOD_DAWN) horizon else TOP + b.height() * 0.25f
            paint.shader = RadialGradient(
                cx, cy, discR * 4.6f,
                intArrayOf(withAlpha(disc, 0.36f), withAlpha(disc, 0.09f), Color.TRANSPARENT),
                floatArrayOf(0f, 0.45f, 1f), Shader.TileMode.CLAMP
            )
            canvas.drawCircle(cx, cy, discR * 4.6f, paint)
            paint.shader = null
            paint.color = disc
            canvas.drawCircle(cx, cy, discR, paint)
            if (mood == MOOD_DUSK) {
                // crescent: cut an offset disc out of the lit one
                paint.color = Color.TRANSPARENT
                paint.xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.CLEAR)
                canvas.drawCircle(cx - discR * 0.55f, cy - discR * 0.25f, discR, paint)
                paint.xfermode = null
            }

            // headlands
            paint.color = withAlpha(headland, 0.9f)
            val far = Path()
            far.moveTo(R, horizon)
            far.cubicTo(
                R - b.width() * 0.22f, horizon - b.height() * 0.10f,
                R - b.width() * 0.42f, horizon - b.height() * 0.02f,
                R - b.width() * 0.55f, horizon
            )
            far.close()
            canvas.drawPath(far, paint)
            paint.color = headland
            val near = Path()
            near.moveTo(L, horizon)
            near.cubicTo(
                L + b.width() * 0.16f, horizon - b.height() * 0.16f,
                L + b.width() * 0.34f, horizon - b.height() * 0.05f,
                L + b.width() * 0.42f, horizon
            )
            near.close()
            canvas.drawPath(near, paint)

            // water bands
            val waterH = BOT - horizon
            for (i in bands.indices) {
                val top = horizon + waterH * (i / bands.size.toFloat())
                val next = horizon + waterH * ((i + 1) / bands.size.toFloat())
                paint.color = bands[i]
                val wobble = waterH * 0.012f * (i + 1)
                val p = Path()
                p.moveTo(L, top)
                p.quadTo(b.centerX().toFloat(), top - wobble, R, top)
                p.lineTo(R, next)
                p.lineTo(L, next)
                p.close()
                canvas.drawPath(p, paint)
                if (i > 0) {
                    paint.style = Paint.Style.STROKE
                    paint.strokeWidth = Math.max(1f, b.width() * 0.002f)
                    paint.color = withAlpha(0xFFFFFFFF.toInt(), 0.10f + 0.03f * i)
                    val edge = Path()
                    edge.moveTo(L, top)
                    edge.quadTo(b.centerX().toFloat(), top - wobble, R, top)
                    canvas.drawPath(edge, paint)
                    paint.style = Paint.Style.FILL
                }
            }

            // reflection ladder under the disc
            val dashes = if (b.height() > 160f) 9 else 4
            for (i in 0 until dashes) {
                val t = i / dashes.toFloat()
                val y = horizon + waterH * (0.06f + 0.82f * t)
                val w = discR * (1.5f - 0.9f * t)
                paint.color = withAlpha(disc, 0.56f - 0.40f * t)
                paint.strokeWidth = Math.max(1.2f, b.width() * 0.006f)
                paint.strokeCap = Paint.Cap.ROUND
                paint.style = Paint.Style.STROKE
                val jitter = ((i * 37) % 7 - 3) * b.width() * 0.004f
                canvas.drawLine(cx - w + jitter, y, cx + w + jitter, y, paint)
                paint.style = Paint.Style.FILL
            }
            canvas.restore()

            // frame outline
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = Math.max(1f, b.width() * 0.0035f)
            paint.color = 0x2BFFFFFF
            canvas.drawRoundRect(rect, radiusPx, radiusPx, paint)
            paint.style = Paint.Style.FILL
        }

        override fun setAlpha(alpha: Int) {
            paint.alpha = alpha
        }

        override fun setColorFilter(colorFilter: ColorFilter?) {
            paint.colorFilter = colorFilter
        }

        @Deprecated("Deprecated in Java", ReplaceWith("PixelFormat.TRANSLUCENT"))
        override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
    }
}

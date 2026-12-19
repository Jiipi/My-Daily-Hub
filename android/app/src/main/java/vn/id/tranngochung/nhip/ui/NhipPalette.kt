package vn.id.tranngochung.nhip.ui

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.widget.EditText
import android.widget.TextView

class NhipPalette(context: Context) {
    private val density = context.resources.displayMetrics.density
    val isDark: Boolean =
        (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

    val bg: Int = Color.parseColor(if (isDark) "#0E1117" else "#FAF8F4")
    val surface: Int = Color.parseColor(if (isDark) "#161B24" else "#FFFFFF")
    val surface2: Int = Color.parseColor(if (isDark) "#1F2633" else "#F1EFEA")
    val ink: Int = Color.parseColor(if (isDark) "#F3F4F6" else "#16181D")
    val inkSecondary: Int = Color.parseColor(if (isDark) "#C5CBD8" else "#3F4552")
    val inkMuted: Int = Color.parseColor(if (isDark) "#8D96A8" else "#646A78")
    val border: Int = Color.parseColor(if (isDark) "#2A3242" else "#E2DFD7")
    val accent: Int = Color.parseColor(if (isDark) "#3B82F6" else "#1D4ED8")
    val accentSoft: Int = Color.parseColor(if (isDark) "#172554" else "#DBEAFE")
    val accentSoftFg: Int = Color.parseColor(if (isDark) "#BFDBFE" else "#1E40AF")
    val accentFg: Int = Color.WHITE
    val danger: Int = Color.parseColor(if (isDark) "#F87171" else "#B91C1C")
    val dangerSoft: Int = Color.parseColor(if (isDark) "#3B1717" else "#FEE2E2")
    val success: Int = Color.parseColor(if (isDark) "#34D399" else "#047857")
    val successSoft: Int = Color.parseColor(if (isDark) "#0E2D24" else "#D1FAE5")

    fun dp(value: Int): Int = (value * density).toInt()

    fun roundedBg(
        fillColor: Int,
        radiusDp: Int = 12,
        strokeColor: Int? = null,
        strokeWidthDp: Int = 1
    ): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        setColor(fillColor)
        cornerRadius = dp(radiusDp).toFloat()
        if (strokeColor != null) {
            setStroke(dp(strokeWidthDp).coerceAtLeast(1), strokeColor)
        }
    }

    fun styledInput(context: Context, hintText: String, singleLine: Boolean = true): EditText =
        EditText(context).apply {
            hint = hintText
            setTextColor(ink)
            setHintTextColor(inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            background = roundedBg(bg, radiusDp = 10, strokeColor = border)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            isSingleLine = singleLine
            minHeight = dp(42)
        }

    fun primaryButton(context: Context, label: String): TextView = TextView(context).apply {
        text = label
        setTextColor(accentFg)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        setTypeface(typeface, Typeface.BOLD)
        gravity = Gravity.CENTER
        background = roundedBg(accent, radiusDp = 11)
        setPadding(dp(14), dp(10), dp(14), dp(10))
        minHeight = dp(42)
        isClickable = true
        isFocusable = true
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
    }

    fun outlineButton(context: Context, label: String, accentTone: Boolean = false): TextView =
        TextView(context).apply {
            text = label
            setTextColor(if (accentTone) accentSoftFg else ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBg(
                fillColor = if (accentTone) accentSoft else surface2,
                radiusDp = 11,
                strokeColor = if (accentTone) accent else border
            )
            setPadding(dp(12), dp(10), dp(12), dp(10))
            minHeight = dp(42)
            isClickable = true
            isFocusable = true
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

    fun chip(context: Context, label: String, selected: Boolean): TextView =
        TextView(context).apply {
            text = label
            setTextColor(if (selected) accentSoftFg else inkSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTypeface(typeface, if (selected) Typeface.BOLD else Typeface.NORMAL)
            gravity = Gravity.CENTER
            background = roundedBg(
                fillColor = if (selected) accentSoft else surface2,
                radiusDp = 9,
                strokeColor = if (selected) accent else border
            )
            setPadding(dp(10), dp(6), dp(10), dp(6))
            minHeight = dp(34)
            isClickable = true
            isFocusable = true
            maxLines = 1
        }
}

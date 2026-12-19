package vn.id.tranngochung.nhip.core

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

data class CachedLinkList(
    val id: String,
    val name: String,
    val linkCount: Int = 0
)

class NhipPrefs(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    var serverOrigin: String
        get() = normalizeServerUrl(prefs.getString(KEY_SERVER_ORIGIN, DEFAULT_SERVER_ORIGIN))
            ?: DEFAULT_SERVER_ORIGIN
        set(value) {
            val normalized = normalizeServerUrl(value) ?: DEFAULT_SERVER_ORIGIN
            prefs.edit().putString(KEY_SERVER_ORIGIN, normalized).apply()
        }

    var sessionToken: String?
        get() = prefs.getString(KEY_SESSION_TOKEN, null)?.takeIf { it.length >= 32 }
        set(value) {
            val clean = value?.trim()?.takeIf { it.length >= 32 }
            if (clean == null) {
                prefs.edit().remove(KEY_SESSION_TOKEN).apply()
            } else {
                prefs.edit().putString(KEY_SESSION_TOKEN, clean).apply()
            }
        }

    val hasSession: Boolean
        get() = sessionToken != null

    var autoSaveOnShare: Boolean
        get() = prefs.getBoolean(KEY_AUTO_SAVE_ON_SHARE, false)
        set(value) = prefs.edit().putBoolean(KEY_AUTO_SAVE_ON_SHARE, value).apply()

    var autoPipOnHome: Boolean
        get() = prefs.getBoolean(KEY_AUTO_PIP_ON_HOME, false)
        set(value) = prefs.edit().putBoolean(KEY_AUTO_PIP_ON_HOME, value).apply()

    var bubbleY: Int
        get() = prefs.getInt(KEY_BUBBLE_Y, 260)
        set(value) = prefs.edit().putInt(KEY_BUBBLE_Y, value).apply()

    var bubbleOnRight: Boolean
        get() = prefs.getBoolean(KEY_BUBBLE_ON_RIGHT, true)
        set(value) = prefs.edit().putBoolean(KEY_BUBBLE_ON_RIGHT, value).apply()

    fun saveCachedLists(lists: List<CachedLinkList>) {
        val arr = JSONArray()
        lists.forEach { item ->
            arr.put(
                JSONObject()
                    .put("id", item.id)
                    .put("name", item.name)
                    .put("linkCount", item.linkCount)
            )
        }
        prefs.edit().putString(KEY_CACHED_LISTS, arr.toString()).apply()
    }

    fun getCachedLists(): List<CachedLinkList> {
        val raw = prefs.getString(KEY_CACHED_LISTS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id").trim()
                    val name = obj.optString("name").trim()
                    if (id.isNotEmpty() && name.isNotEmpty()) {
                        add(CachedLinkList(id, name, obj.optInt("linkCount", 0)))
                    }
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    companion object {
        const val DEFAULT_SERVER_ORIGIN = "https://hub.tranngochung.id.vn"
        private const val PREFS_NAME = "nhip_daily_hub_prefs"
        private const val KEY_SERVER_ORIGIN = "server_origin"
        private const val KEY_SESSION_TOKEN = "session_token"
        private const val KEY_AUTO_SAVE_ON_SHARE = "auto_save_on_share"
        private const val KEY_AUTO_PIP_ON_HOME = "auto_pip_on_home"
        private const val KEY_BUBBLE_Y = "bubble_y"
        private const val KEY_BUBBLE_ON_RIGHT = "bubble_on_right"
        private const val KEY_CACHED_LISTS = "cached_saved_lists"

        fun isPrivateLanHost(host: String): Boolean {
            val lower = host.lowercase().trim()
            if (lower == "localhost" || lower == "127.0.0.1" || lower == "10.0.2.2" || lower.endsWith(".local")) {
                return true
            }
            val ipv4 = Regex("""^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$""").matchEntire(lower)
            if (ipv4 != null) {
                val a = ipv4.groupValues[1].toIntOrNull() ?: return false
                val b = ipv4.groupValues[2].toIntOrNull() ?: return false
                if (a == 10) return true
                if (a == 192 && b == 168) return true
                if (a == 172 && b in 16..31) return true
                if (a == 127) return true
            }
            return false
        }

        /** Chuẩn hoá URL máy chủ: bắt buộc HTTPS với domain công khai, cho phép HTTP với LAN/localhost */
        fun normalizeServerUrl(raw: String?): String? {
            val trimmed = raw?.trim()?.trimEnd('/') ?: return null
            if (trimmed.isEmpty()) return null
            val candidate = if (trimmed.startsWith("http://", ignoreCase = true) ||
                trimmed.startsWith("https://", ignoreCase = true)
            ) {
                trimmed
            } else {
                val hostPart = trimmed.substringBefore('/').substringBefore(':')
                val scheme = if (isPrivateLanHost(hostPart)) "http" else "https"
                "$scheme://$trimmed"
            }
            return try {
                val uri = URI(candidate)
                val host = uri.host?.lowercase() ?: return null
                val rawScheme = uri.scheme?.lowercase() ?: return null
                if (rawScheme != "http" && rawScheme != "https") return null
                val safeScheme = if (rawScheme == "http" && !isPrivateLanHost(host)) "https" else rawScheme
                val portPart = if (uri.port != -1) ":${uri.port}" else ""
                "$safeScheme://$host$portPart"
            } catch (_: Exception) {
                null
            }
        }

        /** Trích token mdh_session từ chuỗi Cookie của WebView CookieManager */
        fun extractSessionFromCookieHeader(cookieHeader: String?): String? {
            if (cookieHeader.isNullOrBlank()) return null
            return cookieHeader.split(';')
                .map { it.trim() }
                .firstOrNull { it.startsWith("mdh_session=") }
                ?.substringAfter("mdh_session=")
                ?.trim()
                ?.takeIf { it.length >= 32 }
        }
    }
}

package vn.id.tranngochung.nhip.core

import java.net.URI

enum class DetectedPlatform(
    val id: String,
    val label: String,
    val isVideoCapable: Boolean
) {
    YOUTUBE("youtube", "YouTube", true),
    TIKTOK("tiktok", "TikTok", true),
    FACEBOOK("facebook", "Facebook", true),
    INSTAGRAM("instagram", "Instagram", true),
    THREADS("threads", "Threads", true),
    X("x", "X", true),
    REDDIT("reddit", "Reddit", true),
    PINTEREST("pinterest", "Pinterest", true),
    SHOPPING("other", "Mua sắm", false),
    OTHER("other", "Trang web", false)
}

data class DetectedLinkInfo(
    val url: String,
    val platform: DetectedPlatform,
    val displayLabel: String,
    val isDownloadableVideo: Boolean,
    val shoppingStore: String? = null
)

object LinkDetector {
    private val URL_WITH_SCHEME = Regex("""https?://[^\s<>"'`]+""", RegexOption.IGNORE_CASE)
    private val BARE_URL = Regex(
        """(?:^|\s)((?:www\.|m\.|music\.|vt\.|vm\.|old\.|v\.|s\.)?(?:youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|instagram\.com|instagr\.am|threads\.net|threads\.com|x\.com|twitter\.com|t\.co|reddit\.com|redd\.it|pinterest\.com|pin\.it|shopee\.vn|shp\.ee|lazada\.vn|tiki\.vn|shop\.tiktok\.com)/[^\s<>"'`]*)""",
        RegexOption.IGNORE_CASE
    )
    private val TRAILING_PUNCT = Regex("""[),.;!?\]}>]+$""")

    fun extractFirstUrl(text: String?): String? {
        if (text.isNullOrBlank()) return null
        val matched = URL_WITH_SCHEME.find(text)?.value
            ?: BARE_URL.find(text)?.groupValues?.getOrNull(1)?.let { "https://$it" }
            ?: return null
        val cleaned = matched.replace(TRAILING_PUNCT, "")
        return try {
            val uri = URI(cleaned)
            val scheme = uri.scheme?.lowercase()
            if ((scheme == "http" || scheme == "https") && !uri.host.isNullOrBlank()) cleaned else null
        } catch (_: Exception) {
            null
        }
    }

    fun detect(rawText: String?): DetectedLinkInfo? {
        val url = extractFirstUrl(rawText) ?: return null
        val host = try {
            URI(url).host?.lowercase()?.removePrefix("www.") ?: ""
        } catch (_: Exception) {
            ""
        }
        val path = try {
            URI(url).path?.lowercase() ?: ""
        } catch (_: Exception) {
            ""
        }

        val shop = detectShoppingStore(host)
        if (shop != null) {
            return DetectedLinkInfo(
                url = url,
                platform = DetectedPlatform.SHOPPING,
                displayLabel = shop,
                isDownloadableVideo = false,
                shoppingStore = shop
            )
        }

        val platform = when {
            host == "youtu.be" || host == "youtube.com" || host.endsWith(".youtube.com") ->
                DetectedPlatform.YOUTUBE
            host == "tiktok.com" || host.endsWith(".tiktok.com") ->
                DetectedPlatform.TIKTOK
            host == "fb.watch" || host == "fb.com" || host == "facebook.com" || host.endsWith(".facebook.com") ->
                DetectedPlatform.FACEBOOK
            host == "instagram.com" || host == "instagr.am" || host.endsWith(".instagram.com") ->
                DetectedPlatform.INSTAGRAM
            host == "threads.net" || host == "threads.com" ->
                DetectedPlatform.THREADS
            host == "x.com" || host == "twitter.com" || host == "t.co" ||
                host.endsWith(".x.com") || host.endsWith(".twitter.com") ||
                host == "vxtwitter.com" || host == "fxtwitter.com" ->
                DetectedPlatform.X
            host == "reddit.com" || host == "redd.it" || host.endsWith(".reddit.com") ->
                DetectedPlatform.REDDIT
            host == "pin.it" || host == "pinterest.com" || host.endsWith(".pinterest.com") ->
                DetectedPlatform.PINTEREST
            else -> DetectedPlatform.OTHER
        }

        val isPlaylistOnly = platform == DetectedPlatform.YOUTUBE &&
            path.startsWith("/playlist") && !url.contains("v=")
        val canDownload = platform.isVideoCapable && !isPlaylistOnly

        return DetectedLinkInfo(
            url = url,
            platform = platform,
            displayLabel = platform.label,
            isDownloadableVideo = canDownload,
            shoppingStore = null
        )
    }

    private fun detectShoppingStore(host: String): String? = when {
        host == "shopee.vn" || host.endsWith(".shopee.vn") || host == "shp.ee" -> "Shopee"
        host == "lazada.vn" || host.endsWith(".lazada.vn") -> "Lazada"
        host == "tiki.vn" || host.endsWith(".tiki.vn") -> "Tiki"
        host == "shop.tiktok.com" -> "TikTok Shop"
        else -> null
    }

    fun extractTitleHint(subject: String?, sharedText: String?, extractedUrl: String): String? {
        val parts = mutableListOf<String>()
        subject?.trim()?.takeIf { it.isNotEmpty() && !it.startsWith("http", ignoreCase = true) }?.let {
            parts.add(it)
        }
        sharedText?.replace(extractedUrl, "")
            ?.replace(Regex("""\s+"""), " ")
            ?.trim()
            ?.takeIf { it.length >= 2 }
            ?.let { residual ->
                if (parts.none { it.equals(residual, ignoreCase = true) }) {
                    parts.add(residual)
                }
            }
        val combined = parts.joinToString(" · ").trim()
        return combined.takeIf { it.isNotEmpty() }?.take(180)
    }
}

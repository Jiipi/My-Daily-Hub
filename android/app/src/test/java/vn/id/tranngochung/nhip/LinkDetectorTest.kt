package vn.id.tranngochung.nhip

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.id.tranngochung.nhip.core.DetectedPlatform
import vn.id.tranngochung.nhip.core.LinkDetector
import vn.id.tranngochung.nhip.core.NhipPrefs

class LinkDetectorTest {

    @Test
    fun extractsFirstUrlAndStripsTrailingPunctuation() {
        val url = LinkDetector.extractFirstUrl("Xem video này nhé https://vt.tiktok.com/ZSabc123/).")
        assertEquals("https://vt.tiktok.com/ZSabc123/", url)
    }

    @Test
    fun detectsSocialVideoPlatforms() {
        val ig = LinkDetector.detect("https://www.instagram.com/reel/C8xYz123AbC/?igsh=xyz")
        assertNotNull(ig)
        assertEquals(DetectedPlatform.INSTAGRAM, ig!!.platform)
        assertTrue(ig.isDownloadableVideo)

        val th = LinkDetector.detect("https://www.threads.net/@nhip/post/C9AbCdEfGh")
        assertEquals(DetectedPlatform.THREADS, th?.platform)
        assertTrue(th?.isDownloadableVideo == true)

        val x = LinkDetector.detect("https://x.com/elonmusk/status/1800000000000000001")
        assertEquals(DetectedPlatform.X, x?.platform)
        assertTrue(x?.isDownloadableVideo == true)

        val ytPlaylist = LinkDetector.detect("https://www.youtube.com/playlist?list=PL1234567890")
        assertEquals(DetectedPlatform.YOUTUBE, ytPlaylist?.platform)
        assertFalse(ytPlaylist?.isDownloadableVideo == true)
    }

    @Test
    fun detectsShoppingLinksForCoolingVault() {
        val shopee = LinkDetector.detect("Deal ngon https://shopee.vn/ban-phim-co-i.123.456")
        assertNotNull(shopee)
        assertEquals(DetectedPlatform.SHOPPING, shopee!!.platform)
        assertEquals("Shopee", shopee.shoppingStore)
        assertFalse(shopee.isDownloadableVideo)
    }

    @Test
    fun normalizesServerUrlSecurity() {
        assertEquals(
            "https://hub.tranngochung.id.vn",
            NhipPrefs.normalizeServerUrl("http://hub.tranngochung.id.vn/")
        )
        assertEquals(
            "http://192.168.1.50:3100",
            NhipPrefs.normalizeServerUrl("http://192.168.1.50:3100/")
        )
        assertEquals(
            "http://10.0.2.2:3100",
            NhipPrefs.normalizeServerUrl("10.0.2.2:3100")
        )
        assertNull(NhipPrefs.normalizeServerUrl("javascript:alert(1)"))
    }

    @Test
    fun extractsSessionTokenFromCookieHeader() {
        val token = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2"
        assertEquals(
            token,
            NhipPrefs.extractSessionFromCookieHeader("foo=bar; mdh_session=$token; theme=dark")
        )
        assertNull(NhipPrefs.extractSessionFromCookieHeader("foo=bar; mdh_session=short"))
    }
}

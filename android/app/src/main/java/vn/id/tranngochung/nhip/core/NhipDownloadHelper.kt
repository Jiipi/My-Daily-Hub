package vn.id.tranngochung.nhip.core

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment

object NhipDownloadHelper {
    fun enqueueVideoDownload(
        context: Context,
        fullUrl: String,
        fileName: String,
        title: String
    ): Boolean {
        return try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val cleanName = fileName
                .replace(Regex("""[^A-Za-z0-9._-]"""), "_")
                .ifBlank { "nhip-video-${System.currentTimeMillis()}.mp4" }
                .let { if (it.endsWith(".mp4", ignoreCase = true)) it else "$it.mp4" }

            val request = DownloadManager.Request(Uri.parse(fullUrl)).apply {
                setTitle(title.ifBlank { "Video Nhịp" }.take(80))
                setDescription("Nhịp · Đang tải video (.mp4) về Movies/Nhip")
                setMimeType("video/mp4")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_MOVIES, "Nhip/$cleanName")
                @Suppress("DEPRECATION")
                allowScanningByMediaScanner()
            }
            dm.enqueue(request)
            true
        } catch (_: Exception) {
            false
        }
    }
}

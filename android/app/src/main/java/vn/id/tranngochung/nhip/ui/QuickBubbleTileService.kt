package vn.id.tranngochung.nhip.ui

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.widget.Toast

class QuickBubbleTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        syncTile()
    }

    override fun onClick() {
        super.onClick()
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(
                this,
                "Hãy cấp quyền Hiển thị trên ứng dụng khác cho Nhịp để bật bong bóng nổi.",
                Toast.LENGTH_LONG
            ).show()
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
            return
        }

        if (FloatingBubbleService.isRunning) {
            FloatingBubbleService.stop(this)
        } else {
            FloatingBubbleService.start(this, expandImmediately = false)
        }
        syncTile()
    }

    private fun syncTile() {
        val tile = qsTile ?: return
        tile.state = if (FloatingBubbleService.isRunning) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = if (FloatingBubbleService.isRunning) "Đang bật" else "Chạm để thu nhỏ"
        }
        tile.updateTile()
    }
}

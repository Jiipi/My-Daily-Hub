package vn.id.tranngochung.nhip.ui

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import vn.id.tranngochung.nhip.core.CachedLinkList
import vn.id.tranngochung.nhip.core.DetectedLinkInfo
import vn.id.tranngochung.nhip.core.DetectedPlatform
import vn.id.tranngochung.nhip.core.LinkDetector
import vn.id.tranngochung.nhip.core.NhipApiClient
import vn.id.tranngochung.nhip.core.NhipDownloadHelper
import vn.id.tranngochung.nhip.core.NhipPrefs

/**
 * Popup Chia sẻ 1 chạm bán trong suốt: hiện trực tiếp trên TikTok/YouTube/FB/IG/Shopee
 * để lưu link, tải video .mp4 hoặc tạo việc/chờ mua mà không thoát video đang xem.
 */
class ShareQuickSaveActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_READ_CLIPBOARD = "nhip_read_clipboard"
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var prefs: NhipPrefs
    private lateinit var api: NhipApiClient
    private lateinit var ui: NhipPalette

    private val selectedListIds = linkedSetOf<String>()
    private var availableLists: List<CachedLinkList> = emptyList()
    private var detectedInfo: DetectedLinkInfo? = null
    private var sharedRawText: String = ""
    private var titleHint: String? = null
    private var busy = false

    private lateinit var statusView: TextView
    private lateinit var listChipsRow: LinearLayout
    private lateinit var urlInput: android.widget.EditText
    private lateinit var noteInput: android.widget.EditText
    private lateinit var platformBadge: TextView
    private lateinit var saveBtn: TextView
    private lateinit var downloadBtn: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = NhipPrefs(this)
        api = NhipApiClient(prefs)
        ui = NhipPalette(this)
        availableLists = prefs.getCachedLists()

        extractIncomingShare(intent)
        buildSheetUi()
        refreshListsFromServer()

        if (intent.getBooleanExtra(EXTRA_READ_CLIPBOARD, false) && sharedRawText.isBlank()) {
            window.decorView.post { readClipboardIntoInput() }
        } else if (prefs.autoSaveOnShare && prefs.hasSession && detectedInfo != null && detectedInfo?.shoppingStore == null) {
            triggerSave(downloadAfter = false, autoCloseDelayMs = 900L)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.cancel()
    }

    private fun extractIncomingShare(incoming: Intent?) {
        if (incoming == null) return
        val action = incoming.action
        val subject = incoming.getStringExtra(Intent.EXTRA_SUBJECT)
            ?: incoming.getStringExtra(Intent.EXTRA_TITLE)
        val raw = when (action) {
            Intent.ACTION_PROCESS_TEXT ->
                incoming.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString() ?: ""
            else ->
                incoming.getStringExtra(Intent.EXTRA_TEXT) ?: ""
        }
        sharedRawText = raw.trim()
        val info = LinkDetector.detect(sharedRawText)
        detectedInfo = info
        titleHint = if (info != null) {
            LinkDetector.extractTitleHint(subject, sharedRawText, info.url)
        } else {
            subject?.trim()?.takeIf { it.isNotEmpty() }
        }
    }

    private fun buildSheetUi() {
        val root = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener { if (!busy) finish() }
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = ui.roundedBg(ui.surface, radiusDp = 20, strokeColor = ui.border)
            setPadding(ui.dp(18), ui.dp(16), ui.dp(18), ui.dp(18))
            elevation = ui.dp(12).toFloat()
            isClickable = true
        }

        // Header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleStack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val heading = TextView(this).apply {
            text = "Lưu nhanh vào Nhịp"
            setTextColor(ui.ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            setTypeface(typeface, Typeface.BOLD)
        }
        platformBadge = TextView(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTextColor(ui.accentSoftFg)
            setPadding(0, ui.dp(2), 0, 0)
        }
        titleStack.addView(heading)
        titleStack.addView(platformBadge)

        val closeBtn = ui.chip(this, "Đóng", selected = false).apply {
            setOnClickListener { finish() }
        }
        header.addView(titleStack)
        header.addView(closeBtn)
        card.addView(header)

        // Status line
        statusView = TextView(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTextColor(ui.inkMuted)
            setPadding(0, ui.dp(8), 0, ui.dp(4))
            visibility = View.GONE
        }
        card.addView(statusView)

        if (!prefs.hasSession) {
            val loginWarn = TextView(this).apply {
                text = "Bạn chưa đăng nhập Nhịp trên APK. Mở ứng dụng Nhịp để đăng nhập Google hoặc mật khẩu một lần duy nhất."
                setTextColor(ui.danger)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                background = ui.roundedBg(ui.dangerSoft, radiusDp = 10)
                setPadding(ui.dp(12), ui.dp(10), ui.dp(12), ui.dp(10))
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = ui.dp(10) }
            }
            val openAppBtn = ui.primaryButton(this, "Mở Nhịp để đăng nhập").apply {
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = ui.dp(10) }
                setOnClickListener {
                    startActivity(Intent(this@ShareQuickSaveActivity, MainActivity::class.java))
                    finish()
                }
            }
            card.addView(loginWarn)
            card.addView(openAppBtn)
        }

        // URL / Text row
        val urlRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        urlInput = ui.styledInput(this, "Dán link YouTube, TikTok, FB, IG, Threads, X…").apply {
            setText(detectedInfo?.url ?: sharedRawText)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val pasteBtn = ui.outlineButton(this, "Dán").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = ui.dp(8) }
            setOnClickListener { readClipboardIntoInput() }
        }
        urlRow.addView(urlInput)
        urlRow.addView(pasteBtn)
        card.addView(urlRow)

        // Category chips
        val catLabel = TextView(this).apply {
            text = "Thể loại"
            setTextColor(ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        card.addView(catLabel)

        val chipScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(6) }
        }
        listChipsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        chipScroll.addView(listChipsRow)
        card.addView(chipScroll)
        renderListChips()

        // Note input
        noteInput = ui.styledInput(this, "Ghi chú ngắn (tuỳ chọn)…").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        card.addView(noteInput)

        // Primary actions: Save & Save+Download MP4
        val actionRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(12) }
        }
        saveBtn = ui.primaryButton(this, "Lưu ngay").apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            setOnClickListener { triggerSave(downloadAfter = false) }
        }
        downloadBtn = ui.outlineButton(this, "Lưu & Tải .mp4", accentTone = true).apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = ui.dp(8)
            }
            setOnClickListener { triggerSave(downloadAfter = true) }
        }
        actionRow.addView(saveBtn)
        actionRow.addView(downloadBtn)
        card.addView(actionRow)

        // Related quick actions row
        val relatedLabel = TextView(this).apply {
            text = "Thao tác liên quan"
            setTextColor(ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(12) }
        }
        card.addView(relatedLabel)

        val relatedScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(6) }
        }
        val relatedRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }

        fun addRelatedChip(label: String, onClick: () -> Unit) {
            val c = ui.chip(this, label, selected = false).apply {
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = ui.dp(6) }
                setOnClickListener { onClick() }
            }
            relatedRow.addView(c)
        }

        addRelatedChip("+ Thêm thành Việc") { quickAddAsTask() }
        addRelatedChip("Đưa vào Chờ mua") { openMainAt("/capture?share_url=${Uri.encode(currentUrlOrText())}") }
        addRelatedChip("Tạo Dàn ý / Hook") { openContentAnalyzer() }
        addRelatedChip("Bật Bong bóng nổi") { launchFloatingBubble() }

        relatedScroll.addView(relatedRow)
        card.addView(relatedScroll)

        updateDetectedBanner()

        val scrollContainer = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            ).apply {
                marginStart = ui.dp(10)
                marginEnd = ui.dp(10)
                bottomMargin = ui.dp(14)
            }
            addView(card)
        }
        root.addView(scrollContainer)
        setContentView(root)
    }

    private fun currentUrlOrText(): String = urlInput.text?.toString()?.trim().orEmpty()

    private fun updateDetectedBanner() {
        val info = LinkDetector.detect(currentUrlOrText())
        detectedInfo = info
        platformBadge.text = when {
            info == null -> "Dán link hoặc chữ để lưu nhanh"
            info.shoppingStore != null -> "Phát hiện link ${info.shoppingStore} · Gợi ý đưa vào Chờ mua"
            info.isDownloadableVideo -> "Nhận diện: ${info.displayLabel} · Hỗ trợ tải .mp4"
            else -> "Nhận diện: ${info.displayLabel}"
        }
        downloadBtn.visibility = if (info?.isDownloadableVideo == true) View.VISIBLE else View.GONE
    }

    private fun renderListChips() {
        listChipsRow.removeAllViews()
        if (availableLists.isEmpty()) {
            val emptyHint = TextView(this).apply {
                text = "Chưa có thể loại (lưu mặc định vào Đã lưu)"
                setTextColor(ui.inkMuted)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            }
            listChipsRow.addView(emptyHint)
            return
        }
        availableLists.forEach { list ->
            val selected = selectedListIds.contains(list.id)
            val chipView = ui.chip(this, list.name, selected = selected).apply {
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = ui.dp(6) }
                setOnClickListener {
                    if (selectedListIds.contains(list.id)) {
                        selectedListIds.remove(list.id)
                    } else {
                        selectedListIds.add(list.id)
                    }
                    renderListChips()
                }
            }
            listChipsRow.addView(chipView)
        }
    }

    private fun refreshListsFromServer() {
        if (!prefs.hasSession) return
        scope.launch {
            val res = api.getSavedLists()
            if (res.ok && res.data != null) {
                availableLists = res.data
                renderListChips()
            }
        }
    }

    private fun readClipboardIntoInput() {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
        val clip = cm.primaryClip?.getItemAt(0)?.coerceToText(this)?.toString()?.trim().orEmpty()
        if (clip.isEmpty()) {
            Toast.makeText(this, "Bộ nhớ tạm đang trống.", Toast.LENGTH_SHORT).show()
            return
        }
        val info = LinkDetector.detect(clip)
        urlInput.setText(info?.url ?: clip)
        if (info != null) {
            titleHint = LinkDetector.extractTitleHint(null, clip, info.url)
        }
        updateDetectedBanner()
    }

    private fun setStatus(msg: String, isError: Boolean = false) {
        statusView.visibility = View.VISIBLE
        statusView.text = msg
        statusView.setTextColor(if (isError) ui.danger else ui.accent)
    }

    private fun setBusy(loading: Boolean) {
        busy = loading
        saveBtn.isEnabled = !loading
        downloadBtn.isEnabled = !loading
        saveBtn.alpha = if (loading) 0.6f else 1f
        downloadBtn.alpha = if (loading) 0.6f else 1f
    }

    private fun triggerSave(downloadAfter: Boolean, autoCloseDelayMs: Long = 0L) {
        if (busy) return
        val raw = currentUrlOrText()
        val info = LinkDetector.detect(raw)
        if (info == null) {
            setStatus("Chưa thấy link hợp lệ (bắt đầu bằng https://).", isError = true)
            return
        }
        if (!prefs.hasSession) {
            setStatus("Cần đăng nhập Nhịp trước khi lưu.", isError = true)
            return
        }

        setBusy(true)
        setStatus(if (downloadAfter) "Đang lưu & chuẩn bị video .mp4…" else "Đang lưu vào Đã lưu…")

        scope.launch {
            val saved = api.saveLink(
                url = info.url,
                titleHint = titleHint,
                note = noteInput.text?.toString(),
                listIds = selectedListIds.toList()
            )
            if (!saved.ok || saved.data == null) {
                setBusy(false)
                setStatus(saved.error ?: "Chưa lưu được link.", isError = true)
                return@launch
            }

            if (!downloadAfter) {
                val toastMsg = when {
                    saved.data.duplicate -> "Bài này đã có trong Đã lưu"
                    else -> "Đã lưu: ${saved.data.title.take(48)}"
                }
                Toast.makeText(this@ShareQuickSaveActivity, toastMsg, Toast.LENGTH_SHORT).show()
                if (autoCloseDelayMs > 0) delay(autoCloseDelayMs)
                finish()
                return@launch
            }

            setStatus("Đã lưu link! Đang tách luồng video (.mp4)…")
            val prepared = api.prepareVideoDownload(
                url = saved.data.url,
                savedLinkId = saved.data.id,
                titleHint = saved.data.title
            )
            if (!prepared.ok || prepared.data == null) {
                setBusy(false)
                Toast.makeText(
                    this@ShareQuickSaveActivity,
                    "Đã lưu link nhưng chưa tải được .mp4: ${prepared.error}",
                    Toast.LENGTH_LONG
                ).show()
                setStatus("Link đã lưu. ${prepared.error ?: "Chưa tải được .mp4."}", isError = true)
                return@launch
            }

            val fullDownloadUrl = "${prefs.serverOrigin.trimEnd('/')}${prepared.data.downloadUrl}"
            val enqueued = NhipDownloadHelper.enqueueVideoDownload(
                context = this@ShareQuickSaveActivity,
                fullUrl = fullDownloadUrl,
                fileName = prepared.data.fileName,
                title = prepared.data.title
            )
            Toast.makeText(
                this@ShareQuickSaveActivity,
                if (enqueued) "Đã lưu & đang tải .mp4 vào Movies/Nhip"
                else "Đã lưu nhưng Android chặn trình tải xuống.",
                Toast.LENGTH_LONG
            ).show()
            finish()
        }
    }

    private fun quickAddAsTask() {
        if (busy) return
        val raw = currentUrlOrText()
        if (raw.isEmpty()) {
            setStatus("Chưa có nội dung để thêm việc.", isError = true)
            return
        }
        val title = titleHint ?: noteInput.text?.toString()?.trim()?.takeIf { it.isNotEmpty() } ?: "Xem lại: ${raw.take(60)}"
        setBusy(true)
        setStatus("Đang tạo công việc…")
        scope.launch {
            val res = api.createQuickTask(rawTitle = title, notes = raw)
            if (res.ok) {
                Toast.makeText(this@ShareQuickSaveActivity, "Đã thêm việc vào Hộp thư Nhịp", Toast.LENGTH_SHORT).show()
                finish()
            } else {
                setBusy(false)
                setStatus(res.error ?: "Không tạo được việc.", isError = true)
            }
        }
    }

    private fun openContentAnalyzer() {
        val info = LinkDetector.detect(currentUrlOrText())
        val path = if (info?.platform == DetectedPlatform.YOUTUBE) {
            "/content?tab=youtube&analyzeUrl=${Uri.encode(info.url)}"
        } else {
            val seed = listOfNotNull(titleHint, info?.url ?: currentUrlOrText()).joinToString(" ").take(320)
            "/content?tab=ideas&sourceText=${Uri.encode(seed)}"
        }
        openMainAt(path)
    }

    private fun openMainAt(path: String) {
        val intent = Intent(this, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_OPEN_PATH, path)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(intent)
        finish()
    }

    private fun launchFloatingBubble() {
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "Cấp quyền Hiển thị trên ứng dụng khác cho Nhịp trước nhé.", Toast.LENGTH_LONG).show()
            startActivity(
                Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
            )
            return
        }
        FloatingBubbleService.start(this, expandImmediately = true)
        finish()
    }
}

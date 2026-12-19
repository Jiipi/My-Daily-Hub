package vn.id.tranngochung.nhip.ui

import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import vn.id.tranngochung.nhip.R
import vn.id.tranngochung.nhip.core.CachedLinkList
import vn.id.tranngochung.nhip.core.DetectedPlatform
import vn.id.tranngochung.nhip.core.LinkDetector
import vn.id.tranngochung.nhip.core.MitItem
import vn.id.tranngochung.nhip.core.NhipApiClient
import vn.id.tranngochung.nhip.core.NhipDownloadHelper
import vn.id.tranngochung.nhip.core.NhipPrefs
import vn.id.tranngochung.nhip.core.VnTimeHelper
import kotlin.math.abs

/**
 * Dịch vụ Bong bóng nổi (Floating Bubble) & Bảng Thao tác nhanh 4 Tab đè lên mọi ứng dụng.
 * - Khi thu gọn: FLAG_NOT_FOCUSABLE, tự hít cạnh, tự mờ nhẹ sau 2.5s, kéo xuống đáy để đóng.
 * - Khi mở rộng: Bung thẻ Paper & Ink đè ngay trên TikTok/YouTube/Facebook/Shopee để thao tác nhanh.
 */
class FloatingBubbleService : Service() {

    companion object {
        const val ACTION_START = "vn.id.tranngochung.nhip.BUBBLE_START"
        const val ACTION_EXPAND = "vn.id.tranngochung.nhip.BUBBLE_EXPAND"
        const val ACTION_STOP = "vn.id.tranngochung.nhip.BUBBLE_STOP"
        private const val EXTRA_EXPAND = "expand_now"
        private const val CHANNEL_ID = "nhip_floating_bubble"
        private const val NOTIF_ID = 20261

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context, expandImmediately: Boolean = false) {
            val intent = Intent(context, FloatingBubbleService::class.java).apply {
                action = if (expandImmediately) ACTION_EXPAND else ACTION_START
                putExtra(EXTRA_EXPAND, expandImmediately)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, FloatingBubbleService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }
    }

    private enum class QuickTab(val label: String) {
        LINK("Video / Link"),
        TASKS("Việc & MIT"),
        COOLING("Chờ mua"),
        EVENT("Lịch")
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var windowManager: WindowManager
    private lateinit var prefs: NhipPrefs
    private lateinit var api: NhipApiClient
    private lateinit var ui: NhipPalette

    private var bubbleView: View? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var dismissTargetView: View? = null
    private var panelView: View? = null

    private var activeTab = QuickTab.LINK
    private val selectedListIds = linkedSetOf<String>()
    private var availableLists: List<CachedLinkList> = emptyList()
    private var todayMits: List<MitItem> = emptyList()
    private var taskDueToday = true
    private var coolingCategory = "tech"
    private var pendingCoolingUrl: String = ""

    private val idleFadeRunnable = Runnable {
        bubbleView?.animate()?.alpha(0.72f)?.setDuration(240)?.start()
    }

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        prefs = NhipPrefs(this)
        api = NhipApiClient(prefs)
        ui = NhipPalette(this)
        availableLists = prefs.getCachedLists()

        startAsForeground()
        attachBubble()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_EXPAND -> {
                showExpandedPanel()
            }
            else -> {
                if (intent?.getBooleanExtra(EXTRA_EXPAND, false) == true) {
                    showExpandedPanel()
                }
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        handler.removeCallbacksAndMessages(null)
        scope.cancel()
        removeViewSafe(panelView)
        removeViewSafe(dismissTargetView)
        removeViewSafe(bubbleView)
        panelView = null
        dismissTargetView = null
        bubbleView = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startAsForeground() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.bubble_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.bubble_channel_desc)
                setShowBadge(false)
            }
            nm.createNotificationChannel(ch)
        }

        val expandPi = PendingIntent.getService(
            this,
            10,
            Intent(this, FloatingBubbleService::class.java).setAction(ACTION_EXPAND),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopPi = PendingIntent.getService(
            this,
            11,
            Intent(this, FloatingBubbleService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_qs_nhip)
            .setContentTitle("Bong bóng Nhịp đang hoạt động")
            .setContentText("Chạm bong bóng để lưu video, tải .mp4 hoặc ghi việc nhanh")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(expandPi)
            .addAction(0, "Mở bảng nhanh", expandPi)
            .addAction(0, "Tắt bong bóng", stopPi)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    private fun screenMetrics(): Pair<Int, Int> {
        val dm = resources.displayMetrics
        return dm.widthPixels to dm.heightPixels
    }

    private fun attachBubble() {
        if (bubbleView != null) return
        val (screenW, screenH) = screenMetrics()
        val bubbleSize = ui.dp(50)
        val margin = ui.dp(10)
        val startX = if (prefs.bubbleOnRight) screenW - bubbleSize - margin else margin
        val startY = prefs.bubbleY.coerceIn(ui.dp(72), (screenH - bubbleSize - ui.dp(100)).coerceAtLeast(ui.dp(80)))

        val params = WindowManager.LayoutParams(
            bubbleSize,
            bubbleSize,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = startX
            y = startY
        }

        val badge = TextView(this).apply {
            text = "N"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            setTypeface(Typeface.SERIF, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = ui.roundedBg(
                fillColor = ui.accent,
                radiusDp = 25,
                strokeColor = Color.argb(110, 255, 255, 255),
                strokeWidthDp = 2
            )
            elevation = ui.dp(8).toFloat()
            contentDescription = "Bong bóng thao tác nhanh Nhịp"
        }

        var downRawX = 0f
        var downRawY = 0f
        var startParamX = 0
        var startParamY = 0
        var downTime = 0L
        var dragging = false
        val slop = ui.dp(8)

        badge.setOnTouchListener { v, event ->
            val p = bubbleParams ?: return@setOnTouchListener false
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    handler.removeCallbacks(idleFadeRunnable)
                    v.animate().alpha(1f).scaleX(1.06f).scaleY(1.06f).setDuration(100).start()
                    downRawX = event.rawX
                    downRawY = event.rawY
                    startParamX = p.x
                    startParamY = p.y
                    downTime = System.currentTimeMillis()
                    dragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - downRawX).toInt()
                    val dy = (event.rawY - downRawY).toInt()
                    if (!dragging && (abs(dx) > slop || abs(dy) > slop)) {
                        dragging = true
                        showDismissTarget()
                    }
                    if (dragging) {
                        val (w, h) = screenMetrics()
                        p.x = (startParamX + dx).coerceIn(0, (w - bubbleSize).coerceAtLeast(0))
                        p.y = (startParamY + dy).coerceIn(ui.dp(32), (h - bubbleSize).coerceAtLeast(ui.dp(32)))
                        updateViewSafe(v, p)
                    }
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.animate().scaleX(1f).scaleY(1f).setDuration(100).start()
                    hideDismissTarget()
                    val elapsed = System.currentTimeMillis() - downTime
                    if (!dragging && elapsed < 320L) {
                        showExpandedPanel()
                    } else {
                        val (w, h) = screenMetrics()
                        if (p.y > h - ui.dp(115)) {
                            Toast.makeText(this, "Đã tắt bong bóng Nhịp", Toast.LENGTH_SHORT).show()
                            stopSelf()
                        } else {
                            val snapRight = (p.x + bubbleSize / 2) >= w / 2
                            val targetX = if (snapRight) w - bubbleSize - margin else margin
                            prefs.bubbleOnRight = snapRight
                            prefs.bubbleY = p.y
                            animateHorizontalSnap(v, p, targetX)
                            scheduleIdleFade()
                        }
                    }
                    true
                }
                else -> false
            }
        }

        bubbleParams = params
        bubbleView = badge
        try {
            windowManager.addView(badge, params)
            scheduleIdleFade()
        } catch (_: Exception) {
            stopSelf()
        }
    }

    private fun animateHorizontalSnap(view: View, params: WindowManager.LayoutParams, targetX: Int) {
        ValueAnimator.ofInt(params.x, targetX).apply {
            duration = 180L
            interpolator = DecelerateInterpolator()
            addUpdateListener { anim ->
                params.x = anim.animatedValue as Int
                updateViewSafe(view, params)
            }
            start()
        }
    }

    private fun scheduleIdleFade() {
        handler.removeCallbacks(idleFadeRunnable)
        handler.postDelayed(idleFadeRunnable, 2500L)
    }

    private fun showDismissTarget() {
        if (dismissTargetView != null) return
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = ui.dp(34)
        }
        val pill = TextView(this).apply {
            text = "✕  Thả xuống đây để tắt bong bóng"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTypeface(typeface, Typeface.BOLD)
            background = ui.roundedBg(Color.argb(220, 185, 28, 28), radiusDp = 20)
            setPadding(ui.dp(16), ui.dp(9), ui.dp(16), ui.dp(9))
        }
        dismissTargetView = pill
        try {
            windowManager.addView(pill, params)
        } catch (_: Exception) {
            dismissTargetView = null
        }
    }

    private fun hideDismissTarget() {
        removeViewSafe(dismissTargetView)
        dismissTargetView = null
    }

    private fun collapsePanel() {
        removeViewSafe(panelView)
        panelView = null
        bubbleView?.visibility = View.VISIBLE
        scheduleIdleFade()
    }

    private fun showExpandedPanel() {
        if (panelView != null) {
            removeViewSafe(panelView)
            panelView = null
        }
        bubbleView?.visibility = View.GONE

        val scrim = object : FrameLayout(this) {
            override fun dispatchKeyEvent(event: KeyEvent): Boolean {
                if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
                    collapsePanel()
                    return true
                }
                return super.dispatchKeyEvent(event)
            }
        }.apply {
            setBackgroundColor(Color.argb(120, 12, 16, 24))
            setOnClickListener { collapsePanel() }
            isFocusableInTouchMode = true
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = ui.roundedBg(ui.surface, radiusDp = 20, strokeColor = ui.border)
            setPadding(ui.dp(16), ui.dp(14), ui.dp(16), ui.dp(16))
            elevation = ui.dp(14).toFloat()
            isClickable = true
        }

        // Header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val brand = TextView(this).apply {
            text = "Nhịp · Thao tác nhanh"
            setTextColor(ui.ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val pipChip = ui.chip(this, "PiP", selected = false).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginEnd = ui.dp(6) }
            setOnClickListener {
                collapsePanel()
                openMainApp(path = "/", enterPip = true)
            }
        }
        val openChip = ui.chip(this, "Mở App", selected = false).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginEnd = ui.dp(6) }
            setOnClickListener {
                collapsePanel()
                openMainApp(path = "/", enterPip = false)
            }
        }
        val foldChip = ui.chip(this, "Thu gọn", selected = true).apply {
            setOnClickListener { collapsePanel() }
        }
        header.addView(brand)
        header.addView(pipChip)
        header.addView(openChip)
        header.addView(foldChip)
        card.addView(header)

        val statusLine = TextView(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, ui.dp(8), 0, ui.dp(2))
            visibility = View.GONE
        }
        card.addView(statusLine)

        fun showStatus(msg: String, isError: Boolean = false) {
            statusLine.visibility = View.VISIBLE
            statusLine.text = msg
            statusLine.setTextColor(if (isError) ui.danger else ui.accent)
        }

        if (!prefs.hasSession) {
            card.addView(buildInlineLoginView(::showStatus))
        } else {
            // 4 Quick Tabs
            val tabsRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = ui.dp(10) }
            }
            val bodyHost = FrameLayout(this).apply {
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = ui.dp(12) }
            }

            lateinit var renderActiveTab: () -> Unit
            fun renderTabBar() {
                tabsRow.removeAllViews()
                QuickTab.values().forEachIndexed { idx, tab ->
                    val selected = tab == activeTab
                    val btn = ui.chip(this, tab.label, selected = selected).apply {
                        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                            if (idx > 0) marginStart = ui.dp(5)
                        }
                        setOnClickListener {
                            activeTab = tab
                            statusLine.visibility = View.GONE
                            renderTabBar()
                            renderActiveTab()
                        }
                    }
                    tabsRow.addView(btn)
                }
            }

            renderActiveTab = {
                bodyHost.removeAllViews()
                val view = when (activeTab) {
                    QuickTab.LINK -> buildLinkTabView(
                        showStatus = ::showStatus,
                        switchToCooling = { url ->
                            pendingCoolingUrl = url
                            activeTab = QuickTab.COOLING
                            renderTabBar()
                            renderActiveTab()
                        }
                    )
                    QuickTab.TASKS -> buildTasksTabView(::showStatus)
                    QuickTab.COOLING -> buildCoolingTabView(::showStatus)
                    QuickTab.EVENT -> buildEventTabView(::showStatus)
                }
                bodyHost.addView(view)
            }

            renderTabBar()
            renderActiveTab()
            card.addView(tabsRow)
            card.addView(bodyHost)
        }

        val maxCardWidth = (screenMetrics().first - ui.dp(24)).coerceAtMost(ui.dp(372))
        val scroll = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                maxCardWidth,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
            addView(card)
        }
        scrim.addView(scroll)

        val panelParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_DIM_BEHIND,
            PixelFormat.TRANSLUCENT
        ).apply {
            dimAmount = 0.36f
            softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        }

        panelView = scrim
        try {
            windowManager.addView(scrim, panelParams)
            scrim.requestFocus()
        } catch (_: Exception) {
            panelView = null
            bubbleView?.visibility = View.VISIBLE
        }
    }

    private fun buildInlineLoginView(showStatus: (String, Boolean) -> Unit): View {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        val hint = TextView(this).apply {
            text = "Đăng nhập Nhịp 1 lần để bong bóng lưu video & đồng bộ dữ liệu trực tiếp."
            setTextColor(ui.inkSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
        }
        val emailInput = ui.styledInput(this, "Email tài khoản").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        val passInput = ui.styledInput(this, "Mật khẩu").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        val loginBtn = ui.primaryButton(this, "Đăng nhập bằng mật khẩu").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
            setOnClickListener {
                val em = emailInput.text?.toString()?.trim().orEmpty()
                val pw = passInput.text?.toString().orEmpty()
                if (em.isEmpty() || pw.length < 6) {
                    showStatus("Nhập email và mật khẩu từ 6 ký tự.", true)
                    return@setOnClickListener
                }
                showStatus("Đang đăng nhập…", false)
                scope.launch {
                    val res = api.loginMobile(em, pw)
                    if (res.ok) {
                        Toast.makeText(this@FloatingBubbleService, "Đã đăng nhập Nhịp", Toast.LENGTH_SHORT).show()
                        showExpandedPanel()
                    } else {
                        showStatus(res.error ?: "Đăng nhập thất bại.", true)
                    }
                }
            }
        }
        val googleBtn = ui.outlineButton(this, "Mở App để đăng nhập Google", accentTone = true).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
            setOnClickListener {
                collapsePanel()
                openMainApp("/", enterPip = false)
            }
        }
        box.addView(hint)
        box.addView(emailInput)
        box.addView(passInput)
        box.addView(loginBtn)
        box.addView(googleBtn)
        return box
    }

    private fun buildLinkTabView(
        showStatus: (String, Boolean) -> Unit,
        switchToCooling: (String) -> Unit
    ): View {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        val urlRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val urlInput = ui.styledInput(this, "Dán link YouTube, TikTok, FB, IG, Threads, X…").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val pasteBtn = ui.outlineButton(this, "Dán").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = ui.dp(8) }
        }
        urlRow.addView(urlInput)
        urlRow.addView(pasteBtn)
        box.addView(urlRow)

        val platformText = TextView(this).apply {
            setTextColor(ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, ui.dp(6), 0, 0)
            text = "Chạm \"Dán\" sau khi sao chép link trên TikTok / FB / YT / IG."
        }
        box.addView(platformText)

        val shopBanner = ui.outlineButton(this, "Chuyển sang Chờ mua →", accentTone = true).apply {
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        box.addView(shopBanner)

        // Category chips
        val chipScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        val chipsRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        chipScroll.addView(chipsRow)
        box.addView(chipScroll)

        fun renderCats() {
            chipsRow.removeAllViews()
            availableLists.forEach { list ->
                val sel = selectedListIds.contains(list.id)
                val c = ui.chip(this, list.name, selected = sel).apply {
                    layoutParams = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply { marginEnd = ui.dp(6) }
                    setOnClickListener {
                        if (selectedListIds.contains(list.id)) selectedListIds.remove(list.id)
                        else selectedListIds.add(list.id)
                        renderCats()
                    }
                }
                chipsRow.addView(c)
            }
        }
        renderCats()
        scope.launch {
            val res = api.getSavedLists()
            if (res.ok && res.data != null) {
                availableLists = res.data
                renderCats()
            }
        }

        val noteInput = ui.styledInput(this, "Ghi chú ngắn (tuỳ chọn)…").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        box.addView(noteInput)

        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        val saveBtn = ui.primaryButton(this, "Lưu vào Nhịp").apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val saveAndDlBtn = ui.outlineButton(this, "Lưu & Tải .mp4", accentTone = true).apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = ui.dp(8)
            }
            visibility = View.GONE
        }
        actionsRow.addView(saveBtn)
        actionsRow.addView(saveAndDlBtn)
        box.addView(actionsRow)

        val hookBtn = ui.chip(this, "Phân tích Hook / Tạo dàn ý trên Nội dung →", selected = false).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
            setOnClickListener {
                val info = LinkDetector.detect(urlInput.text?.toString())
                if (info == null) {
                    showStatus("Hãy dán link trước khi mở Nội dung.", true)
                    return@setOnClickListener
                }
                val path = if (info.platform == DetectedPlatform.YOUTUBE) {
                    "/content?tab=youtube&analyzeUrl=${Uri.encode(info.url)}"
                } else {
                    "/content?tab=ideas&sourceText=${Uri.encode(info.url)}"
                }
                collapsePanel()
                openMainApp(path, enterPip = false)
            }
        }
        box.addView(hookBtn)

        fun refreshDetection() {
            val info = LinkDetector.detect(urlInput.text?.toString())
            when {
                info == null -> {
                    platformText.text = "Chạm \"Dán\" sau khi sao chép link trên TikTok / FB / YT / IG."
                    saveAndDlBtn.visibility = View.GONE
                    shopBanner.visibility = View.GONE
                }
                info.shoppingStore != null -> {
                    platformText.text = "Nhận diện: ${info.shoppingStore}"
                    saveAndDlBtn.visibility = View.GONE
                    shopBanner.visibility = View.VISIBLE
                    shopBanner.text = "Link ${info.shoppingStore} · Chuyển sang Chờ mua →"
                    shopBanner.setOnClickListener { switchToCooling(info.url) }
                }
                else -> {
                    platformText.text = if (info.isDownloadableVideo) {
                        "Nhận diện: ${info.displayLabel} · Hỗ trợ tải .mp4"
                    } else {
                        "Nhận diện: ${info.displayLabel}"
                    }
                    saveAndDlBtn.visibility = if (info.isDownloadableVideo) View.VISIBLE else View.GONE
                    shopBanner.visibility = View.GONE
                }
            }
        }

        urlInput.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(s: Editable?) { refreshDetection() }
        })

        fun readClip(silent: Boolean) {
            val cm = getSystemService(CLIPBOARD_SERVICE) as? ClipboardManager ?: return
            val clip = cm.primaryClip?.getItemAt(0)?.coerceToText(this)?.toString()?.trim().orEmpty()
            val info = LinkDetector.detect(clip)
            if (info != null) {
                urlInput.setText(info.url)
                refreshDetection()
                if (!silent) showStatus("Đã dán link ${info.displayLabel}.", false)
            } else if (!silent) {
                if (clip.isEmpty()) showStatus("Bộ nhớ tạm đang trống.", true)
                else {
                    urlInput.setText(clip)
                    refreshDetection()
                }
            }
        }

        pasteBtn.setOnClickListener { readClip(silent = false) }
        // Khi panel vừa nhận focus (hợp lệ trên Android 10–15), thử tự điền link từ clipboard nếu có
        urlInput.postDelayed({ if (urlInput.text.isNullOrBlank()) readClip(silent = true) }, 140L)

        fun executeSave(downloadAfter: Boolean) {
            val info = LinkDetector.detect(urlInput.text?.toString())
            if (info == null) {
                showStatus("Hãy dán link hợp lệ bắt đầu bằng https://", true)
                return
            }
            saveBtn.isEnabled = false
            saveAndDlBtn.isEnabled = false
            showStatus(if (downloadAfter) "Đang lưu & tách video .mp4…" else "Đang lưu vào Đã lưu…", false)
            scope.launch {
                val saved = api.saveLink(
                    url = info.url,
                    note = noteInput.text?.toString(),
                    listIds = selectedListIds.toList()
                )
                if (!saved.ok || saved.data == null) {
                    saveBtn.isEnabled = true
                    saveAndDlBtn.isEnabled = true
                    showStatus(saved.error ?: "Chưa lưu được link.", true)
                    return@launch
                }
                if (!downloadAfter) {
                    Toast.makeText(
                        this@FloatingBubbleService,
                        if (saved.data.duplicate) "Bài này đã có trong Đã lưu" else "Đã lưu: ${saved.data.title.take(48)}",
                        Toast.LENGTH_SHORT
                    ).show()
                    collapsePanel()
                    return@launch
                }
                showStatus("Đã lưu link! Đang chuẩn bị file .mp4…", false)
                val prepared = api.prepareVideoDownload(
                    url = saved.data.url,
                    savedLinkId = saved.data.id,
                    titleHint = saved.data.title
                )
                if (!prepared.ok || prepared.data == null) {
                    saveBtn.isEnabled = true
                    saveAndDlBtn.isEnabled = true
                    showStatus("Link đã lưu. ${prepared.error ?: "Không tải được .mp4."}", true)
                    return@launch
                }
                val fullUrl = "${prefs.serverOrigin.trimEnd('/')}${prepared.data.downloadUrl}"
                NhipDownloadHelper.enqueueVideoDownload(
                    this@FloatingBubbleService,
                    fullUrl,
                    prepared.data.fileName,
                    prepared.data.title
                )
                Toast.makeText(
                    this@FloatingBubbleService,
                    "Đã lưu & đang tải .mp4 vào Movies/Nhip",
                    Toast.LENGTH_LONG
                ).show()
                collapsePanel()
            }
        }

        saveBtn.setOnClickListener { executeSave(downloadAfter = false) }
        saveAndDlBtn.setOnClickListener { executeSave(downloadAfter = true) }

        return box
    }

    private fun buildTasksTabView(showStatus: (String, Boolean) -> Unit): View {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        val mitTitle = TextView(this).apply {
            text = "3 Việc quan trọng hôm nay (MIT)"
            setTextColor(ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(typeface, Typeface.BOLD)
        }
        box.addView(mitTitle)

        val mitListBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(6) }
        }
        box.addView(mitListBox)

        fun renderMits() {
            mitListBox.removeAllViews()
            if (todayMits.isEmpty()) {
                val empty = TextView(this).apply {
                    text = "Chưa chốt MIT hôm nay."
                    setTextColor(ui.inkMuted)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                    setPadding(0, ui.dp(4), 0, ui.dp(6))
                }
                mitListBox.addView(empty)
                return
            }
            todayMits.forEach { mit ->
                val row = CheckBox(this).apply {
                    text = "MIT ${mit.slot}: ${mit.title}"
                    isChecked = mit.status == "done"
                    setTextColor(if (isChecked) ui.inkMuted else ui.ink)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                    setOnCheckedChangeListener { _, checked ->
                        setTextColor(if (checked) ui.inkMuted else ui.ink)
                        scope.launch {
                            val r = api.toggleMit(mit.id, checked)
                            if (!r.ok) {
                                showStatus(r.error ?: "Không cập nhật được MIT.", true)
                            }
                        }
                    }
                }
                mitListBox.addView(row)
            }
        }

        renderMits()
        scope.launch {
            val res = api.getTodayMits()
            if (res.ok && res.data != null) {
                todayMits = res.data
                renderMits()
            }
        }

        val addLabel = TextView(this).apply {
            text = "Thêm việc nhanh (hiểu \"mai 9h họp !2\")"
            setTextColor(ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
        }
        box.addView(addLabel)

        val taskInput = ui.styledInput(this, "VD: mai 9h nộp CV !2").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(6) }
        }
        box.addView(taskInput)

        val dueRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        val todayChip = ui.chip(this, "Hôm nay", selected = taskDueToday)
        val inboxChip = ui.chip(this, "Hộp thư", selected = !taskDueToday).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = ui.dp(6) }
        }
        fun syncDueChips() {
            todayChip.background = ui.roundedBg(
                if (taskDueToday) ui.accentSoft else ui.surface2, 9,
                if (taskDueToday) ui.accent else ui.border
            )
            todayChip.setTextColor(if (taskDueToday) ui.accentSoftFg else ui.inkSecondary)
            inboxChip.background = ui.roundedBg(
                if (!taskDueToday) ui.accentSoft else ui.surface2, 9,
                if (!taskDueToday) ui.accent else ui.border
            )
            inboxChip.setTextColor(if (!taskDueToday) ui.accentSoftFg else ui.inkSecondary)
        }
        todayChip.setOnClickListener { taskDueToday = true; syncDueChips() }
        inboxChip.setOnClickListener { taskDueToday = false; syncDueChips() }
        dueRow.addView(todayChip)
        dueRow.addView(inboxChip)
        box.addView(dueRow)

        val saveTaskBtn = ui.primaryButton(this, "Thêm việc").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
            setOnClickListener {
                val raw = taskInput.text?.toString()?.trim().orEmpty()
                if (raw.isEmpty()) {
                    showStatus("Hãy nhập tên việc cần làm.", true)
                    return@setOnClickListener
                }
                isEnabled = false
                showStatus("Đang lưu công việc…", false)
                scope.launch {
                    val res = api.createQuickTask(
                        rawTitle = raw,
                        dueDateVn = if (taskDueToday) VnTimeHelper.todayDateVn() else null
                    )
                    isEnabled = true
                    if (res.ok) {
                        Toast.makeText(this@FloatingBubbleService, "Đã thêm việc: ${res.data}", Toast.LENGTH_SHORT).show()
                        collapsePanel()
                    } else {
                        showStatus(res.error ?: "Không thêm được việc.", true)
                    }
                }
            }
        }
        box.addView(saveTaskBtn)
        return box
    }

    private fun buildCoolingTabView(showStatus: (String, Boolean) -> Unit): View {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        val titleInput = ui.styledInput(this, "Tên món muốn mua (VD: Tai nghe Bluetooth)").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }
        val priceInput = ui.styledInput(this, "Giá VND (VD: 850000)").apply {
            inputType = InputType.TYPE_CLASS_NUMBER
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        val urlInput = ui.styledInput(this, "Link sản phẩm (tuỳ chọn)").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            if (pendingCoolingUrl.isNotBlank()) {
                setText(pendingCoolingUrl)
                pendingCoolingUrl = ""
            }
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }

        val catRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        val categories = listOf(
            "tech" to "Công nghệ",
            "clothing" to "Quần áo",
            "game" to "Game",
            "figure_hobby" to "Sở thích"
        )
        fun renderCoolingCats() {
            catRow.removeAllViews()
            categories.forEachIndexed { idx, (key, label) ->
                val c = ui.chip(this, label, selected = coolingCategory == key).apply {
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                        if (idx > 0) marginStart = ui.dp(4)
                    }
                    setOnClickListener {
                        coolingCategory = key
                        renderCoolingCats()
                    }
                }
                catRow.addView(c)
            }
        }
        renderCoolingCats()

        val saveBtn = ui.primaryButton(this, "Đưa vào Kho Chờ mua").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
            setOnClickListener {
                val name = titleInput.text?.toString()?.trim().orEmpty()
                val price = priceInput.text?.toString()?.replace(Regex("""[^\d]"""), "")?.toLongOrNull() ?: 0L
                if (name.isEmpty() || price < 1000L) {
                    showStatus("Nhập tên món và giá từ 1.000₫.", true)
                    return@setOnClickListener
                }
                isEnabled = false
                showStatus("Đang lưu món chờ mua…", false)
                scope.launch {
                    val res = api.createCoolingItem(name, price, coolingCategory, urlInput.text?.toString())
                    isEnabled = true
                    if (res.ok) {
                        Toast.makeText(
                            this@FloatingBubbleService,
                            "Đã khóa chờ mua (${res.data} ngày)",
                            Toast.LENGTH_SHORT
                        ).show()
                        collapsePanel()
                    } else {
                        showStatus(res.error ?: "Không lưu được món chờ mua.", true)
                    }
                }
            }
        }

        box.addView(titleInput)
        box.addView(priceInput)
        box.addView(catRow)
        box.addView(urlInput)
        box.addView(saveBtn)
        return box
    }

    private fun buildEventTabView(showStatus: (String, Boolean) -> Unit): View {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val (defaultStart, defaultEnd) = VnTimeHelper.defaultEventWindow()

        val titleInput = ui.styledInput(this, "Tên sự kiện hôm nay (VD: Họp nhóm)").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }
        val timeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(8) }
        }
        val startInput = ui.styledInput(this, "Bắt đầu (HH:mm)").apply {
            setText(defaultStart)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val endInput = ui.styledInput(this, "Kết thúc (HH:mm)").apply {
            setText(defaultEnd)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = ui.dp(8)
            }
        }
        timeRow.addView(startInput)
        timeRow.addView(endInput)

        val saveBtn = ui.primaryButton(this, "Lưu lịch hôm nay").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
            setOnClickListener {
                val title = titleInput.text?.toString()?.trim().orEmpty()
                val s = startInput.text?.toString()?.trim().orEmpty()
                val e = endInput.text?.toString()?.trim().orEmpty()
                val hmRegex = Regex("""^\d{2}:\d{2}$""")
                if (title.isEmpty() || !hmRegex.matches(s) || !hmRegex.matches(e) || e <= s) {
                    showStatus("Nhập tên sự kiện và khung giờ HH:mm hợp lệ (kết thúc sau bắt đầu).", true)
                    return@setOnClickListener
                }
                isEnabled = false
                showStatus("Đang lưu lịch…", false)
                scope.launch {
                    val res = api.createQuickEvent(title, VnTimeHelper.todayDateVn(), s, e)
                    isEnabled = true
                    if (res.ok) {
                        Toast.makeText(this@FloatingBubbleService, "Đã lưu lịch hôm nay", Toast.LENGTH_SHORT).show()
                        collapsePanel()
                    } else {
                        showStatus(res.error ?: "Không lưu được sự kiện.", true)
                    }
                }
            }
        }

        val turnOffBtn = ui.outlineButton(this, "Tắt hẳn Bong bóng nổi").apply {
            setTextColor(ui.danger)
            background = ui.roundedBg(ui.dangerSoft, radiusDp = 11, strokeColor = ui.danger)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(12) }
            setOnClickListener { stopSelf() }
        }

        box.addView(titleInput)
        box.addView(timeRow)
        box.addView(saveBtn)
        box.addView(turnOffBtn)
        return box
    }

    private fun openMainApp(path: String, enterPip: Boolean) {
        val intent = Intent(this, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_OPEN_PATH, path)
            putExtra(MainActivity.EXTRA_ENTER_PIP, enterPip)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(intent)
    }

    private fun updateViewSafe(view: View?, params: WindowManager.LayoutParams) {
        if (view == null) return
        try {
            windowManager.updateViewLayout(view, params)
        } catch (_: Exception) {
        }
    }

    private fun removeViewSafe(view: View?) {
        if (view == null) return
        try {
            windowManager.removeView(view)
        } catch (_: Exception) {
        }
    }
}

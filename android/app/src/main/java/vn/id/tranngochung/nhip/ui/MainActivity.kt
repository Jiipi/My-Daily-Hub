package vn.id.tranngochung.nhip.ui

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Rational
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import vn.id.tranngochung.nhip.R
import vn.id.tranngochung.nhip.core.NhipApiClient
import vn.id.tranngochung.nhip.core.NhipDownloadHelper
import vn.id.tranngochung.nhip.core.NhipPrefs

class MainActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_OPEN_PATH = "nhip_open_path"
        const val EXTRA_ENTER_PIP = "nhip_enter_pip"
        private const val ACTION_PIP_BUBBLE = "vn.id.tranngochung.nhip.PIP_TO_BUBBLE"
        private const val ACTION_PIP_SAVE = "vn.id.tranngochung.nhip.PIP_QUICK_SAVE"
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var prefs: NhipPrefs
    private lateinit var api: NhipApiClient
    private lateinit var ui: NhipPalette
    private lateinit var webView: WebView
    private lateinit var errorOverlay: LinearLayout
    private lateinit var errorText: TextView

    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            fileChooserCallback?.onReceiveValue(uris)
            fileChooserCallback = null
        }

    private val pipActionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                ACTION_PIP_BUBBLE -> {
                    startBubbleAndMaybeMinimize(minimize = true)
                }
                ACTION_PIP_SAVE -> {
                    val quickIntent = Intent(this@MainActivity, ShareQuickSaveActivity::class.java).apply {
                        putExtra(ShareQuickSaveActivity.EXTRA_READ_CLIPBOARD, true)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(quickIntent)
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = NhipPrefs(this)
        api = NhipApiClient(prefs)
        ui = NhipPalette(this)

        registerPipReceiver()
        buildRootUi()
        setupBackNavigation()

        val handledOAuth = handleOAuthCallbackIntent(intent)
        if (!handledOAuth) {
            val openPath = intent.getStringExtra(EXTRA_OPEN_PATH)?.takeIf { it.startsWith("/") } ?: "/"
            loadHubPath(openPath)
        }
        if (intent.getBooleanExtra(EXTRA_ENTER_PIP, false)) {
            webView.postDelayed({ enterNhipPipMode() }, 250L)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (handleOAuthCallbackIntent(intent)) return
        val path = intent.getStringExtra(EXTRA_OPEN_PATH)
        if (!path.isNullOrBlank() && path.startsWith("/")) {
            loadHubPath(path)
        }
        if (intent.getBooleanExtra(EXTRA_ENTER_PIP, false)) {
            webView.postDelayed({ enterNhipPipMode() }, 200L)
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (prefs.autoPipOnHome && !isInPictureInPictureMode) {
            enterNhipPipMode()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            unregisterReceiver(pipActionReceiver)
        } catch (_: Exception) {
        }
        scope.cancel()
        webView.destroy()
    }

    private fun registerPipReceiver() {
        val filter = IntentFilter().apply {
            addAction(ACTION_PIP_BUBBLE)
            addAction(ACTION_PIP_SAVE)
        }
        ContextCompat.registerReceiver(this, pipActionReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildRootUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(ui.bg)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(ui.bg)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                userAgentString = "$userAgentString NhipAndroid/1.0"
            }
            val cm = CookieManager.getInstance()
            cm.setAcceptCookie(true)
            cm.setAcceptThirdPartyCookies(this, false)

            addJavascriptInterface(NhipJsBridge(), "NhipAndroid")

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = filePathCallback
                    return try {
                        val chooserIntent = fileChooserParams?.createIntent()
                            ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "*/*"
                            }
                        fileChooserLauncher.launch(chooserIntent)
                        true
                    } catch (_: Exception) {
                        fileChooserCallback = null
                        false
                    }
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return false
                    val urlStr = uri.toString()

                    // Chặn Google OAuth trong WebView (Google cấm WebView) -> mở Chrome Custom Tabs với ?mobile=1
                    if (isSameHubOrigin(uri) && uri.path == "/api/auth/google/start") {
                        val mobileUri = uri.buildUpon().appendQueryParameter("mobile", "1").build()
                        openCustomTab(mobileUri)
                        return true
                    }

                    // Link tải video stream trực tiếp -> giao Android DownloadManager
                    if (isSameHubOrigin(uri) && uri.path?.startsWith("/api/video/stream/") == true) {
                        NhipDownloadHelper.enqueueVideoDownload(
                            this@MainActivity,
                            urlStr,
                            "nhip-video-${System.currentTimeMillis()}.mp4",
                            "Video Nhịp"
                        )
                        Toast.makeText(this@MainActivity, "Đang tải video (.mp4) về Movies/Nhip…", Toast.LENGTH_SHORT).show()
                        return true
                    }

                    // Link bên ngoài (YouTube, TikTok, Facebook, Shopee...) -> mở app gốc / trình duyệt ngoài
                    if (!isSameHubOrigin(uri)) {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {
                            Toast.makeText(this@MainActivity, "Không tìm thấy ứng dụng để mở link này.", Toast.LENGTH_SHORT).show()
                        }
                        return true
                    }
                    return false
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    errorOverlay.visibility = View.GONE
                    syncSessionCookieFromWebView()
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        errorText.text =
                            "Không kết nối được tới máy chủ Nhịp (${prefs.serverOrigin}).\nChi tiết: ${error?.description ?: "Lỗi mạng"}"
                        errorOverlay.visibility = View.VISIBLE
                    }
                }
            }
        }

        // Offline / Server Error recovery screen
        errorOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(ui.bg)
            setPadding(ui.dp(24), ui.dp(24), ui.dp(24), ui.dp(24))
            visibility = View.GONE
        }
        val errTitle = TextView(this).apply {
            text = "Chưa kết nối được với Nhịp"
            setTextColor(ui.ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        errorText = TextView(this).apply {
            setTextColor(ui.inkSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
            gravity = Gravity.CENTER
            setPadding(0, ui.dp(10), 0, ui.dp(18))
        }
        val retryBtn = ui.primaryButton(this, "Thử kết nối lại").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            setOnClickListener {
                errorOverlay.visibility = View.GONE
                loadHubPath("/")
            }
        }
        val settingsBtn = ui.outlineButton(this, "Cài đặt máy chủ & Bong bóng").apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(10) }
            setOnClickListener { showNativeSettingsDialog() }
        }
        errorOverlay.addView(errTitle)
        errorOverlay.addView(errorText)
        errorOverlay.addView(retryBtn)
        errorOverlay.addView(settingsBtn)

        root.addView(webView)
        root.addView(errorOverlay)
        setContentView(root)
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    private fun isSameHubOrigin(uri: Uri): Boolean {
        val origin = Uri.parse(prefs.serverOrigin)
        return uri.host.equals(origin.host, ignoreCase = true) && uri.port == origin.port
    }

    private fun loadHubPath(path: String) {
        val base = prefs.serverOrigin.trimEnd('/')
        val cleanPath = if (path.startsWith("/")) path else "/$path"
        // Nếu đã có sessionToken từ native login/OAuth, bảo đảm CookieManager cũng có mdh_session
        prefs.sessionToken?.let { injectCookieIntoWebView(base, it) }
        webView.loadUrl("$base$cleanPath")
    }

    private fun injectCookieIntoWebView(origin: String, token: String) {
        val cm = CookieManager.getInstance()
        val secureFlag = if (origin.startsWith("https://")) "; Secure" else ""
        cm.setCookie(origin, "mdh_session=$token; Path=/; HttpOnly; SameSite=Lax$secureFlag")
        cm.flush()
    }

    private fun syncSessionCookieFromWebView() {
        val cookieHeader = CookieManager.getInstance().getCookie(prefs.serverOrigin)
        val token = NhipPrefs.extractSessionFromCookieHeader(cookieHeader)
        if (token != null && token != prefs.sessionToken) {
            prefs.sessionToken = token
        }
    }

    private fun openCustomTab(uri: Uri) {
        try {
            CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
                .launchUrl(this, uri)
        } catch (_: Exception) {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        }
    }

    private fun handleOAuthCallbackIntent(incoming: Intent?): Boolean {
        val data = incoming?.data ?: return false
        if (data.scheme != "nhip" || data.host != "auth") return false

        val authError = data.getQueryParameter("authError")
        if (!authError.isNullOrBlank()) {
            Toast.makeText(this, "Đăng nhập Google chưa hoàn tất ($authError).", Toast.LENGTH_LONG).show()
            loadHubPath("/?authError=${Uri.encode(authError)}")
            return true
        }

        val ticket = data.getQueryParameter("ticket")
        if (ticket.isNullOrBlank()) return false

        Toast.makeText(this, "Đang hoàn tất đăng nhập Google…", Toast.LENGTH_SHORT).show()
        scope.launch {
            val res = api.exchangeMobileTicket(ticket)
            if (res.ok && res.data != null) {
                injectCookieIntoWebView(prefs.serverOrigin, res.data)
                Toast.makeText(this@MainActivity, "Đăng nhập Nhịp thành công!", Toast.LENGTH_SHORT).show()
                loadHubPath("/")
            } else {
                Toast.makeText(this@MainActivity, res.error ?: "Đăng nhập Google thất bại.", Toast.LENGTH_LONG).show()
                loadHubPath("/")
            }
        }
        return true
    }

    fun startBubbleAndMaybeMinimize(minimize: Boolean): Boolean {
        syncSessionCookieFromWebView()
        if (!Settings.canDrawOverlays(this)) {
            val permIntent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            startActivity(permIntent)
            return false
        }
        FloatingBubbleService.start(this, expandImmediately = false)
        if (minimize) {
            moveTaskToBack(true)
        }
        return true
    }

    fun enterNhipPipMode(): Boolean {
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            return false
        }
        return try {
            val bubblePi = PendingIntent.getBroadcast(
                this,
                31,
                Intent(ACTION_PIP_BUBBLE).setPackage(packageName),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val savePi = PendingIntent.getBroadcast(
                this,
                32,
                Intent(ACTION_PIP_SAVE).setPackage(packageName),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val actions = listOf(
                RemoteAction(
                    Icon.createWithResource(this, R.drawable.ic_pip_save),
                    "Lưu nhanh",
                    "Lưu link từ bộ nhớ tạm vào Nhịp",
                    savePi
                ),
                RemoteAction(
                    Icon.createWithResource(this, R.drawable.ic_pip_bubble),
                    "Bong bóng",
                    "Thu gọn sang bong bóng nổi",
                    bubblePi
                )
            )
            val builder = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(9, 16))
                .setActions(actions)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                builder.setSeamlessResizeEnabled(true)
            }
            enterPictureInPictureMode(builder.build())
        } catch (_: Exception) {
            false
        }
    }

    fun showNativeSettingsDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(20), ui.dp(14), ui.dp(20), ui.dp(8))
        }

        val serverLabel = TextView(this).apply {
            text = "Địa chỉ máy chủ Nhịp"
            setTextColor(ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTypeface(typeface, Typeface.BOLD)
        }
        val serverInput = ui.styledInput(this, NhipPrefs.DEFAULT_SERVER_ORIGIN).apply {
            setText(prefs.serverOrigin)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(6) }
        }
        val presetRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = ui.dp(6) }
        }
        val prodPreset = ui.chip(this, "VPS (hub.tranngochung.id.vn)", selected = false).apply {
            setOnClickListener { serverInput.setText(NhipPrefs.DEFAULT_SERVER_ORIGIN) }
        }
        val emuPreset = ui.chip(this, "LAN / Local", selected = false).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = ui.dp(6) }
            setOnClickListener { serverInput.setText("http://192.168.1.10:3100") }
        }
        presetRow.addView(prodPreset)
        presetRow.addView(emuPreset)

        @SuppressLint("UseSwitchCompatOrMaterialCode")
        val autoShareSwitch = Switch(this).apply {
            text = "Tự lưu ngay 1 chạm khi bấm Chia sẻ"
            isChecked = prefs.autoSaveOnShare
            setTextColor(ui.ink)
            setPadding(0, ui.dp(14), 0, ui.dp(6))
        }

        @SuppressLint("UseSwitchCompatOrMaterialCode")
        val autoPipSwitch = Switch(this).apply {
            text = "Tự thu nhỏ Cửa sổ PiP khi bấm nút Home"
            isChecked = prefs.autoPipOnHome
            setTextColor(ui.ink)
            setPadding(0, ui.dp(6), 0, ui.dp(10))
        }

        val sessionStatus = TextView(this).apply {
            text = if (prefs.hasSession) {
                "Trạng thái phiên Bong bóng / Chia sẻ: Đã đồng bộ sẵn sàng."
            } else {
                "Trạng thái phiên Bong bóng / Chia sẻ: Chưa đăng nhập (hãy đăng nhập trong Nhịp)."
            }
            setTextColor(if (prefs.hasSession) ui.success else ui.inkMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, ui.dp(4), 0, ui.dp(8))
        }

        box.addView(serverLabel)
        box.addView(serverInput)
        box.addView(presetRow)
        box.addView(autoShareSwitch)
        box.addView(autoPipSwitch)
        box.addView(sessionStatus)

        AlertDialog.Builder(this)
            .setTitle("Cài đặt Nhịp APK")
            .setView(box)
            .setNeutralButton(if (FloatingBubbleService.isRunning) "Tắt bong bóng" else "Bật bong bóng") { _, _ ->
                if (FloatingBubbleService.isRunning) {
                    FloatingBubbleService.stop(this)
                } else {
                    startBubbleAndMaybeMinimize(minimize = false)
                }
            }
            .setNegativeButton("Huỷ", null)
            .setPositiveButton("Lưu & Tải lại") { _, _ ->
                val normalized = NhipPrefs.normalizeServerUrl(serverInput.text?.toString())
                if (normalized == null) {
                    Toast.makeText(this, "Địa chỉ máy chủ không hợp lệ.", Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                val originChanged = normalized != prefs.serverOrigin
                prefs.serverOrigin = normalized
                prefs.autoSaveOnShare = autoShareSwitch.isChecked
                prefs.autoPipOnHome = autoPipSwitch.isChecked
                if (originChanged) {
                    prefs.sessionToken = null
                }
                Toast.makeText(this, "Đã lưu cài đặt ($normalized)", Toast.LENGTH_SHORT).show()
                loadHubPath("/")
            }
            .show()
    }

    inner class NhipJsBridge {
        @JavascriptInterface
        fun getAppVersion(): String = "1.0.0"

        @JavascriptInterface
        fun isBubbleRunning(): Boolean = FloatingBubbleService.isRunning

        @JavascriptInterface
        fun startFloatingBubble(minimizeApp: Boolean): Boolean {
            var started = false
            val latch = java.util.concurrent.CountDownLatch(1)
            runOnUiThread {
                started = startBubbleAndMaybeMinimize(minimize = minimizeApp)
                latch.countDown()
            }
            latch.await()
            return started
        }

        @JavascriptInterface
        fun stopFloatingBubble() {
            runOnUiThread { FloatingBubbleService.stop(this@MainActivity) }
        }

        @JavascriptInterface
        fun enterPipMode(): Boolean {
            var ok = false
            val latch = java.util.concurrent.CountDownLatch(1)
            runOnUiThread {
                ok = enterNhipPipMode()
                latch.countDown()
            }
            latch.await()
            return ok
        }

        @JavascriptInterface
        fun downloadVideo(downloadUrl: String, fileName: String, title: String): Boolean {
            return NhipDownloadHelper.enqueueVideoDownload(
                this@MainActivity,
                downloadUrl,
                fileName,
                title
            )
        }

        @JavascriptInterface
        fun openNativeSettings() {
            runOnUiThread { showNativeSettingsDialog() }
        }

        @JavascriptInterface
        fun syncSessionCookie() {
            runOnUiThread { syncSessionCookieFromWebView() }
        }
    }
}

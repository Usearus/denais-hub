package com.homehub.launcher

import android.annotation.SuppressLint
import android.app.Activity
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.util.Log
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import org.json.JSONArray
import org.json.JSONObject

/** The tablet's home screen: shows the Home Hub web app and lets it open other apps. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var offline: View
    private lateinit var updater: Updater
    private val handler = Handler(Looper.getMainLooper())
    private val retry = Runnable { load() }

    // A sleeping server never answers, and the WebView would wait on a blank screen for minutes.
    private val giveUp = Runnable {
        showOffline()
        web.stopLoading()
    }
    private var failed = false
    private var photoChosen: ValueCallback<Array<Uri>>? = null
    private var freshLoad = false

    private val prefs by lazy { getSharedPreferences("home_hub", MODE_PRIVATE) }
    private var address: String
        // Version 0.1 may have saved a home Wi-Fi http:// address, which no longer loads.
        get() = prefs.getString("address", null)?.takeIf { it.startsWith("https://") } ?: BuildConfig.HOME_HUB_URL
        set(value) = prefs.edit().putString("address", value).apply()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        updater = Updater(this) { result ->
            web.evaluateJavascript("dispatchEvent(new CustomEvent('launcher-update', { detail: '$result' }))", null)
        }
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.textZoom = 100
            setBackgroundColor(getColor(R.color.canvas))
            addJavascriptInterface(Bridge(), "HomeHubLauncher")
            webViewClient = Client()
            webChromeClient = PhotoPicker()
        }
        offline = offlineScreen().apply { visibility = View.GONE }
        setContentView(FrameLayout(this).apply {
            addView(web)
            addView(offline)
        })
        load()
        askToBeHomeOnce()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    /** Pressing Home while Home Hub is open goes back to its first screen. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (!intent.hasCategory(Intent.CATEGORY_HOME)) return
        web.evaluateJavascript("window.homeHubHome ? homeHubHome() : location.hash && history.back()", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // A home screen never closes on Back.
        if (web.canGoBack()) web.goBack()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        updater.close()
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PICK_PHOTO) return
        photoChosen?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
        photoChosen = null
    }

    private fun load() {
        handler.removeCallbacks(retry)
        keepAwake(false)
        failed = false
        freshLoad = true
        web.loadUrl(address)
        handler.removeCallbacks(giveUp)
        handler.postDelayed(giveUp, 10_000)
    }

    private fun showOffline() {
        failed = true
        handler.removeCallbacks(giveUp)
        web.visibility = View.INVISIBLE
        offline.visibility = View.VISIBLE
        handler.removeCallbacks(retry)
        handler.postDelayed(retry, 15_000)
    }

    private fun keepAwake(on: Boolean) {
        val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        if (on) window.addFlags(flag) else window.clearFlags(flag)
    }

    private fun isHomeHub(url: Uri): Boolean {
        val home = Uri.parse(address)
        return url.scheme == home.scheme && url.authority == home.authority
    }

    private fun askToBeHomeOnce() {
        if (Build.VERSION.SDK_INT < 29 || prefs.getBoolean("askedHome", false)) return
        val roles = getSystemService(RoleManager::class.java)
        if (!roles.isRoleAvailable(RoleManager.ROLE_HOME) || roles.isRoleHeld(RoleManager.ROLE_HOME)) return
        prefs.edit().putBoolean("askedHome", true).apply()
        open(roles.createRequestRoleIntent(RoleManager.ROLE_HOME), forResult = true)
    }

    private fun openHomeSettings() {
        if (!open(Intent(Settings.ACTION_HOME_SETTINGS))) open(Intent(Settings.ACTION_SETTINGS))
    }

    private fun open(intent: Intent, forResult: Boolean = false): Boolean = try {
        @Suppress("DEPRECATION")
        if (forResult) startActivityForResult(intent, 1) else startActivity(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) {
        false
    }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.apply {
                systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsets.Type.systemBars())
            }
        } else {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        }
    }

    /** Native, so the tablet is still usable when the web app can't be reached. */
    private fun offlineScreen(): View {
        val dp = resources.displayMetrics.density
        val field = EditText(this).apply {
            setText(address)
            contentDescription = "Home Hub address"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
        }
        fun button(label: String, action: () -> Unit) = Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 18f
            minHeight = (56 * dp).toInt()
            setOnClickListener { action() }
        }
        val width = { LinearLayout.LayoutParams((320 * dp).toInt(), LinearLayout.LayoutParams.WRAP_CONTENT) }
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            isClickable = true
            setBackgroundColor(getColor(R.color.canvas))
            setPadding((40 * dp).toInt(), (160 * dp).toInt(), (40 * dp).toInt(), (40 * dp).toInt())
            addView(TextView(context).apply {
                text = "Can’t reach Home Hub"
                textSize = 28f
                gravity = Gravity.CENTER
                setTextColor(getColor(R.color.action))
                setPadding(0, 0, 0, (24 * dp).toInt())
            })
            addView(field, width())
            addView(button("Try again") {
                val typed = field.text.toString().trim().trimEnd('/')
                if (typed.isNotEmpty()) address = "https://" + typed.substringAfter("://")
                field.setText(address)
                load()
            }, width())
            addView(button("Android settings") { open(Intent(Settings.ACTION_SETTINGS)) }, width())
            addView(button("Exit to Android") { openHomeSettings() }, width())
        }
    }

    private inner class Client : WebViewClient() {
        // Other sites open in the browser, so only Home Hub can use the bridge.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (isHomeHub(request.url)) return false
            if (request.url.scheme == "http" || request.url.scheme == "https") open(Intent(Intent.ACTION_VIEW, request.url))
            return true
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (request.url.path != "/__launcher/icon" || !isHomeHub(request.url)) return null
            val png = request.url.getQueryParameter("id")?.let(::iconPng) ?: ByteArray(0)
            return WebResourceResponse("image/png", null, ByteArrayInputStream(png))
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            Log.w("HomeHub", "Load failed: ${error.errorCode} ${error.description}")
            showOffline()
        }

        // Never continue past a bad certificate. Without this, the WebView just stays blank.
        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()
            Log.w("HomeHub", "Certificate refused: $error")
            if (error.url.trimEnd('/') == address.trimEnd('/')) showOffline()
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame) showOffline()
        }

        override fun onPageCommitVisible(view: WebView, url: String) {
            if (!failed) handler.removeCallbacks(giveUp)
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (failed) return
            handler.removeCallbacks(giveUp)
            offline.visibility = View.GONE
            web.visibility = View.VISIBLE
            // Also runs when the app moves between its own screens, which must keep their history.
            if (freshLoad) view.clearHistory()
            freshLoad = false
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    /** Lets the web app's photo button open Android's picker. */
    private inner class PhotoPicker : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, chosen: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            photoChosen?.onReceiveValue(null)
            photoChosen = chosen
            try {
                @Suppress("DEPRECATION")
                startActivityForResult(params.createIntent(), PICK_PHOTO)
            } catch (_: ActivityNotFoundException) {
                photoChosen = null
                return false
            }
            return true
        }
    }

    private fun iconPng(id: String): ByteArray? = try {
        val icon = packageManager.getActivityIcon(ComponentName.unflattenFromString(id)!!)
        val bitmap = Bitmap.createBitmap(176, 176, Bitmap.Config.ARGB_8888)
        icon.setBounds(0, 0, 176, 176)
        icon.draw(Canvas(bitmap))
        ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    } catch (_: Exception) {
        null
    }

    private inner class Bridge {
        @JavascriptInterface
        fun listApps(): String {
            val query = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val apps = packageManager.queryIntentActivities(query, 0)
                .filter { it.activityInfo.packageName != packageName }
                .map { ComponentName(it.activityInfo.packageName, it.activityInfo.name) to it.loadLabel(packageManager).toString() }
                .sortedBy { it.second.lowercase() }
            return JSONArray(apps.map { (id, name) -> JSONObject().put("id", id.flattenToString()).put("name", name) }).toString()
        }

        @JavascriptInterface
        fun openApp(id: String) {
            val component = ComponentName.unflattenFromString(id) ?: return
            runOnUiThread {
                open(
                    Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(component)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED),
                )
            }
        }

        /** While a recipe is open. */
        @JavascriptInterface
        fun keepAwake(on: Boolean) = runOnUiThread { this@MainActivity.keepAwake(on) }

        @JavascriptInterface
        fun version(): Int = BuildConfig.VERSION_CODE

        /**
         * Ambient mode: 0 to 1 dims or brightens this window only, -1 hands back to the
         * tablet's own setting. Dimmed also means kept on, so the clock stays readable.
         */
        @JavascriptInterface
        fun brightness(level: Float) = runOnUiThread {
            val ambient = level >= 0f
            window.attributes = window.attributes.apply {
                screenBrightness = if (ambient) level.coerceIn(0.01f, 1f) else WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            }
            this@MainActivity.keepAwake(ambient)
        }

        /** A tick, confirm or reject buzz. Follows the tablet's own touch feedback setting. */
        @JavascriptInterface
        fun haptic(kind: String) = runOnUiThread {
            val modern = Build.VERSION.SDK_INT >= 30
            web.performHapticFeedback(
                when (kind) {
                    "confirm" -> if (modern) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
                    "reject" -> if (modern) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
                    else -> HapticFeedbackConstants.CLOCK_TICK
                },
            )
        }

        @JavascriptInterface
        fun update() = runOnUiThread { updater.start(address) }

        @JavascriptInterface
        fun exitToAndroid() = runOnUiThread { openHomeSettings() }
    }

    private companion object {
        const val PICK_PHOTO = 2
    }
}

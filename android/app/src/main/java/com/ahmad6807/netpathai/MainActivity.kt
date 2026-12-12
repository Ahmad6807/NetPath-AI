package com.ahmad6807.netpathai

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * A thin full-screen shell around the live NetPath AI web app.
 *
 * The site is a pointer-driven canvas tool, so this activity adds only what a
 * browser tab gives: back navigation, an offline screen, and window insets that
 * keep the canvas clear of the system bars. Touch events pass straight through.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private lateinit var offlineView: View

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)

        val root = findViewById<View>(R.id.root)
        webView = findViewById(R.id.webview)
        offlineView = findViewById(R.id.offline)
        findViewById<View>(R.id.retry).setOnClickListener {
            showWebView()
            webView.reload()
        }

        applyInsets(root)
        brandSystemBars(root)
        configureWebView()

        val restored = savedInstanceState?.let { webView.restoreState(it) }
        if (restored == null) webView.loadUrl(SITE_URL)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    // ----------------------------------------------------------------- layout

    private fun applyInsets(root: View) {
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            insets
        }
    }

    /** White system bar icons on the brand orange that sits behind both bars. */
    private fun brandSystemBars(root: View) {
        val controller = WindowInsetsControllerCompat(window, root)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
        }
    }

    private fun showOffline() {
        offlineView.visibility = View.VISIBLE
        webView.visibility = View.INVISIBLE
    }

    private fun showWebView() {
        offlineView.visibility = View.GONE
        webView.visibility = View.VISIBLE
    }

    // ---------------------------------------------------------------- webview

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.page))
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            loadWithOverviewMode = true
            useWideViewPort = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            mediaPlaybackRequiresUserGesture = false
            // Respect the site's own viewport (it sets maximum-scale=1) and the
            // system font size through the page, not a WebView text zoom.
            textZoom = 100
            userAgentString = WebSettings.getDefaultUserAgent(this@MainActivity)
                .replace("; wv", "")
                .replace(" Version/4.0", "")
        }

        // A canvas tool: a long press must not open a context menu or start a
        // text selection. Returning true only consumes the long press, so drag
        // and pinch keep working normally.
        webView.isLongClickable = false
        webView.setOnLongClickListener { true }
        webView.isHapticFeedbackEnabled = false

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean = route(request.url)

            override fun onPageFinished(view: WebView, url: String) {
                if (url.startsWith("http")) showWebView()
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                if (request.isForMainFrame) showOffline()
            }
        }

        // The site has no downloads today; if one ever starts, hand it to the
        // system browser instead of trying to save it here.
        webView.setDownloadListener { url, _, _, _, _ ->
            if (url.startsWith("http")) openExternally(Uri.parse(url))
        }
    }

    /** Keeps the site inside the app and sends every other host to the browser. */
    private fun route(uri: Uri): Boolean = when (uri.scheme) {
        "http", "https" -> if (uri.host == SITE_HOST) {
            false
        } else {
            openExternally(uri)
            true
        }

        "about", "data", "blob", "javascript" -> false
        else -> {
            openExternally(uri)
            true
        }
    }

    private fun openExternally(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, getString(R.string.no_app_for_link), Toast.LENGTH_LONG).show()
        }
    }

    companion object {
        private const val SITE_URL = "https://netpath-ai.vercel.app/"
        private const val SITE_HOST = "netpath-ai.vercel.app"
    }
}

package com.apollo.choir;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "Apollo";
    private static final int APOLLO_OBSIDIAN_COLOR = Color.parseColor("#050506");
    public static final String PROD_SERVER_URL = "https://apollo.metaspexet.se";
    public static final String DEV_SERVER_URL = "https://192.168.1.218:3000";
    public static final String DEFAULT_SERVER_URL = BuildConfig.DEBUG ? DEV_SERVER_URL : PROD_SERVER_URL;

    private float safeTopDp = 0f;
    private float safeBottomDp = 0f;
    private float safeLeftDp = 0f;
    private float safeRightDp = 0f;
    private float imeBottomDp = 0f;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Force dark night mode before BridgeActivity applies its theme so Capacitor's SystemBars
        // plugin and Android window chrome never fall back to light-mode white strips (e.g. MIUI).
        AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_YES);
        registerPlugin(ApolloMediaPlugin.class);
        super.onCreate(savedInstanceState);
        // Override BridgeActivity's library theme with our obsidian theme
        setTheme(R.style.AppTheme_NoActionBar);
        configureEdgeToEdgeSystemBars();
    }

    @SuppressWarnings("deprecation")
    private void applyDarkEdgeToEdgeChrome() {
        Window window = getWindow();
        if (window == null) return;

        window.clearFlags(
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION
        );
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setBackgroundDrawable(new ColorDrawable(APOLLO_OBSIDIAN_COLOR));
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        View decorView = window.getDecorView();
        decorView.setBackgroundColor(APOLLO_OBSIDIAN_COLOR);
        decorView.setPadding(0, 0, 0, 0);

        // Clear legacy light-bar flags explicitly for MIUI / Android 11-13 devices
        int uiFlags = decorView.getSystemUiVisibility();
        uiFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            uiFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decorView.setSystemUiVisibility(uiFlags);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }
    }

    private void configureEdgeToEdgeSystemBars() {
        Window window = getWindow();
        if (window == null) return;

        applyDarkEdgeToEdgeChrome();

        final View decorView = window.getDecorView();
        final View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(APOLLO_OBSIDIAN_COLOR);
        }

        // Attach directly on decorView so nothing (including Capacitor SystemBars) can pad decorView
        ViewCompat.setOnApplyWindowInsetsListener(decorView, (view, windowInsets) -> {
            view.setPadding(0, 0, 0, 0);
            view.setBackgroundColor(APOLLO_OBSIDIAN_COLOR);

            Insets systemAndCutout = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());

            if (contentView != null) {
                // Keep the WebView full-screen even when the soft keyboard is open so bottom
                // navigation and the mini player stay anchored beneath the keyboard overlay.
                // Bottom sheets read --apollo-ime-bottom / apollo:ime-inset-change to lift themselves.
                contentView.setPadding(0, 0, 0, 0);
            }

            float density = Math.max(1f, getResources().getDisplayMetrics().density);
            safeTopDp = systemAndCutout.top / density;
            safeBottomDp = systemAndCutout.bottom / density;
            safeLeftDp = systemAndCutout.left / density;
            safeRightDp = systemAndCutout.right / density;
            imeBottomDp = imeVisible ? Math.max(0f, imeInsets.bottom / density) : 0f;

            if (this.bridge != null && this.bridge.getWebView() != null) {
                injectSafeAreaCssInsets(this.bridge.getWebView());
            }

            // Return zeroed system bar and IME insets instead of CONSUMED so Chromium keeps
            // dispatching inset updates without shrinking the WebView layout viewport for the keyboard.
            return new WindowInsetsCompat.Builder(windowInsets)
                .setInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime(),
                    Insets.NONE
                )
                .build();
        });

        decorView.post(() -> {
            applyDarkEdgeToEdgeChrome();
            ViewCompat.requestApplyInsets(decorView);
        });
    }

    private void injectSafeAreaCssInsets(WebView webView) {
        if (webView == null) return;
        final String js = String.format(
            Locale.US,
            "(function(){var r=document.documentElement;if(!r)return;" +
            "r.style.setProperty('--apollo-safe-top','%.2fpx');" +
            "r.style.setProperty('--apollo-safe-bottom','%.2fpx');" +
            "r.style.setProperty('--apollo-safe-left','%.2fpx');" +
            "r.style.setProperty('--apollo-safe-right','%.2fpx');" +
            "r.style.setProperty('--apollo-ime-bottom','%.2fpx');" +
            "var prev=window.__apolloImeBottomPx;" +
            "window.__apolloImeBottomPx=%.2f;" +
            "if(prev!==window.__apolloImeBottomPx){" +
            "window.dispatchEvent(new CustomEvent('apollo:ime-inset-change',{detail:{bottom:window.__apolloImeBottomPx}}));" +
            "}})();",
            safeTopDp,
            safeBottomDp,
            safeLeftDp,
            safeRightDp,
            imeBottomDp,
            imeBottomDp
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    public void onStart() {
        super.onStart();
        applyDarkEdgeToEdgeChrome();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(APOLLO_OBSIDIAN_COLOR);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                // Keep the WebView renderer/audio thread at important priority during background playback.
                webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
            }
            WebSettings settings = webView.getSettings();
            String ua = settings.getUserAgentString();
            String apolloToken = "ApolloAndroid/" + BuildConfig.VERSION_CODE;
            if (ua != null && !ua.contains("ApolloAndroid/")) {
                settings.setUserAgentString(ua + " " + apolloToken);
            }
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setJavaScriptEnabled(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);

            String currentUrl = webView.getUrl();
            if (DEFAULT_SERVER_URL != null && !DEFAULT_SERVER_URL.trim().isEmpty()) {
                if (currentUrl == null || !currentUrl.startsWith(DEFAULT_SERVER_URL.trim())) {
                    webView.loadUrl(DEFAULT_SERVER_URL.trim());
                }
            }

            webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                try {
                    android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
                    intent.setData(Uri.parse(url));
                    intent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    Log.e(TAG, "Download intent failed", e);
                }
            });

            webView.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    super.onPageCommitVisible(view, url);
                    injectSafeAreaCssInsets(view);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    injectSafeAreaCssInsets(view);
                    view.postDelayed(() -> injectSafeAreaCssInsets(view), 250);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request != null && request.getUrl() != null) {
                        Uri url = request.getUrl();
                        String scheme = url.getScheme();
                        String path = url.getPath();

                        // Allow downloading .apk files directly via Android download/installer intent
                        if (path != null && path.endsWith(".apk")) {
                            try {
                                android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
                                intent.setData(url);
                                intent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(intent);
                                return true;
                            } catch (Exception ignored) {}
                        }

                        // Keep all web navigation (including OIDC SSO redirects) inside the Apollo app!
                        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                            return false; // Load inside this WebView, never launch external Chrome
                        }
                        return bridge.launchIntent(url);
                    }
                    return false;
                }

                @Override
                public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                    // Automatically accept self-signed LAN / dev certificate
                    handler.proceed();
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    super.onReceivedError(view, request, error);
                    if (request != null && request.isForMainFrame()) {
                        String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                        // If dev server on local network is unreachable, automatically fallback to production
                        if (failingUrl.startsWith(DEV_SERVER_URL) && !failingUrl.startsWith(PROD_SERVER_URL)) {
                            Log.w(TAG, "Dev server unreachable, auto-routing to production: " + PROD_SERVER_URL);
                            runOnUiThread(() -> view.loadUrl(PROD_SERVER_URL));
                        }
                    }
                }
            });

            injectSafeAreaCssInsets(webView);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyDarkEdgeToEdgeChrome();
        Window window = getWindow();
        if (window != null) {
            ViewCompat.requestApplyInsets(window.getDecorView());
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyDarkEdgeToEdgeChrome();
        }
    }

    @Override
    public void onBackPressed() {
        if (this.bridge != null && this.bridge.getWebView() != null && this.bridge.getWebView().canGoBack()) {
            this.bridge.getWebView().goBack();
        } else {
            super.onBackPressed();
        }
    }
}

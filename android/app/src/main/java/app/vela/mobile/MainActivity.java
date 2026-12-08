package app.vela.mobile;

import android.annotation.SuppressLint;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.DownloadListener;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

/**
 * The WebView is the app shell, never a browser. Mirror `electron/navigation.ts`:
 * deny top-level navigation away from the packaged origin, cancel downloads,
 * disable popups and file access, and keep debugging available only in debug
 * builds.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VelaNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        registerBackNavigation();

        WebView webView = getBridge().getWebView();
        harden(webView);
    }

    /**
     * Android back belongs to the app, not the task switcher. The renderer gets
     * the first refusal: every open overlay (player, sheet, dialog) registers a
     * handler and closes itself. When nothing handles the press, WebView
     * history moves one route; only the launch route leaves the app.
     */
    private void registerBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBackPressed();
            }
        });
    }

    private void handleBackPressed() {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView == null) {
            finish();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return window.__velaHandleBack"
                        + "?window.__velaHandleBack()===true:false}catch(e){return false}})()",
                result -> {
                    if ("true".equals(result)) return;
                    if (webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        finish();
                    }
                }
        );
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void harden(WebView webView) {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.setBackgroundColor(0xFF08080A);
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                // Players hide fake download prompts behind real downloads.
                // Vela keeps playback inside its own surfaces.
            }
        });

        webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if ("https".equals(scheme) && "localhost".equals(host)) {
                    return false;
                }
                // Bridge-internal pages (plugin error pages) must load; every
                // external navigation is handled by `app:open-external` after a
                // user gesture, never by taking over the shell.
                if ("capacitor".equals(scheme)) return false;
                return true;
            }
        });
    }
}

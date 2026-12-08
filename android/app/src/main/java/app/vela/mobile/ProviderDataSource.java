package app.vela.mobile;

import android.net.Uri;

import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.TransferListener;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * Applies Vela's provider header rules per request.
 *
 * ExoPlayer fetches outside the renderer's fetch shim, so the rules are
 * resolved in TypeScript and passed down as data: the native side never names
 * a provider. The default map is the fallback; the first matching host/path
 * override wins, mirroring `providerHeadersFor`.
 */
@UnstableApi
final class ProviderDataSource implements HttpDataSource {

    static final class Rule {
        final String host;
        final String pathPrefix;
        final Map<String, String> headers;

        Rule(String host, String pathPrefix, Map<String, String> headers) {
            this.host = host;
            this.pathPrefix = pathPrefix;
            this.headers = Collections.unmodifiableMap(headers);
        }
    }

    static final class Factory implements DataSource.Factory {
        private final DefaultHttpDataSource.Factory base;
        private final Map<String, String> defaultHeaders;
        private final List<Rule> rules;

        Factory(
                DefaultHttpDataSource.Factory base,
                Map<String, String> defaultHeaders,
                List<Rule> rules
        ) {
            this.base = base;
            this.defaultHeaders = Collections.unmodifiableMap(defaultHeaders);
            this.rules = Collections.unmodifiableList(rules);
        }

        @Override
        public DataSource createDataSource() {
            return new ProviderDataSource(base.createDataSource(), defaultHeaders, rules);
        }
    }

    private final DefaultHttpDataSource delegate;
    private final Map<String, String> defaultHeaders;
    private final List<Rule> rules;

    private ProviderDataSource(
            DefaultHttpDataSource delegate,
            Map<String, String> defaultHeaders,
            List<Rule> rules
    ) {
        this.delegate = delegate;
        this.defaultHeaders = defaultHeaders;
        this.rules = rules;
    }

    private Map<String, String> headersFor(Uri uri) {
        String host = uri.getHost();
        String path = uri.getPath();
        if (host != null) {
            for (Rule rule : rules) {
                if (!hostMatches(host, rule.host)) continue;
                if (rule.pathPrefix != null
                        && (path == null || !path.startsWith(rule.pathPrefix))) {
                    continue;
                }
                return rule.headers;
            }
        }
        return defaultHeaders;
    }

    private static boolean hostMatches(String host, String allowed) {
        return host.equals(allowed) || host.endsWith("." + allowed);
    }

    @Override
    public long open(DataSpec dataSpec) throws HttpDataSourceException {
        delegate.clearAllRequestProperties();
        for (Map.Entry<String, String> header : headersFor(dataSpec.uri).entrySet()) {
            delegate.setRequestProperty(header.getKey(), header.getValue());
        }
        return delegate.open(dataSpec);
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws HttpDataSourceException {
        return delegate.read(buffer, offset, length);
    }

    @Override
    public void close() throws HttpDataSourceException {
        delegate.close();
    }

    @Override
    public void addTransferListener(TransferListener transferListener) {
        delegate.addTransferListener(transferListener);
    }

    @Override
    public Uri getUri() {
        return delegate.getUri();
    }

    @Override
    public int getResponseCode() {
        return delegate.getResponseCode();
    }

    @Override
    public Map<String, java.util.List<String>> getResponseHeaders() {
        return delegate.getResponseHeaders();
    }

    @Override
    public void setRequestProperty(String name, String value) {
        delegate.setRequestProperty(name, value);
    }

    @Override
    public void clearRequestProperty(String name) {
        delegate.clearRequestProperty(name);
    }

    @Override
    public void clearAllRequestProperties() {
        delegate.clearAllRequestProperties();
    }
}

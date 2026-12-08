package app.vela.mobile;

import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackGroup;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.text.Cue;
import androidx.media3.common.text.CueGroup;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.dash.DashMediaSource;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/**
 * Owns the ExoPlayer instance and the TextureView that renders beneath the
 * WebView. The React chrome stays in the WebView and talks to this class
 * through the VelaNative plugin.
 *
 * The WebView is made transparent while a stream is open so the native surface
 * shows through; closing restores its original opaque background. All methods
 * must run on the main thread.
 */
@UnstableApi
final class VelaPlayer implements Player.Listener {

    interface EventSink {
        void emit(JSObject event);
    }

    private static final int FALLBACK_WEBVIEW_COLOR = 0xFF08080A;
    private static final long PLAYING_TICK_MS = 250;
    private static final long PAUSED_TICK_MS = 1000;

    private final Context context;
    private final WebView webView;
    private final EventSink sink;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final int webViewBackground;

    private PlayerView view;
    private ExoPlayer player;
    private int videoHeight = 0;
    /** Pinned video height, or null while ExoPlayer's ABR is in charge. */
    private Integer selectedQualityHeight = null;
    /** Renderer preference: fit, fill (stretch) or zoom (crop). */
    private String displayMode = "fit";

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (player == null) return;
            emitPosition();
            handler.postDelayed(this, player.isPlaying() ? PLAYING_TICK_MS : PAUSED_TICK_MS);
        }
    };

    VelaPlayer(Context context, WebView webView, EventSink sink) {
        this.context = context;
        this.webView = webView;
        this.sink = sink;
        int background = webView.getSolidColor();
        this.webViewBackground = background == 0 ? FALLBACK_WEBVIEW_COLOR : background;
    }

    void open(
            String stream,
            String format,
            double startAtSeconds,
            boolean autoplay,
            Map<String, String> headers,
            List<ProviderDataSource.Rule> headerRules
    ) {
        requireMainThread();
        ensureView();
        releasePlayer();

        Map<String, String> requestHeaders = new HashMap<>();
        for (Map.Entry<String, String> header : headers.entrySet()) {
            String name = header.getKey();
            String value = header.getValue();
            if (name == null || value == null || isRestrictedHeader(name)) continue;
            requestHeaders.put(name, value);
        }
        if (!hasHeader(requestHeaders, "User-Agent")) {
            requestHeaders.put("User-Agent", WebSettings.getDefaultUserAgent(context));
        }

        DefaultHttpDataSource.Factory base = new DefaultHttpDataSource.Factory()
                .setUserAgent(WebSettings.getDefaultUserAgent(context))
                .setConnectTimeoutMs(15_000)
                .setReadTimeoutMs(30_000)
                .setAllowCrossProtocolRedirects(true);
        ProviderDataSource.Factory http =
                new ProviderDataSource.Factory(base, requestHeaders, headerRules);

        Uri uri = Uri.parse(stream);
        String normalized = format == null ? "" : format.toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase(Locale.ROOT);
        MediaSource source;
        if (normalized.equals("dash") || path.endsWith(".mpd")) {
            source = new DashMediaSource.Factory(http).createMediaSource(MediaItem.fromUri(uri));
        } else if (normalized.equals("hls") || path.endsWith(".m3u8")) {
            source = new HlsMediaSource.Factory(http).createMediaSource(MediaItem.fromUri(uri));
        } else {
            source = new ProgressiveMediaSource.Factory(http)
                    .createMediaSource(MediaItem.fromUri(uri));
        }

        ExoPlayer created = new ExoPlayer.Builder(context).build();
        created.setAudioAttributes(
                new AudioAttributes.Builder()
                        .setUsage(C.USAGE_MEDIA)
                        .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                        .build(),
                true
        );
        // The React subtitle controller owns the visible track. Start with the
        // engine's text renderer disabled so a device-level "captions on"
        // preference cannot paint a second, unstyled subtitle layer.
        created.setTrackSelectionParameters(
                created.getTrackSelectionParameters()
                        .buildUpon()
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                        .build()
        );
        created.addListener(this);
        created.setMediaSource(source);
        long startAtMs = Math.max(0, Math.round(startAtSeconds * 1000));
        if (startAtMs > 0) created.seekTo(startAtMs);
        created.setPlayWhenReady(autoplay);
        created.prepare();

        player = created;
        videoHeight = 0;
        selectedQualityHeight = null;
        view.setPlayer(created);
        view.setVisibility(View.VISIBLE);
        webView.setBackgroundColor(Color.TRANSPARENT);

        handler.removeCallbacks(ticker);
        handler.post(ticker);
    }

    void close() {
        requireMainThread();
        releasePlayer();
        if (view != null) {
            view.setPlayer(null);
            view.setVisibility(View.GONE);
        }
        webView.setBackgroundColor(webViewBackground);
    }

    void play() {
        requireMainThread();
        if (player != null) player.play();
        emitPosition();
    }

    void pause() {
        requireMainThread();
        if (player != null) player.pause();
        emitPosition();
    }

    void seekTo(double seconds) {
        requireMainThread();
        if (player == null) return;
        player.seekTo(Math.max(0, Math.round(seconds * 1000)));
        emitPosition();
    }

    void setVolume(double volume, boolean muted) {
        requireMainThread();
        if (player == null) return;
        player.setVolume(muted ? 0f : (float) Math.min(1, Math.max(0, volume)));
    }

    void setRate(double rate) {
        requireMainThread();
        if (player == null) return;
        player.setPlaybackSpeed((float) Math.min(4, Math.max(0.25, rate)));
    }

    /** `fit` letterboxes, `fill` stretches, `zoom` fills and crops. */
    void setDisplayMode(String mode) {
        requireMainThread();
        displayMode = mode == null ? "fit" : mode;
        if (view != null) view.setResizeMode(resizeMode(displayMode));
    }

    /** `null` returns video to adaptive selection; a height pins the best rung. */
    void setQuality(Integer height) {
        requireMainThread();
        if (player == null) return;
        TrackSelectionParameters.Builder builder =
                player.getTrackSelectionParameters().buildUpon();
        if (height == null) {
            selectedQualityHeight = null;
            builder.clearOverridesOfType(C.TRACK_TYPE_VIDEO);
        } else {
            TrackSelectionOverride override = videoOverrideForHeight(height);
            if (override == null) {
                selectedQualityHeight = null;
                builder.clearOverridesOfType(C.TRACK_TYPE_VIDEO);
            } else {
                selectedQualityHeight = height;
                builder.setOverrideForType(override);
            }
        }
        player.setTrackSelectionParameters(builder.build());
        emitLevels();
        emitTracks();
    }

    /** `null` is only used when the player is torn down; audio never turns off. */
    void setAudioTrack(String trackId) {
        requireMainThread();
        if (player == null) return;
        TrackSelectionParameters.Builder builder =
                player.getTrackSelectionParameters().buildUpon();
        TrackSelectionOverride override =
                trackId == null ? null : overrideForId(C.TRACK_TYPE_AUDIO, trackId);
        if (override == null) builder.clearOverridesOfType(C.TRACK_TYPE_AUDIO);
        else builder.setOverrideForType(override);
        player.setTrackSelectionParameters(builder.build());
        emitTracks();
    }

    /** `null` disables embedded text; otherwise the engine renders that track. */
    void setTextTrack(String trackId) {
        requireMainThread();
        if (player == null) return;
        TrackSelectionParameters.Builder builder =
                player.getTrackSelectionParameters().buildUpon();
        TrackSelectionOverride override =
                trackId == null ? null : overrideForId(C.TRACK_TYPE_TEXT, trackId);
        builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, trackId == null || override == null);
        if (override == null) {
            builder.clearOverridesOfType(C.TRACK_TYPE_TEXT);
            emitCues(player.getCurrentPosition() * 1000, "");
        } else {
            builder.setOverrideForType(override);
        }
        player.setTrackSelectionParameters(builder.build());
        emitTracks();
    }

    private TrackSelectionOverride videoOverrideForHeight(int height) {
        TrackSelectionOverride best = null;
        int bestBitrate = -1;
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            for (int index = 0; index < group.length; index += 1) {
                if (!group.isTrackSupported(index)) continue;
                Format format = group.getTrackFormat(index);
                if (format.height != height) continue;
                int bitrate = format.averageBitrate > 0 ? format.averageBitrate : format.bitrate;
                if (bitrate > bestBitrate) {
                    bestBitrate = bitrate;
                    best = new TrackSelectionOverride(group.getMediaTrackGroup(), index);
                }
            }
        }
        return best;
    }

    /**
     * Track ids are `type:group:track` against the current `Tracks` snapshot.
     * ExoPlayer has no stable ids, so the snapshot index is the id; a track
     * event re-emits the list whenever the engine repopulates it.
     */
    private TrackSelectionOverride overrideForId(int type, String trackId) {
        String[] parts = trackId.split(":");
        if (parts.length != 3) return null;
        int groupIndex;
        int trackIndex;
        try {
            groupIndex = Integer.parseInt(parts[1]);
            trackIndex = Integer.parseInt(parts[2]);
        } catch (NumberFormatException error) {
            return null;
        }
        List<Tracks.Group> groups = player.getCurrentTracks().getGroups();
        if (groupIndex < 0 || groupIndex >= groups.size()) return null;
        Tracks.Group group = groups.get(groupIndex);
        if (group.getType() != type) return null;
        if (trackIndex < 0 || trackIndex >= group.length) return null;
        return new TrackSelectionOverride(group.getMediaTrackGroup(), trackIndex);
    }

    private void emitTracks() {
        if (player == null) return;
        JSArray audio = new JSArray();
        JSArray subtitles = new JSArray();
        List<Tracks.Group> groups = player.getCurrentTracks().getGroups();
        for (int groupIndex = 0; groupIndex < groups.size(); groupIndex += 1) {
            Tracks.Group group = groups.get(groupIndex);
            int type = group.getType();
            if (type != C.TRACK_TYPE_AUDIO && type != C.TRACK_TYPE_TEXT) continue;
            for (int trackIndex = 0; trackIndex < group.length; trackIndex += 1) {
                if (!group.isTrackSupported(trackIndex)) continue;
                Format format = group.getTrackFormat(trackIndex);
                if (type == C.TRACK_TYPE_TEXT && !MimeTypes.isText(format.sampleMimeType)) {
                    // Image-based subtitles (PGS) have no text for the overlay.
                    continue;
                }
                JSObject track = new JSObject();
                track.put("id", trackId(type, groupIndex, trackIndex));
                track.put("label", trackLabel(format, type, trackIndex));
                track.put("language", format.language == null ? JSONObject.NULL : format.language);
                track.put("selected", group.isTrackSelected(trackIndex));
                track.put(
                        "forced",
                        (format.selectionFlags & C.SELECTION_FLAG_FORCED) != 0
                );
                if (type == C.TRACK_TYPE_AUDIO) audio.put(track);
                else subtitles.put(track);
            }
        }

        JSObject event = new JSObject();
        event.put("type", "tracks");
        event.put("audio", audio);
        event.put("subtitles", subtitles);
        sink.emit(event);
    }

    private void emitLevels() {
        if (player == null) return;
        // Height is the UI identity: rungs with the same resolution are one
        // choice, and picking one pins its best bitrate.
        TreeMap<Integer, Integer> byHeight = new TreeMap<>();
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            for (int index = 0; index < group.length; index += 1) {
                if (!group.isTrackSupported(index)) continue;
                Format format = group.getTrackFormat(index);
                if (format.height <= 0) continue;
                int bitrate = format.averageBitrate > 0 ? format.averageBitrate : format.bitrate;
                Integer current = byHeight.get(format.height);
                if (current == null || bitrate > current) {
                    byHeight.put(format.height, Math.max(0, bitrate));
                }
            }
        }

        JSArray levels = new JSArray();
        for (Map.Entry<Integer, Integer> entry : byHeight.descendingMap().entrySet()) {
            JSObject level = new JSObject();
            level.put("height", entry.getKey());
            level.put("bitrate", entry.getValue() > 0 ? entry.getValue() : JSONObject.NULL);
            levels.put(level);
        }

        JSObject event = new JSObject();
        event.put("type", "levels");
        event.put("levels", levels);
        event.put(
                "selectedHeight",
                selectedQualityHeight == null ? JSONObject.NULL : selectedQualityHeight
        );
        sink.emit(event);
    }

    private void emitCues(long presentationTimeUs, String text) {
        JSObject event = new JSObject();
        event.put("type", "cues");
        event.put("presentationTimeSeconds", presentationTimeUs / 1_000_000.0);
        event.put("text", text);
        sink.emit(event);
    }

    private static String trackId(int type, int groupIndex, int trackIndex) {
        return (type == C.TRACK_TYPE_AUDIO ? "audio" : "text")
                + ":" + groupIndex + ":" + trackIndex;
    }

    private static String trackLabel(Format format, int type, int trackIndex) {
        String base;
        if (format.label != null && !format.label.isEmpty()) {
            base = format.label;
        } else {
            String language = format.language;
            if (language != null && !language.isEmpty() && !"und".equals(language)) {
                String display = Locale.forLanguageTag(language).getDisplayLanguage(Locale.ENGLISH);
                base = display.isEmpty() ? language.toUpperCase(Locale.ROOT) : display;
            } else {
                String fallback = type == C.TRACK_TYPE_AUDIO ? "Audio" : "Subtitles";
                base = trackIndex > 0 ? fallback + " " + (trackIndex + 1) : fallback;
            }
        }

        if (type == C.TRACK_TYPE_AUDIO) {
            String channels = channelLabel(format.channelCount);
            String codec = codecLabel(format.sampleMimeType);
            if (!channels.isEmpty()) base += " · " + channels;
            if (!codec.isEmpty()) base += " " + codec;
        } else if (isClosedCaption(format.sampleMimeType)) {
            // A WebVTT rendition and its CEA-608 twin share the same language;
            // the suffix is what tells them apart in the picker.
            base += " (CC)";
        }
        return base;
    }

    private static String channelLabel(int channelCount) {
        switch (channelCount) {
            case 1:
                return "Mono";
            case 2:
                return "Stereo";
            case 6:
                return "5.1";
            case 8:
                return "7.1";
            default:
                return channelCount > 2 ? channelCount + "ch" : "";
        }
    }

    private static String codecLabel(String mimeType) {
        if (mimeType == null) return "";
        String mime = mimeType.toLowerCase(Locale.ROOT);
        if (mime.contains("eac3") || mime.contains("ec-3")) return "E-AC-3";
        if (mime.contains("ac3") || mime.contains("ac-3")) return "AC-3";
        if (mime.contains("mp4a") || mime.contains("aac")) return "AAC";
        if (mime.contains("opus")) return "Opus";
        if (mime.contains("flac")) return "FLAC";
        if (mime.contains("truehd")) return "TrueHD";
        if (mime.contains("dts")) return "DTS";
        return "";
    }

    private static boolean isClosedCaption(String mimeType) {
        if (mimeType == null) return false;
        String mime = mimeType.toLowerCase(Locale.ROOT);
        return mime.contains("cea-608") || mime.contains("cea-708");
    }

    /** Pauses without releasing; the activity calls this when it leaves the foreground. */
    void pauseIfPlaying() {
        requireMainThread();
        if (player != null && player.isPlaying()) player.pause();
    }

    void release() {
        requireMainThread();
        handler.removeCallbacks(ticker);
        releasePlayer();
        if (view != null) {
            view.setPlayer(null);
            ViewGroup parent = view.getParent() instanceof ViewGroup
                    ? (ViewGroup) view.getParent()
                    : null;
            if (parent != null) parent.removeView(view);
            view = null;
        }
        webView.setBackgroundColor(webViewBackground);
    }

    private void ensureView() {
        if (view != null) return;
        ViewGroup parent = webView.getParent() instanceof ViewGroup
                ? (ViewGroup) webView.getParent()
                : null;
        if (parent == null) throw new IllegalStateException("The WebView has no container");
        PlayerView inflated = (PlayerView) LayoutInflater.from(context)
                .inflate(R.layout.vela_player_view, parent, false);
        inflated.setVisibility(View.GONE);
        inflated.setResizeMode(resizeMode(displayMode));
        // ExoPlayer's text renderer still emits cues to this listener; the
        // React overlay paints them with the user's styling and offset.
        SubtitleView subtitleView = inflated.getSubtitleView();
        if (subtitleView != null) subtitleView.setVisibility(View.GONE);
        parent.addView(inflated, 0);
        view = inflated;
    }

    private void releasePlayer() {
        handler.removeCallbacks(ticker);
        if (player == null) return;
        player.removeListener(this);
        player.stop();
        player.release();
        player = null;
        videoHeight = 0;
        selectedQualityHeight = null;
    }

    private void emitPosition() {
        if (player == null) return;
        long duration = player.getDuration();
        if (duration == C.TIME_UNSET) duration = 0;
        JSObject event = new JSObject();
        event.put("type", "position");
        event.put("positionSeconds", player.getCurrentPosition() / 1000.0);
        event.put("durationSeconds", duration / 1000.0);
        event.put("playing", player.isPlaying());
        event.put("playWhenReady", player.getPlayWhenReady());
        event.put("bufferedEndSeconds", Math.max(0, player.getBufferedPosition()) / 1000.0);
        event.put("videoHeight", videoHeight > 0 ? videoHeight : JSONObject.NULL);
        sink.emit(event);
    }

    private static boolean hasHeader(Map<String, String> headers, String name) {
        for (String key : headers.keySet()) {
            if (key.equalsIgnoreCase(name)) return true;
        }
        return false;
    }

    private static boolean isRestrictedHeader(String key) {
        String lower = key.toLowerCase(Locale.ROOT);
        return lower.equals("host")
                || lower.equals("connection")
                || lower.equals("content-length")
                || lower.equals("transfer-encoding")
                || lower.equals("upgrade");
    }

    private static int resizeMode(String mode) {
        if ("fill".equals(mode)) return AspectRatioFrameLayout.RESIZE_MODE_FILL;
        if ("zoom".equals(mode)) return AspectRatioFrameLayout.RESIZE_MODE_ZOOM;
        return AspectRatioFrameLayout.RESIZE_MODE_FIT;
    }

    private static void requireMainThread() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            throw new IllegalStateException("VelaPlayer must be used on the main thread");
        }
    }

    // ---------------------------------------------------------------------
    // Player.Listener
    // ---------------------------------------------------------------------

    @Override
    public void onPlaybackStateChanged(int state) {
        if (state == Player.STATE_ENDED) {
            JSObject event = new JSObject();
            event.put("type", "ended");
            event.put("positionSeconds", player == null ? 0 : player.getCurrentPosition() / 1000.0);
            sink.emit(event);
            handler.removeCallbacks(ticker);
            return;
        }
        if (state == Player.STATE_READY) {
            emitTracks();
            emitLevels();
        }
        emitPosition();
    }

    @Override
    public void onTracksChanged(Tracks tracks) {
        emitTracks();
        emitLevels();
    }

    @Override
    public void onCues(CueGroup cueGroup) {
        StringBuilder text = new StringBuilder();
        for (Cue cue : cueGroup.cues) {
            CharSequence content = cue.text;
            if (content == null) continue;
            String line = content.toString().trim();
            if (line.isEmpty()) continue;
            if (text.length() > 0) text.append('\n');
            text.append(line);
        }
        emitCues(cueGroup.presentationTimeUs, text.toString());
    }

    @Override
    public void onIsPlayingChanged(boolean isPlaying) {
        handler.removeCallbacks(ticker);
        if (player != null) handler.post(ticker);
    }

    @Override
    public void onVideoSizeChanged(VideoSize size) {
        videoHeight = size.height;
        emitPosition();
    }

    @Override
    public void onPlayerError(PlaybackException error) {
        JSObject event = new JSObject();
        event.put("type", "error");
        String message = error.getMessage();
        event.put("message", message == null ? error.getErrorCodeName() : message);
        event.put("positionSeconds", player == null ? 0 : player.getCurrentPosition() / 1000.0);
        sink.emit(event);
        handler.removeCallbacks(ticker);
    }
}

import AVFoundation
import CoreMedia
import Foundation
import UIKit
import WebKit

/**
 * Hosts an AVPlayerLayer as its own backing layer so it tracks the host view's
 * bounds automatically as the container resizes (rotation, split view).
 */
private final class VelaPlayerLayerView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }

    var playerLayer: AVPlayerLayer {
        layer as! AVPlayerLayer
    }
}

/**
 * The iOS native playback engine behind the VelaNative plugin.
 *
 * Every public method must be called on the main thread. Player state and the
 * video surface live here; the React chrome stays above the transparent
 * WKWebView and talks to this class through the plugin, receiving JSON-safe
 * dictionaries through `emit` (always invoked on the main thread).
 *
 * Streams are fetched through VelaResourceLoader on a private custom scheme so
 * provider headers and rewritten HLS playlists reach AVFoundation. All events
 * match NativePlayerEvent in src/lib/playback/native-player-types.ts.
 */
final class VelaPlayer: NSObject {
    private let playerContainer: UIView
    private let webView: WKWebView
    private let emit: ([String: Any]) -> Void

    private let layerHost = VelaPlayerLayerView()

    private var player: AVPlayer?
    private var item: AVPlayerItem?
    private var asset: AVURLAsset?
    private var loader: VelaResourceLoader?
    private var legibleOutput: AVPlayerItemLegibleOutput?

    private var timeObserverToken: Any?
    private var statusObservation: NSKeyValueObservation?
    private var timeControlObservation: NSKeyValueObservation?
    private var presentationSizeObservation: NSKeyValueObservation?
    private var notificationTokens: [NSObjectProtocol] = []

    private var audioGroup: AVMediaSelectionGroup?
    private var legibleGroup: AVMediaSelectionGroup?
    private var audioOptions: [AVMediaSelectionOption] = []
    private var subtitleOptions: [AVMediaSelectionOption] = []
    private var audioSelectionRequested = false
    private var requestedAudioTrackId: String?
    private var subtitleSelectionRequested = false
    private var requestedSubtitleTrackId: String?
    private var legibleSelectionApplied = false

    private var levels: [VelaLevel] = []
    private var pinnedHeight: Int?

    private var displayMode = "fit"
    private var volume: Double = 1
    private var muted = false
    private var rate: Double = 1

    /// Bumped whenever a session is torn down; async work checks it before applying.
    private var generation = 0
    /// Latest explicit play/pause intent, used to resolve an open-time seek race.
    private var playIntentOverride: Bool?
    private var didEmitFailure = false

    private var webViewAppearanceCaptured = false
    private var originalWebViewOpaque = true
    private var originalWebViewBackground: UIColor?
    private var originalScrollBackground: UIColor?

    init(playerContainer: UIView, webView: WKWebView, emit: @escaping ([String: Any]) -> Void) {
        dispatchPrecondition(condition: .onQueue(.main))
        self.playerContainer = playerContainer
        self.webView = webView
        self.emit = emit
        super.init()

        layerHost.frame = playerContainer.bounds
        layerHost.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        layerHost.backgroundColor = .black
        layerHost.isUserInteractionEnabled = false
        layerHost.isHidden = true
        layerHost.playerLayer.videoGravity = VelaPlayer.videoGravity(for: displayMode)
        playerContainer.insertSubview(layerHost, at: 0)
    }

    deinit {
        let tokens = notificationTokens
        let status = statusObservation
        let timeControl = timeControlObservation
        let presentationSize = presentationSizeObservation
        let output = legibleOutput
        let loader = self.loader
        let asset = self.asset
        let player = self.player
        let timeToken = timeObserverToken
        let host = layerHost
        let cleanup = {
            for token in tokens {
                NotificationCenter.default.removeObserver(token)
            }
            status?.invalidate()
            timeControl?.invalidate()
            presentationSize?.invalidate()
            output?.setDelegate(nil, queue: nil)
            if let timeToken = timeToken {
                player?.removeTimeObserver(timeToken)
            }
            loader?.cancelAll()
            asset?.resourceLoader.setDelegate(nil, queue: nil)
            player?.pause()
            player?.replaceCurrentItem(with: nil)
            host.playerLayer.player = nil
            host.removeFromSuperview()
            try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        }
        if Thread.isMainThread {
            restoreWebViewAppearance()
            cleanup()
        } else {
            DispatchQueue.main.async {
                cleanup()
            }
        }
    }

    // MARK: - Session lifecycle

    func open(
        stream: String,
        format: String,
        startAtSeconds: Double,
        autoplay: Bool,
        headers: [String: String],
        headerRules: [ProviderHeaderRule]
    ) throws {
        dispatchPrecondition(condition: .onQueue(.main))

        guard stream.lowercased().hasPrefix("https://"),
              let originalURL = URL(string: stream),
              originalURL.scheme?.lowercased() == "https",
              let host = originalURL.host,
              !host.isEmpty else {
            throw VelaPlayer.playerError("Only HTTPS streams are supported")
        }
        if format.lowercased() == "dash" || originalURL.pathExtension.lowercased() == "mpd" {
            throw VelaPlayer.playerError("DASH playback is not supported")
        }
        let treatsAsHLS = format.lowercased() == "hls"
            || originalURL.pathExtension.lowercased() == "m3u8"
        VelaDebugLog.log("player open fmt=\(format.lowercased()) hls=\(treatsAsHLS)")
        let remainder = stream.dropFirst("https://".count)
        guard let customURL = URL(string: "\(VelaResourceLoader.scheme)://\(remainder)") else {
            throw VelaPlayer.playerError("Invalid stream URL")
        }

        // Tear down any existing session but keep the surface/WebView in their
        // transparent state so a replace does not flicker.
        teardownSession(restoreWebView: false, deactivateAudio: false, hideSurface: false)
        let sessionGeneration = generation

        let loader = VelaResourceLoader(
            defaultHeaders: VelaPlayer.sanitizedHeaders(headers),
            rules: headerRules,
            isHLS: treatsAsHLS
        )
        self.loader = loader
        loader.onLevels = { [weak self] newLevels in
            guard let self = self else { return }
            self.runOnMain { [weak self] in
                self?.handleLevels(newLevels, generation: sessionGeneration)
            }
        }

        let asset = AVURLAsset(url: customURL)
        self.asset = asset
        asset.resourceLoader.setDelegate(loader, queue: loader.delegateQueue)

        let item = AVPlayerItem(asset: asset)
        self.item = item

        // Suppress AVPlayer's own subtitle rendering; the React overlay paints
        // cues from the `cues` events emitted by the legible output delegate.
        let legibleOutput = AVPlayerItemLegibleOutput(mediaSubtypesForNativeRepresentation: [])
        legibleOutput.suppressesPlayerRendering = true
        legibleOutput.setDelegate(self, queue: .main)
        item.add(legibleOutput)
        self.legibleOutput = legibleOutput

        let player = AVPlayer()
        self.player = player
        player.automaticallyWaitsToMinimizeStalling = true
        player.actionAtItemEnd = .pause
        // Keep AVPlayer's automatic criteria for audio so alternate-language HLS
        // renditions still pick a sensible default. Explicit `select` calls
        // (audio choices, and selecting nil for the legible group when it loads)
        // opt that group out of automatic selection without disabling defaults
        // for the other group.
        player.appliesMediaSelectionCriteriaAutomatically = true

        setupAudioSession()
        setupSurface(for: player)
        applyVolume()
        // Set the starting rate through defaultRate only; assigning `rate` would
        // begin playback before the item is even attached.
        player.defaultRate = Float(clampedRate)

        setupObservers(player: player, item: item, generation: sessionGeneration)
        setupTimeObserver(player: player)
        setupNotificationObservers(item: item)

        player.replaceCurrentItem(with: item)
        applyQualityCap()
        loadTrackGroups(asset: asset, item: item, generation: sessionGeneration)

        if startAtSeconds > 0 {
            let target = CMTime(seconds: max(0, startAtSeconds), preferredTimescale: 600)
            player.seek(to: target, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self, weak player] _ in
                guard let self = self, let activePlayer = player else { return }
                self.runOnMain { [weak self, weak activePlayer] in
                    guard let self = self, let activePlayer = activePlayer, self.player === activePlayer else { return }
                    let shouldPlay = self.playIntentOverride ?? autoplay
                    if shouldPlay {
                        self.play()
                    } else {
                        activePlayer.pause()
                        self.emitPosition()
                    }
                }
            }
        } else if autoplay {
            player.play()
            emitPosition()
        } else {
            player.pause()
            emitPosition()
        }
    }

    func close() {
        dispatchPrecondition(condition: .onQueue(.main))
        teardownSession(restoreWebView: true, deactivateAudio: true, hideSurface: true)
    }

    func release() {
        dispatchPrecondition(condition: .onQueue(.main))
        teardownSession(restoreWebView: true, deactivateAudio: true, hideSurface: true)
        layerHost.removeFromSuperview()
    }

    private func teardownSession(restoreWebView: Bool, deactivateAudio: Bool, hideSurface: Bool) {
        generation += 1
        playIntentOverride = nil

        if let token = timeObserverToken, let player = player {
            player.removeTimeObserver(token)
        }
        timeObserverToken = nil

        statusObservation?.invalidate()
        statusObservation = nil
        timeControlObservation?.invalidate()
        timeControlObservation = nil
        presentationSizeObservation?.invalidate()
        presentationSizeObservation = nil

        for token in notificationTokens {
            NotificationCenter.default.removeObserver(token)
        }
        notificationTokens.removeAll()

        legibleOutput?.setDelegate(nil, queue: nil)
        if let item = item, let output = legibleOutput {
            item.remove(output)
        }
        legibleOutput = nil

        player?.pause()
        player?.replaceCurrentItem(with: nil)
        layerHost.playerLayer.player = nil
        loader?.cancelAll()
        asset?.resourceLoader.setDelegate(nil, queue: nil)

        player = nil
        item = nil
        asset = nil
        loader = nil

        audioGroup = nil
        legibleGroup = nil
        audioOptions = []
        subtitleOptions = []
        audioSelectionRequested = false
        requestedAudioTrackId = nil
        subtitleSelectionRequested = false
        requestedSubtitleTrackId = nil
        legibleSelectionApplied = false
        levels = []
        pinnedHeight = nil
        didEmitFailure = false

        if hideSurface {
            playerContainer.isHidden = true
            layerHost.isHidden = true
        }
        if restoreWebView {
            restoreWebViewAppearance()
        }
        if deactivateAudio {
            try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        }
    }

    // MARK: - Commands

    func play() {
        dispatchPrecondition(condition: .onQueue(.main))
        playIntentOverride = true
        guard let player = player else { return }
        player.defaultRate = Float(clampedRate)
        player.play()
        emitPosition()
    }

    func pause() {
        dispatchPrecondition(condition: .onQueue(.main))
        playIntentOverride = false
        guard let player = player else { return }
        player.pause()
        emitPosition()
    }

    func seek(to seconds: Double) {
        dispatchPrecondition(condition: .onQueue(.main))
        guard let player = player else { return }
        let target = CMTime(seconds: max(0, seconds), preferredTimescale: 600)
        player.seek(to: target, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self, weak player] _ in
            guard let self = self, let activePlayer = player else { return }
            self.runOnMain { [weak self, weak activePlayer] in
                guard let self = self, let activePlayer = activePlayer, self.player === activePlayer else { return }
                self.emitPosition()
            }
        }
        emitPosition()
    }

    func setVolume(volume: Double, muted: Bool) {
        dispatchPrecondition(condition: .onQueue(.main))
        self.volume = volume
        self.muted = muted
        applyVolume()
    }

    func setRate(_ rate: Double) {
        dispatchPrecondition(condition: .onQueue(.main))
        self.rate = min(4, max(0.25, rate))
        applyRate()
    }

    func setQuality(height: Int?) {
        dispatchPrecondition(condition: .onQueue(.main))
        pinnedHeight = height
        applyQualityCap()
        emitLevels()
    }

    func setDisplayMode(_ mode: String) {
        dispatchPrecondition(condition: .onQueue(.main))
        displayMode = mode
        layerHost.playerLayer.videoGravity = VelaPlayer.videoGravity(for: mode)
    }

    func setAudio(trackId: String?) {
        dispatchPrecondition(condition: .onQueue(.main))
        audioSelectionRequested = true
        requestedAudioTrackId = trackId
        applyAudioSelection(trackId)
        emitTracks()
    }

    func setSubtitle(trackId: String?) {
        dispatchPrecondition(condition: .onQueue(.main))
        subtitleSelectionRequested = true
        requestedSubtitleTrackId = trackId
        let selected = applySubtitleSelection(trackId)
        if selected == nil {
            sendCue(at: currentPositionSeconds(), text: "")
        }
        emitTracks()
    }

    func pauseIfPlaying() {
        dispatchPrecondition(condition: .onQueue(.main))
        playIntentOverride = false
        guard let player = player, player.timeControlStatus == .playing else { return }
        player.pause()
        emitPosition()
    }

    // MARK: - Setup helpers

    private static func playerError(_ message: String) -> NSError {
        NSError(
            domain: "VelaPlayer",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: message]
        )
    }

    private static func sanitizedHeaders(_ headers: [String: String]) -> [String: String] {
        var result: [String: String] = [:]
        for (name, value) in headers {
            switch name.lowercased() {
            case "host", "connection", "content-length", "transfer-encoding", "upgrade":
                continue
            default:
                result[name] = value
            }
        }
        return result
    }

    private static func videoGravity(for mode: String) -> AVLayerVideoGravity {
        switch mode {
        case "fill":
            return .resize
        case "zoom":
            return .resizeAspectFill
        default:
            return .resizeAspect
        }
    }

    private var clampedRate: Double {
        min(4, max(0.25, rate))
    }

    private func setupAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback, options: [])
        try? session.setActive(true)
    }

    private func setupSurface(for player: AVPlayer) {
        captureWebViewAppearanceIfNeeded()
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear

        if layerHost.superview == nil {
            playerContainer.insertSubview(layerHost, at: 0)
        }
        layerHost.frame = playerContainer.bounds
        layerHost.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        layerHost.playerLayer.videoGravity = VelaPlayer.videoGravity(for: displayMode)
        layerHost.playerLayer.player = player
        layerHost.isHidden = false
        playerContainer.isHidden = false
    }

    private func applyVolume() {
        guard let player = player else { return }
        if muted {
            player.volume = 0
        } else {
            player.volume = Float(min(1, max(0, volume)))
        }
    }

    private func applyRate() {
        guard let player = player else { return }
        let value = Float(clampedRate)
        player.defaultRate = value
        if player.timeControlStatus != .paused {
            player.rate = value
        }
    }

    private func applyQualityCap() {
        guard let item = item else { return }
        if let height = pinnedHeight,
           let level = levels.first(where: { $0.height == height }),
           let bitrate = level.bitrate,
           bitrate > 0 {
            item.preferredPeakBitRate = Double(bitrate)
        } else {
            item.preferredPeakBitRate = 0
        }
    }

    private func captureWebViewAppearanceIfNeeded() {
        guard !webViewAppearanceCaptured else { return }
        originalWebViewOpaque = webView.isOpaque
        originalWebViewBackground = webView.backgroundColor
        originalScrollBackground = webView.scrollView.backgroundColor
        webViewAppearanceCaptured = true
    }

    private func restoreWebViewAppearance() {
        guard webViewAppearanceCaptured else { return }
        webViewAppearanceCaptured = false
        webView.isOpaque = originalWebViewOpaque
        webView.backgroundColor = originalWebViewBackground
        webView.scrollView.backgroundColor = originalScrollBackground
    }

    // MARK: - Observations

    private func setupTimeObserver(player: AVPlayer) {
        let interval = CMTime(seconds: 0.5, preferredTimescale: 600)
        timeObserverToken = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak self, weak player] _ in
            guard let self = self, let player = player, self.player === player else { return }
            self.emitPosition()
        }
    }

    private func setupObservers(player: AVPlayer, item: AVPlayerItem, generation expected: Int) {
        statusObservation = item.observe(\.status, options: [.new]) { [weak self] observedItem, _ in
            guard let self = self else { return }
            self.runOnMain { [weak self] in
                guard let self = self, self.generation == expected, self.item === observedItem else { return }
                self.handleItemStatus(observedItem)
            }
        }
        timeControlObservation = player.observe(\.timeControlStatus, options: [.new]) { [weak self] observedPlayer, _ in
            guard let self = self else { return }
            self.runOnMain { [weak self] in
                guard let self = self, self.generation == expected, self.player === observedPlayer else { return }
                self.emitPosition()
            }
        }
        presentationSizeObservation = item.observe(\.presentationSize, options: [.new]) { [weak self] observedItem, _ in
            guard let self = self else { return }
            self.runOnMain { [weak self] in
                guard let self = self, self.generation == expected, self.item === observedItem else { return }
                self.emitPosition()
            }
        }
    }

    private func setupNotificationObservers(item: AVPlayerItem) {
        let center = NotificationCenter.default
        notificationTokens.append(center.addObserver(
            forName: AVPlayerItem.didPlayToEndTimeNotification,
            object: item,
            queue: .main
        ) { [weak self] notification in
            self?.handleDidPlayToEnd(notification)
        })
        notificationTokens.append(center.addObserver(
            forName: AVPlayerItem.failedToPlayToEndTimeNotification,
            object: item,
            queue: .main
        ) { [weak self] notification in
            self?.handleFailedToPlayToEnd(notification)
        })
        notificationTokens.append(center.addObserver(
            forName: AVPlayerItem.mediaSelectionDidChangeNotification,
            object: item,
            queue: .main
        ) { [weak self] notification in
            self?.handleMediaSelectionChange(notification)
        })
    }

    private func handleItemStatus(_ observedItem: AVPlayerItem) {
        guard item === observedItem else { return }
        switch observedItem.status {
        case .readyToPlay:
            emitTracks()
            emitLevels()
            emitPosition()
        case .failed:
            failPlayback(observedItem.error)
        case .unknown:
            break
        @unknown default:
            break
        }
    }

    private func handleDidPlayToEnd(_ notification: Notification) {
        guard let item = item,
              let observedItem = notification.object as? AVPlayerItem,
              observedItem === item else {
            return
        }
        send([
            "type": "ended",
            "positionSeconds": currentPositionSeconds()
        ])
    }

    private func handleFailedToPlayToEnd(_ notification: Notification) {
        guard let item = item,
              let observedItem = notification.object as? AVPlayerItem,
              observedItem === item else {
            return
        }
        let error = notification.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
        failPlayback(error)
    }

    private func handleMediaSelectionChange(_ notification: Notification) {
        guard let item = item,
              let observedItem = notification.object as? AVPlayerItem,
              observedItem === item else {
            return
        }
        emitTracks()
        emitLevels()
    }

    // MARK: - Tracks

    private func loadTrackGroups(asset: AVURLAsset, item: AVPlayerItem, generation expected: Int) {
        Task { @MainActor [weak self, weak asset, weak item] in
            guard let asset = asset, let item = item else { return }
            var audible: AVMediaSelectionGroup? = nil
            if let group = try? await asset.loadMediaSelectionGroup(for: .audible) {
                audible = group
            }
            var legible: AVMediaSelectionGroup? = nil
            if let group = try? await asset.loadMediaSelectionGroup(for: .legible) {
                legible = group
            }
            guard let self = self, self.generation == expected, self.item === item else { return }
            self.applyLoadedGroups(audible: audible, legible: legible, item: item)
        }
    }

    private func applyLoadedGroups(
        audible: AVMediaSelectionGroup?,
        legible: AVMediaSelectionGroup?,
        item: AVPlayerItem
    ) {
        guard self.item === item else { return }
        if let audible = audible {
            audioGroup = audible
            audioOptions = audible.options
            if audioSelectionRequested {
                applyAudioSelection(requestedAudioTrackId)
            }
        }
        if let legible = legible {
            legibleGroup = legible
            subtitleOptions = legible.options
            if subtitleSelectionRequested {
                _ = applySubtitleSelection(requestedSubtitleTrackId)
            } else {
                // Match Android's initial state (text renderer off) so a device
                // captions preference cannot paint a second subtitle layer.
                // Selecting nil opts this group out of automatic selection.
                item.select(nil, in: legible)
            }
            legibleSelectionApplied = true
        }
        emitTracks()
    }

    @discardableResult
    private func applyAudioSelection(_ trackId: String?) -> AVMediaSelectionOption? {
        guard let item = item, let group = audioGroup else { return nil }
        if let option = VelaPlayer.option(for: trackId, prefix: "audio", options: audioOptions) {
            item.select(option, in: group)
            return option
        }
        if let defaultOption = group.defaultOption {
            item.select(defaultOption, in: group)
            return defaultOption
        }
        item.select(nil, in: group)
        return nil
    }

    @discardableResult
    private func applySubtitleSelection(_ trackId: String?) -> AVMediaSelectionOption? {
        guard let item = item, let group = legibleGroup else { return nil }
        if let option = VelaPlayer.option(for: trackId, prefix: "text", options: subtitleOptions) {
            item.select(option, in: group)
            return option
        }
        item.select(nil, in: group)
        return nil
    }

    private static func option(
        for trackId: String?,
        prefix: String,
        options: [AVMediaSelectionOption]
    ) -> AVMediaSelectionOption? {
        guard let trackId = trackId else { return nil }
        let expected = prefix + ":"
        guard trackId.hasPrefix(expected),
              let index = Int(String(trackId.dropFirst(expected.count))),
              index >= 0,
              index < options.count else {
            return nil
        }
        return options[index]
    }

    private func emitTracks() {
        guard let item = item else { return }
        let audio = trackDictionaries(
            options: audioOptions,
            group: audioGroup,
            item: item,
            prefix: "audio",
            fallbackLabel: "Audio"
        )
        let subtitles = trackDictionaries(
            options: subtitleOptions,
            group: legibleGroup,
            item: item,
            prefix: "text",
            fallbackLabel: "Subtitles"
        )
        send([
            "type": "tracks",
            "audio": audio,
            "subtitles": subtitles
        ])
    }

    private func trackDictionaries(
        options: [AVMediaSelectionOption],
        group: AVMediaSelectionGroup?,
        item: AVPlayerItem,
        prefix: String,
        fallbackLabel: String
    ) -> [[String: Any]] {
        guard let group = group else { return [] }
        let current = item.currentMediaSelection.selectedMediaOption(in: group)
        return options.enumerated().map { index, option -> [String: Any] in
            let name = option.displayName.trimmingCharacters(in: .whitespacesAndNewlines)
            let label = name.isEmpty ? fallbackLabel : name
            let language: Any
            if let tag = option.extendedLanguageTag, !tag.isEmpty {
                language = tag
            } else if let identifier = option.locale?.identifier, !identifier.isEmpty {
                language = identifier
            } else {
                language = NSNull()
            }
            let selected = current.map { $0 == option } ?? false
            let forced = option.hasMediaCharacteristic(.containsOnlyForcedSubtitles)
            return [
                "id": "\(prefix):\(index)",
                "label": label,
                "language": language,
                "selected": selected,
                "forced": forced
            ]
        }
    }

    // MARK: - Levels

    private func handleLevels(_ newLevels: [VelaLevel], generation expected: Int) {
        guard expected == generation, player != nil else { return }
        levels = newLevels
        applyQualityCap()
        emitLevels()
    }

    private func emitLevels() {
        let selectedHeight: Any
        if let height = pinnedHeight, levels.contains(where: { $0.height == height }) {
            selectedHeight = height
        } else {
            selectedHeight = NSNull()
        }
        let payload: [[String: Any]] = levels.map { level in
            var entry: [String: Any] = ["height": level.height]
            if let bitrate = level.bitrate {
                entry["bitrate"] = bitrate
            } else {
                entry["bitrate"] = NSNull()
            }
            return entry
        }
        send([
            "type": "levels",
            "levels": payload,
            "selectedHeight": selectedHeight
        ])
    }

    // MARK: - Events

    private func currentPositionSeconds() -> Double {
        guard let player = player else { return 0 }
        return VelaPlayer.seconds(player.currentTime())
    }

    private static func seconds(_ time: CMTime) -> Double {
        let raw = CMTimeGetSeconds(time)
        return raw.isFinite && raw > 0 ? raw : 0
    }

    private func emitPosition() {
        guard let player = player else { return }
        let currentItem = player.currentItem ?? item
        let position = VelaPlayer.seconds(player.currentTime())
        var duration: Double = 0
        if let currentItem = currentItem {
            let rawDuration = CMTimeGetSeconds(currentItem.duration)
            if rawDuration.isFinite && rawDuration > 0 {
                duration = rawDuration
            }
        }
        let status = player.timeControlStatus
        let playing = status == .playing
        let playWhenReady = status != .paused
        var bufferedEnd: Double = 0
        if let ranges = currentItem?.loadedTimeRanges, let last = ranges.last {
            let end = CMTimeGetSeconds(CMTimeRangeGetEnd(last.timeRangeValue))
            if end.isFinite && end > 0 {
                bufferedEnd = end
            }
        }
        let videoHeight: Any
        if let size = currentItem?.presentationSize, size.height > 0, size.height.isFinite {
            videoHeight = Int(size.height.rounded())
        } else {
            videoHeight = NSNull()
        }
        send([
            "type": "position",
            "positionSeconds": position,
            "durationSeconds": duration,
            "playing": playing,
            "playWhenReady": playWhenReady,
            "bufferedEndSeconds": bufferedEnd,
            "videoHeight": videoHeight
        ])
    }

    private func sendCue(at seconds: Double, text: String) {
        send([
            "type": "cues",
            "presentationTimeSeconds": seconds,
            "text": text
        ])
    }

    private func failPlayback(_ error: Error?) {
        guard player != nil, !didEmitFailure else { return }
        didEmitFailure = true
        player?.pause()
        let nsError = error as NSError?
        let underlying = nsError?.userInfo[NSUnderlyingErrorKey] as? NSError
        VelaDebugLog.log(
            "player failed domain=\(nsError?.domain ?? "none") code=\(nsError?.code ?? 0) underlying=\(underlying?.code ?? 0)"
        )
        let message = error?.localizedDescription ?? "Playback failed"
        send([
            "type": "error",
            "message": message,
            "positionSeconds": currentPositionSeconds()
        ])
    }

    private func send(_ event: [String: Any]) {
        if Thread.isMainThread {
            emit(event)
        } else {
            let sink = emit
            DispatchQueue.main.async {
                sink(event)
            }
        }
    }

    private func runOnMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async {
                block()
            }
        }
    }
}

// MARK: - AVPlayerItemLegibleOutputPushDelegate

extension VelaPlayer: AVPlayerItemLegibleOutputPushDelegate {
    func legibleOutput(
        _ output: AVPlayerItemLegibleOutput,
        didOutputAttributedStrings strings: [NSAttributedString],
        nativeSampleBuffers nativeSamples: [Any],
        forItemTime itemTime: CMTime
    ) {
        guard output === legibleOutput, legibleSelectionApplied else { return }
        var lines: [String] = []
        for attributed in strings {
            let line = attributed.string.trimmingCharacters(in: .whitespacesAndNewlines)
            if !line.isEmpty {
                lines.append(line)
            }
        }
        let raw = CMTimeGetSeconds(itemTime)
        let seconds = (raw.isFinite && raw >= 0) ? raw : currentPositionSeconds()
        sendCue(at: seconds, text: lines.joined(separator: "\n"))
    }
}

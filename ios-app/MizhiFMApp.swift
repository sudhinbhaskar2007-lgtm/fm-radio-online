// Mizhi FM iPhone app: live radio + News.
// Paste this whole file over the app file Xcode made (e.g. "Mizhi_FMApp.swift")
// and delete ContentView.swift. Then add Background Modes > Audio.

import SwiftUI
import Combine
import AVFoundation
import MediaPlayer
import WebKit

let mizhiPink = Color(red: 0.88, green: 0.21, blue: 0.62)
let mizhiOrange = Color(red: 1.0, green: 0.60, blue: 0.12)

@main
struct MizhiFMApp: App {
    @StateObject private var radio = RadioPlayer()

    var body: some Scene {
        WindowGroup {
            TabView {
                RadioView()
                    .tabItem { Label("Radio", systemImage: "dot.radiowaves.left.and.right") }
                NewsView()
                    .tabItem { Label("News", systemImage: "newspaper") }
            }
            .environmentObject(radio)
            .tint(mizhiPink)
        }
    }
}

// MARK: - The radio player

@MainActor
final class RadioPlayer: ObservableObject {
    static let streamURL = URL(string: "https://mizhifm.duckdns.org/listen/mizhi_fm/radio.mp3")!
    static let apiURL = URL(string: "https://mizhifm.duckdns.org/api/nowplaying/mizhi_fm")!

    @Published var isPlaying = false
    @Published var title = "Mizhi FM"
    @Published var artist = "Live radio"

    private var player: AVPlayer?
    private var infoTimer: Timer?
    private var watchdog: Timer?
    private var stuckChecks = 0
    private var resumeAfterInterruption = false

    init() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default)
        NotificationCenter.default.addObserver(
            self, selector: #selector(audioInterrupted(_:)),
            name: AVAudioSession.interruptionNotification, object: session)
        setUpLockScreenButtons()
        refreshNowPlaying()
        infoTimer = Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.refreshNowPlaying() }
        }
        // Mobile signal drops: if the stream gets stuck, reconnect.
        watchdog = Timer.scheduledTimer(withTimeInterval: 6, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.checkStuck() }
        }
    }

    func toggle() { isPlaying ? stop() : play() }

    func play() {
        try? AVAudioSession.sharedInstance().setActive(true)
        // Always open a fresh connection so it plays live, not old buffered sound.
        player?.pause()
        player = AVPlayer(url: Self.streamURL)
        player?.play()
        isPlaying = true
        stuckChecks = 0
        updateLockScreen()
    }

    func stop() {
        player?.pause()
        player = nil
        isPlaying = false
        resumeAfterInterruption = false
        updateLockScreen()
    }

    private func checkStuck() {
        guard isPlaying, let p = player else { return }
        if p.timeControlStatus == .playing {
            stuckChecks = 0
        } else {
            stuckChecks += 1
            if stuckChecks >= 2 { play() }   // about 12 seconds without sound
        }
    }

    // Phone / WhatsApp calls pause the radio; when the call ends, come back live.
    @objc nonisolated private func audioInterrupted(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        Task { @MainActor in
            if type == .began {
                self.resumeAfterInterruption = self.isPlaying
                self.player?.pause()
                self.isPlaying = false
                self.updateLockScreen()
            } else if self.resumeAfterInterruption {
                self.resumeAfterInterruption = false
                self.play()
            }
        }
    }

    private func setUpLockScreenButtons() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in self?.play(); return .success }
        c.pauseCommand.addTarget { [weak self] _ in self?.stop(); return .success }
        c.stopCommand.addTarget { [weak self] _ in self?.stop(); return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in self?.toggle(); return .success }
    }

    private func updateLockScreen() {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: "\(artist) · Mizhi FM",
            MPNowPlayingInfoPropertyIsLiveStream: true,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
        ]
    }

    private func refreshNowPlaying() {
        Task {
            guard let (data, _) = try? await URLSession.shared.data(from: Self.apiURL),
                  let song = NowPlayingResponse.song(from: data) else { return }
            title = song.title.isEmpty ? "Mizhi FM" : song.title
            artist = song.artist.isEmpty ? "Live radio" : song.artist
            updateLockScreen()
        }
    }
}

// Reads "what's playing" from the AzuraCast API without needing Codable.
enum NowPlayingResponse {
    struct Song { let title: String; let artist: String }

    static func song(from data: Data) -> Song? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let np = root["now_playing"] as? [String: Any],
              let song = np["song"] as? [String: Any] else { return nil }
        return Song(title: song["title"] as? String ?? "",
                    artist: song["artist"] as? String ?? "")
    }
}

// MARK: - Radio screen

struct RadioView: View {
    @EnvironmentObject var radio: RadioPlayer
    @State private var startedOnce = false

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.03, green: 0.02, blue: 0.06),
                                    Color(red: 0.16, green: 0.03, blue: 0.20)],
                           startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()

            VStack(spacing: 22) {
                Spacer()
                Text("MIZHI FM")
                    .font(.system(size: 46, weight: .black))
                    .foregroundStyle(LinearGradient(colors: [mizhiPink, mizhiOrange],
                                                    startPoint: .leading, endPoint: .trailing))
                Text("മിഴി എഫ്എം")
                    .font(.title3)
                    .foregroundColor(.white.opacity(0.85))

                Text(radio.isPlaying ? "● LIVE NOW" : "LIVE RADIO")
                    .font(.caption.bold())
                    .padding(.horizontal, 14).padding(.vertical, 6)
                    .background(Capsule().fill(radio.isPlaying ? Color.red : Color.gray.opacity(0.4)))
                    .foregroundColor(.white)

                VStack(spacing: 4) {
                    Text(radio.title).font(.headline)
                    Text(radio.artist).font(.subheadline).opacity(0.7)
                }
                .foregroundColor(.white)
                .multilineTextAlignment(.center)
                .padding(.horizontal)

                Button(action: radio.toggle) {
                    Image(systemName: radio.isPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 46))
                        .foregroundColor(.white)
                        .frame(width: 116, height: 116)
                        .background(Circle().fill(LinearGradient(colors: [mizhiPink, mizhiOrange],
                                                                 startPoint: .topLeading,
                                                                 endPoint: .bottomTrailing)))
                        .shadow(color: mizhiPink.opacity(0.5), radius: 18)
                }
                .accessibilityLabel(radio.isPlaying ? "Pause" : "Play")

                Spacer()
                Link("Contact: mizhinews@gmail.com",
                     destination: URL(string: "mailto:mizhinews@gmail.com")!)
                    .font(.footnote)
                    .foregroundColor(.white.opacity(0.7))
                    .padding(.bottom, 8)
            }
            .padding()
        }
        .onAppear {
            // Like the Android app: the radio starts by itself when the app opens.
            if !startedOnce {
                startedOnce = true
                if !radio.isPlaying { radio.play() }
            }
        }
    }
}

// MARK: - News tab (the website's News page)

struct NewsView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = .all
        let web = WKWebView(frame: .zero, configuration: config)
        web.load(URLRequest(url: URL(string: "https://mizhinews.co.uk/#news")!))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

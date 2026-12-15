package uk.co.mizhinews.fm

import android.app.PendingIntent
import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/**
 * Plays the Mizhi FM stream in the background. This is also what Android Auto,
 * the car's Bluetooth buttons, the lock screen and the notification talk to.
 */
class PlaybackService : MediaLibraryService() {

    private var session: MediaLibrarySession? = null
    private val handler = Handler(Looper.getMainLooper())
    private var retries = 0
    private var pausedByOtherAudioAt = 0L
    private val stallTimes = ArrayDeque<Long>()
    private var stallCheck: Runnable? = null

    override fun onCreate() {
        super.onCreate()
        val player = ExoPlayer.Builder(this)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                /* handleAudioFocus = */ true
            )
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            // Weak internet: keep up to 2 minutes of radio in hand, start after 2.5 s,
            // and after a hiccup wait for 6 s of sound so it doesn't stop-start.
            .setLoadControl(
                DefaultLoadControl.Builder()
                    .setBufferDurationsMs(30_000, 120_000, 2_500, 6_000)
                    .build()
            )
            // Notice a dead connection after 12 s instead of waiting much longer.
            .setMediaSourceFactory(
                DefaultMediaSourceFactory(
                    DefaultHttpDataSource.Factory()
                        .setConnectTimeoutMs(10_000)
                        .setReadTimeoutMs(12_000)
                        .setAllowCrossProtocolRedirects(true)
                )
            )
            .build()

        fun reconnect(delay: Long) {
            handler.postDelayed({
                player.setMediaItem(Radio.stationItem(this@PlaybackService))
                player.prepare()
                player.play()
            }, delay)
        }

        // The sound stopped to load: note it. Two stops within 5 minutes means the
        // connection is too slow for the normal stream, so move to the small one.
        fun noteStall() {
            val now = System.currentTimeMillis()
            stallTimes.addLast(now)
            while (stallTimes.isNotEmpty() && now - stallTimes.first() > 5 * 60_000L) stallTimes.removeFirst()
            if (!Radio.lowQuality && Radio.lowAvailable && stallTimes.size >= 2) {
                Radio.lowQuality = true
                stallTimes.clear()
                reconnect(0L)
            }
        }

        // Mobile signal drops in a moving car: keep retrying instead of giving up.
        player.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                // The server has no small stream yet: go back to the normal one.
                val badStatus = (error.cause as? HttpDataSource.InvalidResponseCodeException)?.responseCode
                if (Radio.lowQuality && badStatus == 404) {
                    Radio.lowAvailable = false
                    reconnect(0L)
                    return
                }
                // Keep trying for a long time (moving car, weak signal), waiting longer each time.
                if (retries < 200) {
                    retries++
                    // Try the other server name (one of them may be blocked on this network).
                    Radio.nextHost()
                    // A failing connection is often a slow one too.
                    if (retries >= 2) noteStall()
                    // First switch is instant; after that wait a little between tries.
                    reconnect(if (retries == 1) 300L else minOf(3000L * retries, 15_000L))
                }
            }

            // If the sound has been stuck loading for 15 s, the connection has silently
            // died: reconnect instead of staying quiet.
            override fun onPlaybackStateChanged(state: Int) {
                stallCheck?.let { handler.removeCallbacks(it) }
                stallCheck = null
                if (state == Player.STATE_BUFFERING && player.playWhenReady && Radio.isPlayingStarted) {
                    noteStall()
                    val check = Runnable {
                        if (player.playbackState == Player.STATE_BUFFERING && player.playWhenReady) {
                            reconnect(0L)
                        }
                    }
                    stallCheck = check
                    handler.postDelayed(check, 15_000L)
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                Radio.isPlaying = isPlaying
                if (isPlaying) {
                    retries = 0
                    Radio.isPlayingStarted = true
                }
            }

            // A phone or WhatsApp call (or another app's sound) pauses the radio.
            // When it hands the sound back, Android resumes us, but a live stream that sat
            // paused would play old audio or stall. Reconnect so it comes back live.
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS) {
                    pausedByOtherAudioAt = System.currentTimeMillis()
                } else if (playWhenReady && pausedByOtherAudioAt > 0) {
                    val pausedFor = System.currentTimeMillis() - pausedByOtherAudioAt
                    pausedByOtherAudioAt = 0
                    if (pausedFor > 5_000L) {
                        handler.post {
                            player.setMediaItem(Radio.stationItem(this@PlaybackService))
                            player.prepare()
                            player.play()
                        }
                    }
                }
            }
        })

        val openApp = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        session = MediaLibrarySession.Builder(this, player, LibraryCallback())
            .setSessionActivity(openApp)
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Swiping the app away keeps the radio playing; stop the service only if it is idle.
        val player = session?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onDestroy() {
        Radio.isPlaying = false
        handler.removeCallbacksAndMessages(null)
        session?.run {
            player.release()
            release()
        }
        session = null
        super.onDestroy()
    }

    private inner class LibraryCallback : MediaLibrarySession.Callback {

        override fun onGetLibraryRoot(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            params: LibraryParams?
        ): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(Radio.rootItem(), params))

        override fun onGetChildren(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            parentId: String,
            page: Int,
            pageSize: Int,
            params: LibraryParams?
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            val items = if (parentId == Radio.ROOT_ID) {
                ImmutableList.of(Radio.stationItem(this@PlaybackService))
            } else {
                ImmutableList.of()
            }
            return Futures.immediateFuture(LibraryResult.ofItemList(items, params))
        }

        override fun onGetItem(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            mediaId: String
        ): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(
                if (mediaId == Radio.ROOT_ID) LibraryResult.ofItem(Radio.rootItem(), null)
                else LibraryResult.ofItem(Radio.stationItem(this@PlaybackService), null)
            )

        // Android Auto, Google Assistant ("play Mizhi FM") and other controllers send only an id:
        // always turn it into the real stream.
        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>
        ): ListenableFuture<MutableList<MediaItem>> =
            Futures.immediateFuture(
                mutableListOf(Radio.stationItem(this@PlaybackService))
            )

        // Called when the car / Bluetooth "play" button or Android Auto's
        // "start music automatically" asks to resume while the app is closed.
        override fun onPlaybackResumption(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> =
            Futures.immediateFuture(
                MediaSession.MediaItemsWithStartPosition(
                    listOf(Radio.stationItem(this@PlaybackService)), 0, C.TIME_UNSET
                )
            )
    }
}

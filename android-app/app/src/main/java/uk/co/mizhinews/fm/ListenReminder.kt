package uk.co.mizhinews.fm

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.Calendar
import java.util.TimeZone

/**
 * Free "listen now" phone notifications, made on the phone itself (no server, no account):
 * one in the morning and one in the evening, UK time, with a different line each day.
 * Tapping it opens the app, which starts the radio.
 */
object ListenReminder {
    private const val CHANNEL = "listen_reminders"
    private val UK: TimeZone = TimeZone.getTimeZone("Europe/London")
    /** UK times (hour, minute) of the two daily notifications. */
    private val TIMES = listOf(7 to 5, 19 to 5)

    private val MORNING = listOf(
        "ഗുഡ് മോണിങ് യുകെ! RJ അനിലിനൊപ്പം ദിവസം തുടങ്ങാം 🎙️",
        "Good Morning UK with RJ Anil is on now 🎙️",
        "നല്ല മലയാളം പാട്ടുകളുമായി ഒരു സുപ്രഭാതം ☀️ ഇപ്പോൾ കേൾക്കൂ",
        "Listen to your favourite Malayalam radio station 🎙️",
    )
    private val EVENING = listOf(
        "ഓർമകൾ: പഴയ ഹിന്ദി, മലയാളം ഹിറ്റുകൾ ഇപ്പോൾ 🎶",
        "Old Hindi and Malayalam hits on Mizhi FM now 🎶",
        "ഇന്നത്തെ സായാഹ്നം മിഴി എഫ്എമ്മിനൊപ്പം 🎙️",
        "Unwind with Mizhi FM tonight 🎙️",
    )

    /** Set the next notification. Safe to call often (app open, phone restart, after each one). */
    fun scheduleNext(context: Context) {
        val now = Calendar.getInstance(UK)
        val next = TIMES.map { (h, m) ->
            Calendar.getInstance(UK).apply {
                set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, m)
                set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
                if (!after(now)) add(Calendar.DAY_OF_MONTH, 1)
            }
        }.minByOrNull { it.timeInMillis } ?: return
        val am = context.getSystemService(AlarmManager::class.java) ?: return
        // Inexact on purpose: needs no special alarm permission and is kind to the battery.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.timeInMillis, alarmIntent(context))
    }

    private fun alarmIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context, 7105, Intent(context, ListenReminderReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    fun show(context: Context) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) return
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, context.getString(R.string.reminder_channel),
                    NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        val c = Calendar.getInstance(UK)
        val lines = if (c.get(Calendar.HOUR_OF_DAY) < 14) MORNING else EVENING
        val text = lines[c.get(Calendar.DAY_OF_YEAR) % lines.size]
        val open = PendingIntent.getActivity(
            context, 7106,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFFE0359F.toInt())
            .setContentTitle(context.getString(R.string.app_name))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try { NotificationManagerCompat.from(context).notify(7107, n) } catch (_: SecurityException) {}
    }
}

/** Fires at the reminder time, and after the phone restarts or the app updates (to set the next one). */
class ListenReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {}
            else -> if (!Radio.isPlaying) ListenReminder.show(context)
        }
        ListenReminder.scheduleNext(context)
    }
}

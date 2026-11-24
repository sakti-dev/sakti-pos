package com.sakti_dev.umkmsmart.cooktimer

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

const val ACTION_ALARM_FIRED = "com.sakti_dev.umkmsmart.cooktimer.ALARM_FIRED"
const val ACTION_LIFT = "com.sakti_dev.umkmsmart.cooktimer.LIFT"
const val EXTRA_BATCH_ID = "batchId"
const val COUNTDOWN_NOTIF_ID = 2001
private const val TAG = "CookTimerPlugin"
private const val PREFS_FILE = "cook_timer"
private const val PREF_LIFT_PREFIX = "lifted."
private const val PREF_LABEL_PREFIX = "label."
private const val PREF_BODY_PREFIX = "body."

@InvokeArg
class ScheduleArgs {
    lateinit var batchId: String
    var fireAtMillis: Long = 0L
    /** Pre-formatted with dayjs on the JS side — Kotlin never formats dates. */
    lateinit var batchLabel: String
    lateinit var bodyText: String
}

@InvokeArg
class CancelArgs {
    lateinit var batchId: String
}

@InvokeArg
class ShowCountdownArgs {
    var nearestFireAtMillis: Long = 0L
    lateinit var dishName: String
    lateinit var chipsJson: String
}

/**
 * Batch cooking timer OS hooks: exact alarms that fire even when the app is
 * dead, plus a system-rendered chronometer countdown notification. All heavy
 * lifting lives here so JS only schedules/cancels — no foreground service.
 *
 * All human-readable time strings are formatted with dayjs on the JS side and
 * passed in pre-built; Kotlin never parses or formats dates.
 */
@TauriPlugin
class CookTimerPlugin(private val activity: android.app.Activity) : Plugin(activity) {

    private fun alarmManager(): AlarmManager =
        activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    @Command
    fun schedule(invoke: Invoke) {
        val args = invoke.parseArgs(ScheduleArgs::class.java)
        ensureChannels(activity)
        val pi = alarmPendingIntent(activity, args.batchId)
        val am = alarmManager()
        // Exact alarms need the user-granted permission on Android 12+; fall
        // back to an allow-while-idle inexact alarm (may drift a few minutes
        // in deep doze) rather than failing outright.
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, args.fireAtMillis, pi)
                Log.w(TAG, "[COOK_TIMER:SCHEDULE_FALLBACK] batchId=${args.batchId} exact permission missing")
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, args.fireAtMillis, pi)
            }
            // Persist display strings for the receiver (it runs while the JS
            // side may be dead, so it cannot ask for dayjs-formatted text).
            prefs(activity).edit()
                .putString("$PREF_LABEL_PREFIX${args.batchId}", args.batchLabel)
                .putString("$PREF_BODY_PREFIX${args.batchId}", args.bodyText)
                .apply()
            Log.i(TAG, "[COOK_TIMER:SCHEDULED] batchId=${args.batchId} fireAt=${args.fireAtMillis}")
        }.getOrElse { error ->
            Log.e(TAG, "[COOK_TIMER:SCHEDULE_FAILED] batchId=${args.batchId}", error)
            invoke.reject("Failed to schedule alarm")
            return
        }
        requestPostNotificationsIfNeeded()
        invoke.resolve()
    }

    @Command
    fun cancel(invoke: Invoke) {
        val args = invoke.parseArgs(CancelArgs::class.java)
        alarmManager().cancel(alarmPendingIntent(activity, args.batchId))
        NotificationManagerCompat.from(activity).cancel(args.batchId.hashCode())
        prefs(activity).edit()
            .remove("$PREF_LABEL_PREFIX${args.batchId}")
            .remove("$PREF_BODY_PREFIX${args.batchId}")
            .apply()
        Log.i(TAG, "[COOK_TIMER:CANCELLED] batchId=${args.batchId}")
        invoke.resolve()
    }

    @Command
    fun showCountdown(invoke: Invoke) {
        val args = invoke.parseArgs(ShowCountdownArgs::class.java)
        ensureChannels(activity)
        val notification = countdownBuilder(activity, args.nearestFireAtMillis)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(args.dishName.ifEmpty { "Timer Batch" })
            .setContentText(args.chipsJson)
            .setOngoing(true)
            .build()
        NotificationManagerCompat.from(activity).notify(COUNTDOWN_NOTIF_ID, notification)
        invoke.resolve()
    }

    @Command
    fun clearCountdown(invoke: Invoke) {
        NotificationManagerCompat.from(activity).cancel(COUNTDOWN_NOTIF_ID)
        invoke.resolve()
    }

    /** Returns and clears batchIds lifted from the notification while the app was dead. */
    @Command
    fun drainLifts(invoke: Invoke) {
        val prefs = prefs(activity)
        val keys = prefs.all.keys.filter { it.startsWith(PREF_LIFT_PREFIX) }
        val array = JSArray()
        for (key in keys) {
            array.put(key.removePrefix(PREF_LIFT_PREFIX))
        }
        Log.i(TAG, "[COOK_TIMER:DRAIN] count=${keys.size} batchIds=$array")
        if (keys.isNotEmpty()) {
            prefs.edit().apply {
                for (key in keys) remove(key)
            }.apply()
            Log.i(TAG, "[COOK_TIMER:LIFTS_DRAINED] count=${keys.size}")
        }
        val result = JSObject()
        result.put("batchIds", array)
        invoke.resolve(result)
    }

    override fun load(webView: android.webkit.WebView) {
        instance = this
        super.load(webView)
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    private fun requestPostNotificationsIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            activity.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) !=
            android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            activity.requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 1001)
        }
    }

    companion object {
        const val ALARM_CHANNEL_ID = "cook_timer_alarm"
        const val COUNTDOWN_CHANNEL_ID = "cook_timer_countdown"

        @Volatile
        private var instance: CookTimerPlugin? = null

        fun prefs(context: Context): SharedPreferences =
            context.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)

        fun alarmPendingIntent(context: Context, batchId: String): PendingIntent {
            val intent = Intent(context, AlarmReceiver::class.java).apply {
                action = ACTION_ALARM_FIRED
                putExtra(EXTRA_BATCH_ID, batchId)
            }
            return PendingIntent.getBroadcast(
                context,
                batchId.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }

        fun liftPendingIntent(context: Context, batchId: String): PendingIntent {
            val intent = Intent(context, AlarmReceiver::class.java).apply {
                action = ACTION_LIFT
                putExtra(EXTRA_BATCH_ID, batchId)
            }
            return PendingIntent.getBroadcast(
                context,
                ("lift$batchId").hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }

        fun openAppPendingIntent(context: Context): PendingIntent {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
                ?: Intent()
            launchIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            return PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }

        /** Called by AlarmReceiver (works even when the JS side is dead): persist the lift for drainLifts. */
        fun persistLift(context: Context, batchId: String) {
            prefs(context).edit().putBoolean("$PREF_LIFT_PREFIX$batchId", true).apply()
            NotificationManagerCompat.from(context).cancel(batchId.hashCode())
            Log.i(TAG, "[COOK_TIMER:LIFT_QUEUED] batchId=$batchId")
        }

        fun triggerLifted(batchId: String) {
            val plugin = instance
            Log.i(TAG, "[COOK_TIMER:TRIGGER_LIFTED] batchId=$batchId instanceAlive=${plugin != null}")
            if (plugin == null) {
                // App process alive but webview gone (or vice versa): the
                // marker stays queued and JS drains it on next open.
                return
            }
            val data = JSObject()
            data.put("batchId", batchId)
            runCatching { plugin.trigger("lifted", data) }
                .onFailure { Log.e(TAG, "[COOK_TIMER:TRIGGER_FAILED] batchId=$batchId", it) }
        }
    }
}

/** Fires the heads-up "waktunya angkat" notification and handles its lift action. */
class AlarmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val batchId = intent.getStringExtra(EXTRA_BATCH_ID) ?: run {
            Log.w(TAG, "[COOK_TIMER:RECEIVER_NO_BATCH_ID] action=${intent.action}")
            return
        }
        Log.i(TAG, "[COOK_TIMER:RECEIVER_ACTION] action=${intent.action} batchId=$batchId")
        when (intent.action) {
            ACTION_LIFT -> {
                CookTimerPlugin.persistLift(context, batchId)
                CookTimerPlugin.triggerLifted(batchId)
            }
            ACTION_ALARM_FIRED -> showFired(context, batchId)
        }
    }

    @SuppressLint("MissingPermission") // POST_NOTIFICATIONS is requested at schedule time
    private fun showFired(context: Context, batchId: String) {
        ensureChannels(context)
        val prefs = CookTimerPlugin.prefs(context)
        val label = prefs.getString("$PREF_LABEL_PREFIX$batchId", "Batch") ?: "Batch"
        val body = prefs.getString("$PREF_BODY_PREFIX$batchId", "") ?: ""

        val builder = alarmBuilder(context, batchId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("⏰ Waktunya angkat $label!")
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(CookTimerPlugin.openAppPendingIntent(context))
            .addAction(0, "✓ Sudah diangkat", CookTimerPlugin.liftPendingIntent(context, batchId))
        NotificationManagerCompat.from(context).notify(batchId.hashCode(), builder.build())
        Log.i(TAG, "[COOK_TIMER:ALARM_SHOWN] batchId=$batchId")
    }
}

private fun alarmBuilder(context: Context, batchId: String): NotificationCompat.Builder {
    val builder = NotificationCompat.Builder(context, CookTimerPlugin.ALARM_CHANNEL_ID)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        // Pre-O devices take the sound on the notification, not the channel.
        builder.setSound(
            android.net.Uri.parse("android.resource://${context.packageName}/raw/timer"),
        )
    }
    return builder
}

private fun countdownBuilder(context: Context, fireAtMillis: Long): NotificationCompat.Builder {
    val builder = NotificationCompat.Builder(context, CookTimerPlugin.COUNTDOWN_CHANNEL_ID)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        builder.setChronometerCountDown(true)
    }
    return builder.setWhen(fireAtMillis).setUsesChronometer(true)
}

private fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        return
    }
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CookTimerPlugin.ALARM_CHANNEL_ID) == null) {
        // The custom alarm tone ships as an Android raw resource (res/raw/timer.mp3).
        val alarmSound = android.net.Uri.parse(
            "android.resource://${context.packageName}/raw/timer",
        )
        val alarm = NotificationChannel(
            CookTimerPlugin.ALARM_CHANNEL_ID,
            "Alarm timer masak",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            enableVibration(true)
            setSound(alarmSound, Notification.AUDIO_ATTRIBUTES_DEFAULT)
        }
        manager.createNotificationChannel(alarm)
    }
    if (manager.getNotificationChannel(CookTimerPlugin.COUNTDOWN_CHANNEL_ID) == null) {
        manager.createNotificationChannel(
            NotificationChannel(
                CookTimerPlugin.COUNTDOWN_CHANNEL_ID,
                "Hitung mundur timer masak",
                NotificationManager.IMPORTANCE_LOW,
            ),
        )
    }
}

package com.homehub.launcher

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Installs the newest launcher from Home Hub's own address. Android only accepts it
 * when it is this same app, signed with the same key.
 */
class Updater(private val activity: Activity, private val onStopped: (String) -> Unit) {
    private val action = "${activity.packageName}.UPDATE"
    private var running = false

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    if (confirm != null) activity.startActivity(confirm) else stop("failed")
                }
                PackageInstaller.STATUS_SUCCESS -> stop("done")
                PackageInstaller.STATUS_FAILURE_ABORTED -> stop("cancelled")
                else -> {
                    Log.w("HomeHub", "Update failed: $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
                    stop("failed")
                }
            }
        }
    }

    init {
        val filter = IntentFilter(action)
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            activity.registerReceiver(receiver, filter)
        }
    }

    fun close() = activity.unregisterReceiver(receiver)

    /** Call on the main thread. */
    fun start(address: String) {
        if (running) return
        if (!activity.packageManager.canRequestPackageInstalls()) {
            // Android asks once whether Home Hub may install apps.
            try {
                activity.startActivity(
                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")),
                )
                onStopped("permission")
            } catch (_: Exception) {
                onStopped("failed")
            }
            return
        }
        running = true
        thread {
            try {
                install(address)
            } catch (error: Exception) {
                Log.w("HomeHub", "Update failed", error)
                activity.runOnUiThread { stop("failed") }
            }
        }
    }

    private fun stop(result: String) {
        running = false
        onStopped(result)
    }

    private fun install(address: String) {
        val installer = activity.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(activity.packageName)
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val connection = URL("$address/home-hub.apk").openConnection() as HttpURLConnection
        connection.connectTimeout = 15_000
        connection.readTimeout = 30_000
        try {
            check(connection.responseCode == 200) { "Download answered ${connection.responseCode}" }
            val id = installer.createSession(params)
            try {
                installer.openSession(id).use { session ->
                    session.openWrite("home-hub.apk", 0, connection.contentLength.toLong()).use { out ->
                        connection.inputStream.use { it.copyTo(out) }
                        session.fsync(out)
                    }
                    val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                    val result = PendingIntent.getBroadcast(
                        activity, id, Intent(action).setPackage(activity.packageName),
                        PendingIntent.FLAG_UPDATE_CURRENT or mutable,
                    )
                    session.commit(result.intentSender)
                }
            } catch (error: Exception) {
                try { installer.abandonSession(id) } catch (_: Exception) {}
                throw error
            }
        } finally {
            connection.disconnect()
        }
    }
}

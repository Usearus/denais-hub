package com.homehub.launcher

import android.app.role.RoleManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Android shows another home screen while the launcher is being replaced, so try to come back afterward.
 * Newer Android versions often block this; pressing Home then returns to Home Hub.
 */
class UpdatedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        // Only when Home Hub is the home app; anyone else is left where they are.
        if (Build.VERSION.SDK_INT >= 29 &&
            !context.getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_HOME)
        ) return
        context.startActivity(
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }
}

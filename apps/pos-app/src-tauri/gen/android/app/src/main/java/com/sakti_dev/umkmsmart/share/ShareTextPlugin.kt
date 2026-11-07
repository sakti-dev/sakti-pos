package com.sakti_dev.umkmsmart.share

import android.app.Activity
import android.content.Intent
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class ShareTextArgs {
    lateinit var text: String
    var title: String? = null
}

@TauriPlugin
class ShareTextPlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun shareText(invoke: Invoke) {
        val args = invoke.parseArgs(ShareTextArgs::class.java)
        if (args.text.isBlank()) {
            invoke.reject("Text cannot be empty")
            return
        }

        val sendIntent = Intent().apply {
            action = Intent.ACTION_SEND
            putExtra(Intent.EXTRA_TEXT, args.text)
            type = "text/plain"
        }
        val chooser = Intent.createChooser(sendIntent, args.title)

        // startActivity outside an activity context requires NEW_TASK; the
        // plugin always has the activity, but the flag is harmless.
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(chooser)
        invoke.resolve()
    }
}

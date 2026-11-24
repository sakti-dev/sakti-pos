//! Batch cooking timer OS hooks (Android only).
//!
//! The Kotlin side (`CookTimerPlugin`) owns AlarmManager exact alarms and the
//! countdown/alarm notifications. Rust only bridges the plugin so JS can call
//! it; all display strings are pre-formatted with dayjs on the JS side.

pub const PLUGIN_IDENTIFIER: &str = "com.sakti_dev.umkmsmart.cooktimer";

#[cfg(target_os = "android")]
pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("cook-timer")
        .setup(|app, api| {
            api.register_android_plugin(PLUGIN_IDENTIFIER, "CookTimerPlugin")?;
            let _ = app;
            Ok(())
        })
        .build()
}

#[cfg(not(target_os = "android"))]
pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("cook-timer").build()
}

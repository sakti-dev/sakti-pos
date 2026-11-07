use serde::Deserialize;
use serde::Serialize;
#[cfg(target_os = "android")]
use tauri::plugin::PluginHandle;
use tauri::{plugin::TauriPlugin, Manager, Runtime};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.sakti_dev.umkmsmart.share";

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub struct ShareTextArgs {
    pub text: String,
    pub title: Option<String>,
}

/// Fires the Android share chooser (ACTION_SEND): the user picks WhatsApp,
/// Telegram, email, etc. Desktop returns an error — callers fall back.
#[tauri::command]
pub async fn share_text<R: Runtime>(
    app: tauri::AppHandle<R>,
    text: String,
    title: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        app.state::<ShareStore<R>>()
            .share(
                text,
                Some(title.unwrap_or_else(|| "Bagikan".to_string())),
            )
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, text, title);
        Err(String::from("Share is only supported on Android"))
    }
}

#[cfg(target_os = "android")]
struct ShareStore<R: Runtime> {
    mobile_plugin_handle: PluginHandle<R>,
}

#[cfg(target_os = "android")]
impl<R: Runtime> ShareStore<R> {
    fn share(&self, text: String, title: Option<String>) -> Result<(), String> {
        self.mobile_plugin_handle
            .run_mobile_plugin(
                "shareText",
                ShareTextArgs { text, title },
            )
            .map_err(|error| error.to_string())
    }
}

#[cfg(not(target_os = "android"))]
struct ShareStore<R: Runtime> {
    _marker: std::marker::PhantomData<fn() -> R>,
}

#[cfg(not(target_os = "android"))]
impl<R: Runtime> ShareStore<R> {
    fn share(&self, _text: String, _title: Option<String>) -> Result<(), String> {
        Err(String::from("Share is only supported on Android"))
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("share-text")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let mobile_plugin_handle =
                    api.register_android_plugin(PLUGIN_IDENTIFIER, "ShareTextPlugin")?;
                app.manage(ShareStore::<R> {
                    mobile_plugin_handle,
                });
            }

            #[cfg(not(target_os = "android"))]
            {
                let _ = api;
                app.manage(ShareStore::<R> {
                    _marker: std::marker::PhantomData,
                });
            }

            Ok(())
        })
        .build()
}

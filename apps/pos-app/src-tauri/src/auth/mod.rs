use serde::Deserialize;
use serde::Serialize;
#[cfg(not(target_os = "android"))]
use std::sync::Mutex;
use tauri::{plugin::TauriPlugin, Manager, Runtime};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.sakti_dev.sakti_pos.auth";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub struct SaveTokenArgs {
    pub token: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
struct AuthTokenResponse {
    token: Option<String>,
}

/// Which slot a token lives in: the cloud user session or the device token.
/// The Android plugin keeps one encrypted preference key per slot.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum TokenSlot {
    Session,
    Device,
}

impl TokenSlot {
    fn mobile_method(self, action: &str) -> String {
        match self {
            TokenSlot::Session => format!("{}Token", action),
            TokenSlot::Device => format!("{}DeviceToken", action),
        }
    }
}

pub struct AuthTokenStore<R: Runtime> {
    #[cfg(target_os = "android")]
    mobile_plugin_handle: tauri::plugin::PluginHandle<R>,
    #[cfg(not(target_os = "android"))]
    session_token: Mutex<Option<String>>,
    #[cfg(not(target_os = "android"))]
    device_token: Mutex<Option<String>>,
    #[cfg(not(target_os = "android"))]
    _marker: std::marker::PhantomData<fn() -> R>,
}

impl<R: Runtime> AuthTokenStore<R> {
    fn save_token(&self, slot: TokenSlot, token: String) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            return self
                .mobile_plugin_handle
                .run_mobile_plugin(
                    slot.mobile_method("save"),
                    SaveTokenArgs { token },
                )
                .map_err(|error| error.to_string());
        }

        #[cfg(not(target_os = "android"))]
        {
            let stored_token = match slot {
                TokenSlot::Session => &self.session_token,
                TokenSlot::Device => &self.device_token,
            };
            let mut stored_token = stored_token
                .lock()
                .map_err(|_| "Auth token memory store lock was poisoned".to_string())?;
            *stored_token = Some(token);
            Ok(())
        }
    }

    fn get_token(&self, slot: TokenSlot) -> Result<Option<String>, String> {
        #[cfg(target_os = "android")]
        {
            return self
                .mobile_plugin_handle
                .run_mobile_plugin(slot.mobile_method("get"), serde_json::json!({}))
                .map(|response: AuthTokenResponse| response.token)
                .map_err(|error| error.to_string());
        }

        #[cfg(not(target_os = "android"))]
        {
            let stored_token = match slot {
                TokenSlot::Session => &self.session_token,
                TokenSlot::Device => &self.device_token,
            };
            let stored_token = stored_token
                .lock()
                .map_err(|_| "Auth token memory store lock was poisoned".to_string())?;
            Ok(stored_token.clone())
        }
    }

    fn clear_token(&self, slot: TokenSlot) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            return self
                .mobile_plugin_handle
                .run_mobile_plugin(slot.mobile_method("clear"), serde_json::json!({}))
                .map_err(|error| error.to_string());
        }

        #[cfg(not(target_os = "android"))]
        {
            let stored_token = match slot {
                TokenSlot::Session => &self.session_token,
                TokenSlot::Device => &self.device_token,
            };
            let mut stored_token = stored_token
                .lock()
                .map_err(|_| "Auth token memory store lock was poisoned".to_string())?;
            *stored_token = None;
            Ok(())
        }
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("auth-token")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let mobile_plugin_handle =
                    api.register_android_plugin(PLUGIN_IDENTIFIER, "AuthTokenPlugin")?;
                app.manage(AuthTokenStore::<R> {
                    mobile_plugin_handle,
                });
            }

            #[cfg(not(target_os = "android"))]
            {
                let _ = api;
                app.manage(AuthTokenStore::<R> {
                    session_token: Mutex::new(None),
                    device_token: Mutex::new(None),
                    _marker: std::marker::PhantomData,
                });
            }

            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn save_auth_token<R: Runtime>(
    app: tauri::AppHandle<R>,
    token: String,
) -> Result<(), String> {
    app.state::<AuthTokenStore<R>>()
        .save_token(TokenSlot::Session, token)
}

#[tauri::command]
pub async fn get_auth_token<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> Result<Option<String>, String> {
    app.state::<AuthTokenStore<R>>().get_token(TokenSlot::Session)
}

#[tauri::command]
pub async fn clear_auth_token<R: Runtime>(app: tauri::AppHandle<R>) -> Result<(), String> {
    app.state::<AuthTokenStore<R>>()
        .clear_token(TokenSlot::Session)
}

#[tauri::command]
pub async fn save_device_token<R: Runtime>(
    app: tauri::AppHandle<R>,
    token: String,
) -> Result<(), String> {
    app.state::<AuthTokenStore<R>>()
        .save_token(TokenSlot::Device, token)
}

#[tauri::command]
pub async fn get_device_token<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> Result<Option<String>, String> {
    app.state::<AuthTokenStore<R>>().get_token(TokenSlot::Device)
}

#[tauri::command]
pub async fn clear_device_token<R: Runtime>(app: tauri::AppHandle<R>) -> Result<(), String> {
    app.state::<AuthTokenStore<R>>()
        .clear_token(TokenSlot::Device)
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use std::sync::Mutex;

    #[test]
    fn save_token_args_serialize_for_kotlin_bridge() {
        let args = super::SaveTokenArgs {
            token: "session-1".to_string(),
        };

        assert_eq!(
            serde_json::to_value(args).expect("args should serialize"),
            json!({ "token": "session-1" })
        );
    }

    #[test]
    fn mobile_method_names_match_kotlin_commands() {
        assert_eq!(super::TokenSlot::Session.mobile_method("save"), "saveToken");
        assert_eq!(super::TokenSlot::Session.mobile_method("get"), "getToken");
        assert_eq!(super::TokenSlot::Session.mobile_method("clear"), "clearToken");
        assert_eq!(
            super::TokenSlot::Device.mobile_method("save"),
            "saveDeviceToken"
        );
        assert_eq!(
            super::TokenSlot::Device.mobile_method("get"),
            "getDeviceToken"
        );
        assert_eq!(
            super::TokenSlot::Device.mobile_method("clear"),
            "clearDeviceToken"
        );
    }

    #[test]
    fn desktop_store_keeps_slots_independent() {
        let store = super::AuthTokenStore::<tauri::Wry> {
            session_token: Mutex::new(None),
            device_token: Mutex::new(None),
            _marker: std::marker::PhantomData,
        };

        store
            .save_token(super::TokenSlot::Session, "session-1".to_string())
            .unwrap();
        store
            .save_token(super::TokenSlot::Device, "sakti_dev_abc".to_string())
            .unwrap();

        assert_eq!(
            store.get_token(super::TokenSlot::Session).unwrap(),
            Some("session-1".to_string())
        );
        assert_eq!(
            store.get_token(super::TokenSlot::Device).unwrap(),
            Some("sakti_dev_abc".to_string())
        );

        store.clear_token(super::TokenSlot::Session).unwrap();
        assert_eq!(store.get_token(super::TokenSlot::Session).unwrap(), None);
        assert_eq!(
            store.get_token(super::TokenSlot::Device).unwrap(),
            Some("sakti_dev_abc".to_string())
        );
    }
}

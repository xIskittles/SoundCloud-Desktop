#![cfg(target_os = "android")]

use crate::rt::AppHandle;

pub mod visibility {
    use super::AppHandle;

    pub fn show_main(_app: &AppHandle) {}

    pub fn pages_hidden() -> bool {
        false
    }

    #[tauri::command]
    pub fn show_main_window(_app: AppHandle) {}
}

pub mod updater {
    pub fn install_label() -> String {
        "apk".to_string()
    }
}

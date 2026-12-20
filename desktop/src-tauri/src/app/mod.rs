#[cfg(target_os = "android")]
mod android_stubs;
#[cfg(not(target_os = "android"))]
pub mod app_icon;
#[cfg(not(target_os = "android"))]
pub mod autostart;
#[cfg(not(target_os = "android"))]
pub mod close_action;
pub mod deep_link;
#[cfg(not(target_os = "android"))]
pub mod desktop_wallpaper;
pub mod diagnostics;
#[cfg(not(target_os = "android"))]
pub mod hotkeys;
pub mod launch_flags;
pub mod log_sink;
pub mod navigation;
#[cfg(not(target_os = "android"))]
pub mod popover;
#[cfg(not(target_os = "android"))]
pub mod popover_position;
#[cfg(not(target_os = "android"))]
pub mod render_mode;
#[cfg(not(target_os = "android"))]
pub mod restart;
#[cfg(not(target_os = "android"))]
pub mod storage;
pub mod store_files;
#[cfg(not(target_os = "android"))]
pub mod taskbar;
pub mod themes;
#[cfg(not(target_os = "android"))]
pub mod tray;
#[cfg(not(target_os = "android"))]
mod tray_dot;
#[cfg(not(target_os = "android"))]
pub mod tray_labels;
#[cfg(not(target_os = "android"))]
pub mod updater;
#[cfg(target_os = "android")]
pub use android_stubs::updater;
#[cfg(not(target_os = "android"))]
pub mod visibility;
#[cfg(target_os = "android")]
pub use android_stubs::visibility;
#[cfg(not(target_os = "android"))]
pub mod webview_data;
#[cfg(windows)]
pub mod webview2;

#[cfg(not(feature = "chat-lab"))]
pub const APP_IDENTIFIER: &str = "com.soundcloud.desktop";
#[cfg(feature = "chat-lab")]
pub const APP_IDENTIFIER: &str = "com.soundcloud.desktop.lab";

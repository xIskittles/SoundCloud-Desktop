#[cfg(not(target_os = "android"))]
pub mod audio_route;
pub mod byte_range;
#[cfg(not(target_os = "android"))]
pub mod call;
pub mod call_nodes;
pub mod dns;
pub mod edge;
pub mod fail;
pub mod fetch;
#[cfg(test)]
mod h2_server;
pub mod health;
pub mod image_cache;
#[cfg(not(target_os = "android"))]
pub mod netcheck;
pub mod pace;
#[cfg(not(target_os = "android"))]
pub mod pro;
pub mod proxy;
#[cfg(not(target_os = "android"))]
pub mod proxy_server;
pub mod relay_speed;
pub mod server;
#[cfg(not(target_os = "android"))]
pub mod static_server;
pub mod system_proxy;
pub mod traced;
pub mod wallpapers;

#[cfg(target_os = "android")]
pub mod pro {
    pub const MOST_BODY: usize = 1024 * 1024;

    #[derive(Clone)]
    pub struct Asked {
        pub method: String,
        pub url: String,
        pub headers: Vec<(String, String)>,
        pub body: Option<Vec<u8>>,
    }

    pub struct Probed {
        pub ok: bool,
        pub bytes: usize,
        pub ms: u32,
    }

    pub async fn whole(_host: &str, _asked: Asked) -> Result<(u16, Vec<u8>), String> {
        Err("pro gateway is unavailable on android".to_string())
    }

    pub async fn carries(_host: &str) -> Probed {
        Probed {
            ok: false,
            bytes: 0,
            ms: 0,
        }
    }

    pub async fn answers(_host: &str) -> Probed {
        Probed {
            ok: false,
            bytes: 0,
            ms: 0,
        }
    }

    pub async fn reachable() -> bool {
        false
    }
}

#[cfg(target_os = "android")]
pub mod netcheck {
    use std::path::PathBuf;
    use std::time::Duration;

    use serde::{Deserialize, Serialize};
    use tokio::runtime::Handle;

    use crate::rt::AppHandle;

    pub mod model {
        use serde::{Deserialize, Serialize};

        #[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase")]
        pub enum Role {
            Primary,
            Failover,
            Hedge,
        }

        impl Role {
            pub fn of_index(index: usize) -> Self {
                if index == 0 {
                    Self::Primary
                } else {
                    Self::Failover
                }
            }

            pub fn as_str(self) -> &'static str {
                match self {
                    Self::Primary => "primary",
                    Self::Failover => "failover",
                    Self::Hedge => "hedge",
                }
            }
        }
    }

    pub mod paths {
        use std::time::{Duration, SystemTime, UNIX_EPOCH};

        pub fn now_ms() -> u64 {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |elapsed| elapsed.as_millis() as u64)
        }

        pub fn millis(elapsed: Duration) -> u32 {
            elapsed.as_millis().min(u32::MAX as u128) as u32
        }
    }

    pub mod route {
        use serde_json::Value;
        use wreq::Client;

        pub async fn seen(_client: &Client, _node: &str) -> Option<Value> {
            None
        }

        pub fn lost_main(_seen: &Value) -> bool {
            false
        }
    }

    pub fn init(_app: AppHandle, _runtime: Handle, _data_dir: PathBuf) {}

    pub fn auto(_reason: &str) {}

    pub fn text_within(_age: Duration) -> Option<String> {
        None
    }

    #[tauri::command]
    pub async fn net_check_run() -> Result<serde_json::Value, String> {
        Err("network check is unavailable on android".to_string())
    }

    #[tauri::command]
    pub async fn net_status_verdict() -> Option<serde_json::Value> {
        None
    }

    #[tauri::command]
    pub fn net_check_auto(_reason: String) {}

    #[tauri::command]
    pub fn net_check_last() -> Option<serde_json::Value> {
        None
    }

    #[tauri::command]
    pub fn net_check_report_text() -> Result<String, String> {
        Err("no network check yet".to_string())
    }
}

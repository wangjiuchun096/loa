use serde::Serialize;
use std::net::TcpStream;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, RunEvent, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_shell::{process::CommandChild, ShellExt};
use tauri_plugin_updater::UpdaterExt;

const DAEMON_HOST: &str = "127.0.0.1";
const DAEMON_PORT: u16 = 4318;

struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    mode: Mutex<String>,
}

struct TrayMenuState {
    open_item: MenuItem<tauri::Wry>,
    quit_item: MenuItem<tauri::Wry>,
}

fn tray_labels_for_locale(locale: &str) -> (&'static str, &'static str, &'static str) {
    let lower = locale.trim().to_ascii_lowercase();
    if lower.starts_with("zh-tw")
        || lower.starts_with("zh-hant")
        || lower.starts_with("zh-hk")
        || lower.starts_with("zh-mo")
    {
        ("開啟 LOA", "結束 LOA", "LOA — 本地 AI 資產控制中心")
    } else if lower.starts_with("zh") {
        ("打开 LOA", "退出 LOA", "LOA — 本地 AI 资产控制中心")
    } else {
        ("Open LOA", "Quit LOA", "LOA — Local AI Asset Control Plane")
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopStatus {
    daemon_url: String,
    sidecar_mode: String,
    autostart_enabled: bool,
    cli_symlink_path: Option<String>,
    bundled_engine_path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallCliResult {
    link_path: String,
    target_path: String,
    message: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopUpdateInfo {
    update_available: bool,
    version: Option<String>,
    notes: Option<String>,
    message: String,
}

fn is_daemon_port_open() -> bool {
    let addr = format!("{DAEMON_HOST}:{DAEMON_PORT}");
    addr.parse()
        .ok()
        .and_then(|sock| TcpStream::connect_timeout(&sock, Duration::from_millis(250)).ok())
        .is_some()
}

fn resolve_bundled_engine_path() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    // In a bundled macOS .app, Tauri places the sidecar next to the main binary as `loa-engine`.
    // In `tauri dev`, fallback to the target-triple name inside `binaries/`.
    let direct = dir.join("loa-engine");
    if direct.exists() {
        return Some(direct);
    }
    let arch_triple = if cfg!(target_arch = "aarch64") {
        "loa-engine-aarch64-apple-darwin"
    } else {
        "loa-engine-x86_64-apple-darwin"
    };
    let dev_candidate = dir.join(arch_triple);
    if dev_candidate.exists() {
        return Some(dev_candidate);
    }
    None
}

fn default_cli_link_path() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    Some(PathBuf::from(home).join(".local").join("bin").join("loa"))
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn spawn_or_attach_sidecar(app: &AppHandle) {
    let state = app.state::<SidecarState>();

    // If a LaunchAgent or external daemon is already listening on 127.0.0.1:4318, attach cleanly.
    if is_daemon_port_open() {
        if let Ok(mut mode) = state.mode.lock() {
            *mode = "external_daemon".to_string();
        }
        return;
    }

    let sidecar_cmd = match app.shell().sidecar("loa-engine") {
        Ok(cmd) => cmd.args([
            "daemon",
            "start",
            "--foreground",
            "--host",
            DAEMON_HOST,
            "--port",
            &DAEMON_PORT.to_string(),
        ]),
        Err(err) => {
            eprintln!("[loa-desktop] Failed to resolve loa-engine sidecar: {err}");
            if let Ok(mut mode) = state.mode.lock() {
                *mode = format!("sidecar_error: {err}");
            }
            return;
        }
    };

    match sidecar_cmd.spawn() {
        Ok((_rx, child)) => {
            if let Ok(mut guard) = state.child.lock() {
                *guard = Some(child);
            }
            if let Ok(mut mode) = state.mode.lock() {
                *mode = "managed_sidecar".to_string();
            }
        }
        Err(err) => {
            eprintln!("[loa-desktop] Failed to spawn loa-engine sidecar: {err}");
            if let Ok(mut mode) = state.mode.lock() {
                *mode = format!("spawn_error: {err}");
            }
        }
    }
}

fn stop_managed_sidecar(app: &AppHandle) {
    let state = app.state::<SidecarState>();
    let child_opt = state.child.lock().ok().and_then(|mut g| g.take());
    if let Some(child) = child_opt {
        let _ = child.kill();
    }
}

#[tauri::command]
fn get_desktop_status(app: AppHandle) -> DesktopStatus {
    let state = app.state::<SidecarState>();
    let sidecar_mode = state
        .mode
        .lock()
        .map(|s| s.clone())
        .unwrap_or_else(|_| "unknown".to_string());
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let cli_symlink_path = default_cli_link_path()
        .filter(|p| p.exists())
        .map(|p| p.display().to_string());
    let bundled_engine_path = resolve_bundled_engine_path().map(|p| p.display().to_string());

    DesktopStatus {
        daemon_url: format!("http://{DAEMON_HOST}:{DAEMON_PORT}"),
        sidecar_mode,
        autostart_enabled,
        cli_symlink_path,
        bundled_engine_path,
    }
}

#[tauri::command]
fn install_cli_symlink() -> Result<InstallCliResult, String> {
    let target = resolve_bundled_engine_path().ok_or_else(|| {
        "Bundled loa-engine binary not found inside app bundle. Run `pnpm run desktop:build` first."
            .to_string()
    })?;
    let link = default_cli_link_path().ok_or_else(|| "Could not resolve HOME directory.".to_string())?;
    if let Some(parent) = link.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create {}: {e}", parent.display()))?;
    }
    if link.exists() || link.symlink_metadata().is_ok() {
        std::fs::remove_file(&link)
            .map_err(|e| format!("Failed to replace existing {}: {e}", link.display()))?;
    }
    #[cfg(unix)]
    std::os::unix::fs::symlink(&target, &link)
        .map_err(|e| format!("Failed to create symlink {}: {e}", link.display()))?;

    let link_str = link.display().to_string();
    let target_str = target.display().to_string();
    Ok(InstallCliResult {
        link_path: link_str.clone(),
        target_path: target_str.clone(),
        message: format!(
            "Linked `loa` CLI at {link_str} -> {target_str}\nEnsure ~/.local/bin is in your PATH."
        ),
    })
}

#[tauri::command]
fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|e| e.to_string())?;
    } else {
        manager.disable().map_err(|e| e.to_string())?;
    }
    Ok(manager.is_enabled().unwrap_or(enabled))
}

#[tauri::command]
fn open_loa_home(app: AppHandle) -> Result<(), String> {
    let home = std::env::var_os("HOME").ok_or_else(|| "HOME not set".to_string())?;
    let loa_home = PathBuf::from(home).join(".loa");
    let _ = std::fs::create_dir_all(&loa_home);
    app.opener()
        .open_path(loa_home.display().to_string(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Only http:// and https:// URLs are allowed.".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_tray_locale(app: AppHandle, locale: String) -> Result<(), String> {
    let (open_text, quit_text, tooltip) = tray_labels_for_locale(&locale);
    if let Some(menu_state) = app.try_state::<TrayMenuState>() {
        menu_state
            .open_item
            .set_text(open_text)
            .map_err(|e| e.to_string())?;
        menu_state
            .quit_item
            .set_text(quit_text)
            .map_err(|e| e.to_string())?;
    }
    if let Some(tray) = app.tray_by_id("loa-tray") {
        let _ = tray.set_tooltip(Some(tooltip));
    }
    Ok(())
}

#[tauri::command]
async fn check_desktop_update(app: AppHandle) -> Result<DesktopUpdateInfo, String> {
    let pubkey = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|v| v.get("pubkey"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if pubkey.is_empty() {
        return Err("UPDATER_UNSIGNED: Native signed updater pubkey is not configured.".to_string());
    }

    let updater = app.updater().map_err(|e| {
        format!("Updater is not configured (set signing pubkey in tauri.conf.json for signed releases): {e}")
    })?;

    match updater.check().await {
        Ok(Some(update)) => {
            let version = update.version.clone();
            let notes = update.body.clone();
            update
                .download_and_install(|_, _| {}, || {})
                .await
                .map_err(|e| format!("Failed to download/install update v{version}: {e}"))?;
            Ok(DesktopUpdateInfo {
                update_available: true,
                version: Some(version.clone()),
                notes,
                message: format!("Installed v{version}. Restart LOA to apply."),
            })
        }
        Ok(None) => Ok(DesktopUpdateInfo {
            update_available: false,
            version: None,
            notes: None,
            message: "LOA is already on the latest release.".to_string(),
        }),
        Err(err) => Err(format!("Update check failed: {err}")),
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .manage(SidecarState {
            child: Mutex::new(None),
            mode: Mutex::new("starting".to_string()),
        })
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            get_desktop_status,
            install_cli_symlink,
            set_autostart_enabled,
            open_loa_home,
            open_external_url,
            check_desktop_update,
            set_tray_locale,
        ])
        .setup(|app| {
            let handle = app.handle();
            spawn_or_attach_sidecar(handle);

            // Native macOS Menu Bar Tray
            let open_item = MenuItem::with_id(app, "open", "Open LOA", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit LOA", true, None::<&str>)?;

            let menu = Menu::with_items(app, &[&open_item, &sep, &quit_item])?;
            app.manage(TrayMenuState {
                open_item: open_item.clone(),
                quit_item: quit_item.clone(),
            });

            let tray_icon = tauri::include_image!("icons/tray-icon.png");
            let tray_builder = TrayIconBuilder::with_id("loa-tray")
                .icon_templated(tray_icon)
                .menu(&menu)
                .tooltip("LOA — Local AI Asset Control Plane")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "quit" => {
                        stop_managed_sidecar(app);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep background daemon & menu bar alive when closing the main window
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building LOA desktop application");

    app.run(|app_handle, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => {
            show_main_window(app_handle);
        }
        RunEvent::Exit => {
            stop_managed_sidecar(app_handle);
        }
        _ => {}
    });
}

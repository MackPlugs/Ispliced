// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod helper;
mod keydet;
mod library;
mod rhythm;
mod updater;

use tauri::Manager;

fn main() {
    // WebKitGTK's DMA-BUF renderer fails on many Linux GPU setups (notably NVIDIA
    // and some Wayland compositors), leaving the window completely blank. Fall
    // back to the older renderer unless the user has explicitly chosen otherwise.
    // This must happen before any threads are spawned (set_var isn't thread-safe).
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_shell::init())
        .on_window_event(|window, event| {
            // The hidden search webview must not keep the process alive after
            // the user closes the main application window.
            if window.label() == "main"
                && matches!(event, tauri::WindowEvent::CloseRequested { .. })
            {
                window.app_handle().exit(0);
            }
        })
        .setup(|app| {
            // Create this before the frontend starts. The config loader and
            // writer can then safely access config.json through the fs plugin.
            std::fs::create_dir_all(app.path().app_config_dir()?)?;

            // Splice's GraphQL endpoint sits behind Cloudflare Bot Management, which
            // rejects non-browser clients. The hidden helper webview loads the API's
            // own origin, fetches same-origin, and relays requests over Tauri events.
            // See `helper.rs`, `capabilities/splice-helper.json` and `splice-helper.js`.
            helper::create(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            files::write_sample_file,
            files::file_exists,
            files::dir_exists,
            keydet::plan_loop_labels,
            keydet::apply_loop_labels,
            keydet::analyze_local_loop,
            library::scan_library,
            library::cancel_library_scan,
            library::load_library,
            library::set_library_favorite,
            library::find_similar,
            updater::fetch_releases,
            updater::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

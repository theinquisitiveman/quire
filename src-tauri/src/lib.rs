use std::sync::Mutex;
use tauri::{Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The book waiting to be laid out by the print window (JSON from the front end).
#[derive(Default)]
struct PrintJob(Mutex<Option<String>>);

const PRINT_LABEL: &str = "print";

/// Opens (or reopens) the print window for a book. The macOS web view ignores
/// `window.print()`, so printing goes through this window and `print_this_window`.
#[tauri::command]
fn open_print_window(app: tauri::AppHandle, job: State<PrintJob>, payload: String, title: String) -> Result<(), String> {
  *job.0.lock().map_err(|e| e.to_string())? = Some(payload);
  if let Some(existing) = app.get_webview_window(PRINT_LABEL) {
    existing.close().map_err(|e| e.to_string())?;
  }
  WebviewWindowBuilder::new(&app, PRINT_LABEL, WebviewUrl::App("index.html#print".into()))
    .title(format!("{title} — Print"))
    .inner_size(900.0, 1000.0)
    .build()
    .map_err(|e| e.to_string())?;
  Ok(())
}

/// Hands the waiting book to the print window, once.
#[tauri::command]
fn take_print_job(job: State<PrintJob>) -> Result<String, String> {
  job.0.lock().map_err(|e| e.to_string())?.take().ok_or_else(|| "Nothing to print.".into())
}

/// Shows the native print dialog (with "Save as PDF") for the calling window.
#[tauri::command]
fn print_this_window(window: WebviewWindow) -> Result<(), String> {
  window.print().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .manage(PrintJob::default())
    .invoke_handler(tauri::generate_handler![open_print_window, take_print_job, print_this_window])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}

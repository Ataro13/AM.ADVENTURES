use std::fs;
use std::path::Path;

/// Writes the serialized `project.json` document to an absolute path chosen
/// in the native save dialog. Returns an error string for the JS side.
#[tauri::command]
fn save_project_file(path: String, contents: String) -> Result<(), String> {
    fs::write(Path::new(&path), contents)
        .map_err(|e| format!("Failed to write project file '{path}': {e}"))
}

/// Reads a `project.json` document chosen in the native open dialog.
#[tauri::command]
fn read_project_file(path: String) -> Result<String, String> {
    fs::read_to_string(Path::new(&path))
        .map_err(|e| format!("Failed to read project file '{path}': {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_project_file, read_project_file])
        .run(tauri::generate_context!())
        .expect("error while running AM.ADVENTURE");
}

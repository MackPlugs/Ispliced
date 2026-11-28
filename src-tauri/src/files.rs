use std::fs::{self, File};
use std::path::{Component, Path, PathBuf};

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request};

/// Resolves `relative_path` under `base_dir` and creates its parent folders.
fn prepare_target(base_dir: &str, relative_path: &str) -> Result<PathBuf, String> {
    let relative = Path::new(relative_path);
    if relative.is_absolute()
        || relative.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err("The sample path must stay inside the sample folder.".into());
    }

    let full_path = PathBuf::from(base_dir).join(relative);
    let parent = full_path
        .parent()
        .ok_or("Failed to determine parent directory")?;

    fs::create_dir_all(parent)
        .map_err(|e| format!("Failed to create directories for {}: {e}", parent.display()))?;

    Ok(full_path)
}

fn header(request: &Request<'_>, name: &str) -> Result<String, String> {
    let value = request
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| format!("Missing {name} header"))?;

    percent_decode_str(value)
        .decode_utf8()
        .map(|decoded| decoded.into_owned())
        .map_err(|error| format!("Invalid {name} header: {error}"))
}

#[tauri::command]
pub async fn write_sample_file(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(buffer) = request.body() else {
        return Err("Expected the audio as a raw request body.".into());
    };

    let base_dir = header(&request, "x-ispliced-base-dir")?;
    let relative_path = header(&request, "x-ispliced-relative-path")?;
    let atomic = request.headers().contains_key("x-ispliced-atomic");
    let buffer = buffer.clone();

    tauri::async_runtime::spawn_blocking(move || {
        write_sample_file_bytes(&base_dir, &relative_path, &buffer, atomic)
    })
    .await
    .map_err(|error| error.to_string())?
}

fn write_sample_file_bytes(
    base_dir: &str,
    relative_path: &str,
    buffer: &[u8],
    atomic: bool,
) -> Result<(), String> {
    if !relative_path.ends_with(".wav") {
        return Err("The relative path must end with .wav".into());
    }

    let full_path = prepare_target(base_dir, relative_path)?;
    if !atomic {
        return fs::write(&full_path, buffer)
            .map_err(|e| format!("Failed to write to {}: {e}", full_path.display()));
    }

    let temporary = full_path.with_extension("wav.part");
    fs::write(&temporary, buffer)
        .map_err(|e| format!("Failed to write to {}: {e}", temporary.display()))?;

    if full_path.exists() {
        fs::remove_file(&full_path)
            .map_err(|e| format!("Failed to replace {}: {e}", full_path.display()))?;
    }

    fs::rename(&temporary, &full_path).map_err(|error| {
        let _ = fs::remove_file(&temporary);
        format!("Failed to finish {}: {error}", full_path.display())
    })
}

#[tauri::command]
pub async fn file_exists(base_dir: String, relative_path: String) -> Result<bool, String> {
    Ok(PathBuf::from(base_dir).join(relative_path).exists())
}

#[tauri::command]
pub async fn dir_exists(path: String) -> Result<bool, String> {
    Ok(!path.trim().is_empty() && PathBuf::from(path).is_dir())
}

#[tauri::command]
pub async fn create_placeholder_file(base_dir: String, relative_path: String) -> Result<(), String> {
    let full_path = prepare_target(&base_dir, &relative_path)?;

    File::create(&full_path)
        .map(|_| ())
        .map_err(|e| format!("Failed to create file {}: {e}", full_path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let directory = std::env::temp_dir().join(format!("ispliced-files-{label}-{stamp}"));
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    #[test]
    fn writes_directly_when_atomic_is_off() {
        let directory = temp_dir("direct");
        write_sample_file_bytes(
            directory.to_str().unwrap(),
            "Pack/kick.wav",
            b"audio",
            false,
        )
        .unwrap();

        assert_eq!(
            fs::read(directory.join("Pack/kick.wav")).unwrap(),
            b"audio"
        );
        assert!(!directory.join("Pack/kick.wav.part").exists());
        fs::remove_dir_all(directory).ok();
    }

    #[test]
    fn replaces_the_file_without_leaving_a_partial() {
        let directory = temp_dir("atomic");
        let base = directory.to_str().unwrap();
        write_sample_file_bytes(base, "Pack/kick.wav", b"old", false).unwrap();
        write_sample_file_bytes(base, "Pack/kick.wav", b"new", true).unwrap();

        assert_eq!(fs::read(directory.join("Pack/kick.wav")).unwrap(), b"new");
        assert!(!directory.join("Pack/kick.wav.part").exists());
        fs::remove_dir_all(directory).ok();
    }

    #[test]
    fn rejects_paths_that_escape_the_sample_folder() {
        let directory = temp_dir("escape");
        let base = directory.to_str().unwrap();

        assert!(write_sample_file_bytes(base, "../evil.wav", b"x", false).is_err());
        assert!(write_sample_file_bytes(base, "Pack/../../evil.wav", b"x", false).is_err());
        assert!(write_sample_file_bytes(base, "Pack/kick.mp3", b"x", false).is_err());
        fs::remove_dir_all(directory).ok();
    }
}

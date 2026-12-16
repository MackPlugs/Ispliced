use std::fs;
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
    if !relative_path.to_ascii_lowercase().ends_with(".wav") {
        return Err("The relative path must end with .wav".into());
    }

    let full_path = prepare_target(base_dir, relative_path)?;
    if !atomic {
        return write_new_file(&full_path, buffer);
    }

    let temporary = full_path.with_extension("wav.part");
    write_new_file(&temporary, buffer)?;

    if full_path.exists() {
        if let Err(error) = fs::remove_file(&full_path) {
            let _ = fs::remove_file(&temporary);
            return Err(format!("Failed to replace {}: {error}", full_path.display()));
        }
    }

    fs::rename(&temporary, &full_path).map_err(|error| {
        let _ = fs::remove_file(&temporary);
        format!("Failed to finish {}: {error}", full_path.display())
    })
}

/// Writes a complete file, removing any partial result when the write fails.
fn write_new_file(path: &Path, buffer: &[u8]) -> Result<(), String> {
    match fs::write(path, buffer) {
        Ok(()) => Ok(()),
        Err(error) => {
            let _ = fs::remove_file(path);
            Err(format!("Failed to write to {}: {error}", path.display()))
        }
    }
}

/// A zero-length file is either a leftover from a failed download or a stale placeholder.
fn file_exists_on_disk(base_dir: &str, relative_path: &str) -> bool {
    let full_path = PathBuf::from(base_dir).join(relative_path);
    fs::metadata(full_path)
        .map(|meta| meta.is_file() && meta.len() > 0)
        .unwrap_or(false)
}

#[tauri::command]
pub async fn file_exists(base_dir: String, relative_path: String) -> Result<bool, String> {
    Ok(file_exists_on_disk(&base_dir, &relative_path))
}

#[tauri::command]
pub async fn dir_exists(path: String) -> Result<bool, String> {
    Ok(!path.trim().is_empty() && PathBuf::from(path).is_dir())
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

    #[test]
    fn accepts_an_uppercase_wav_extension() {
        let directory = temp_dir("uppercase");
        let base = directory.to_str().unwrap();
        write_sample_file_bytes(base, "Pack/KICK.WAV", b"audio", true).unwrap();
        assert_eq!(fs::read(directory.join("Pack/KICK.WAV")).unwrap(), b"audio");
        fs::remove_dir_all(directory).ok();
    }

    #[test]
    fn empty_files_do_not_count_as_saved_samples() {
        let directory = temp_dir("empty");
        let base = directory.to_str().unwrap();
        fs::write(directory.join("empty.wav"), b"").unwrap();
        fs::write(directory.join("full.wav"), b"audio").unwrap();

        assert!(!file_exists_on_disk(base, "empty.wav"));
        assert!(!file_exists_on_disk(base, "missing.wav"));
        assert!(file_exists_on_disk(base, "full.wav"));
        fs::remove_dir_all(directory).ok();
    }

    #[test]
    fn failed_writes_leave_no_partial_file() {
        let directory = temp_dir("fail");
        let base = directory.to_str().unwrap();
        // A directory where the file should go makes the write fail.
        fs::create_dir_all(directory.join("Pack/kick.wav")).unwrap();

        assert!(write_sample_file_bytes(base, "Pack/kick.wav", b"audio", false).is_err());
        assert!(fs::metadata(directory.join("Pack/kick.wav")).unwrap().is_dir());
        assert!(!directory.join("Pack/kick.wav.part").exists());
        fs::remove_dir_all(directory).ok();
    }
}

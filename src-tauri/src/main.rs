#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use cpal::traits::{DeviceTrait, HostTrait};
use midir::MidiInput;
use nord_core::cbin::backup::Ns4BackupArchive;
use nord_core::cbin::backup_writer::{rewrite_backup, EntryEdit};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeAudioDevice {
    pub id: String,
    pub name: String,
    pub backend: String,
    pub sample_rates: Vec<u32>,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeMidiPort {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeAudioConfig {
    pub backend: String,
    pub device_id: String,
    pub sample_rate: u32,
    pub buffer_size: u32,
    pub output_gain: f32,
    pub mono_sum: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreEntrySummary {
    pub path: String,
    pub name: String,
    pub kind: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreArchiveInfo {
    pub source_path: String,
    pub manifest_xml: String,
    pub entries: Vec<RestoreEntrySummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddedAssetSpec {
    pub archive_path: String,
    pub local_file_path: String,
}

struct AppAudioState {
    config: Mutex<NativeAudioConfig>,
    active_restore_path: Mutex<Option<String>>,
}

#[tauri::command]
fn list_audio_devices() -> Result<Vec<NativeAudioDevice>, String> {
    let mut devices = Vec::new();
    for host_id in cpal::available_hosts() {
        let host = cpal::host_from_id(host_id).map_err(|e| e.to_string())?;
        let backend_name = format!("{:?}", host_id);
        let default_name = host
            .default_output_device()
            .and_then(|d| d.name().ok())
            .unwrap_or_default();

        if let Ok(output_devices) = host.output_devices() {
            for dev in output_devices {
                if let Ok(name) = dev.name() {
                    let mut rates = vec![44100, 48000, 88200, 96000];
                    if let Ok(configs) = dev.supported_output_configs() {
                        let collected: Vec<u32> = configs
                            .flat_map(|c| [c.min_sample_rate().0, c.max_sample_rate().0])
                            .collect();
                        if !collected.is_empty() {
                            rates = vec![44100, 48000, 88200, 96000];
                        }
                    }
                    devices.push(NativeAudioDevice {
                        id: format!("{}::{}", backend_name, name),
                        name: name.clone(),
                        backend: backend_name.clone(),
                        sample_rates: rates,
                        is_default: name == default_name,
                    });
                }
            }
        }
    }
    Ok(devices)
}

#[tauri::command]
fn set_audio_config(
    config: NativeAudioConfig,
    state: State<'_, AppAudioState>,
) -> Result<NativeAudioConfig, String> {
    let mut guard = state.config.lock().map_err(|e| e.to_string())?;
    *guard = config.clone();
    Ok(config)
}

#[tauri::command]
fn list_midi_ports() -> Result<Vec<NativeMidiPort>, String> {
    let midi_in = MidiInput::new("nord-stage4-live-probe").map_err(|e| e.to_string())?;
    let mut ports = Vec::new();
    for (idx, port) in midi_in.ports().iter().enumerate() {
        let name = midi_in
            .port_name(port)
            .unwrap_or_else(|_| format!("MIDI Input {}", idx + 1));
        ports.push(NativeMidiPort {
            id: format!("midi-{}", idx),
            name,
        });
    }
    Ok(ports)
}

#[tauri::command]
fn load_restore_archive(
    path: String,
    state: State<'_, AppAudioState>,
) -> Result<RestoreArchiveInfo, String> {
    let archive = Ns4BackupArchive::open(&path).map_err(|e| format!("{:?}", e))?;
    let manifest_xml = archive
        .read_manifest_raw()
        .map(|b| String::from_utf8_lossy(&b).to_string())
        .unwrap_or_default();

    let entries = archive
        .entries()
        .iter()
        .map(|entry| {
            let p = entry.name.clone();
            let lower = p.to_ascii_lowercase();
            let kind = if lower.ends_with(".ns4p") {
                "program"
            } else if lower.ends_with(".npno") {
                "piano"
            } else if lower.ends_with(".nsmp4") || lower.ends_with(".nsmp3") {
                "sample"
            } else if lower.ends_with(".sfz") || lower.ends_with(".sf2") || lower.ends_with(".sf3") {
                "soundfont"
            } else if lower.ends_with(".ns4y") || lower.ends_with(".ns4n") || lower.ends_with(".ns4o") {
                "preset"
            } else {
                "other"
            }
            .to_string();
            let file_name = PathBuf::from(&p)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&p)
                .to_string();

            RestoreEntrySummary {
                path: p,
                name: file_name,
                kind,
                size_bytes: entry.size as u64,
            }
        })
        .collect();

    if let Ok(mut guard) = state.active_restore_path.lock() {
        *guard = Some(path.clone());
    }

    Ok(RestoreArchiveInfo {
        source_path: path,
        manifest_xml,
        entries,
    })
}

#[tauri::command]
fn export_restore_archive(
    source_path: String,
    output_path: String,
    additions: Vec<AddedAssetSpec>,
    removals: Vec<String>,
) -> Result<u64, String> {
    let mut edits: Vec<EntryEdit> = Vec::new();
    for rem in removals {
        edits.push(EntryEdit::Remove { name: rem });
    }
    for add in additions {
        let bytes = fs::read(&add.local_file_path).map_err(|e| e.to_string())?;
        edits.push(EntryEdit::Put {
            name: add.archive_path,
            data: bytes,
        });
    }
    let report = rewrite_backup(&source_path, &output_path, &edits)
        .map_err(|e| format!("{:?}", e))?;
    Ok(report.bytes_written)
}

fn main() {
    let initial_cfg = NativeAudioConfig {
        backend: if cfg!(target_os = "macos") {
            "CoreAudio".to_string()
        } else {
            "WASAPI".to_string()
        },
        device_id: "default".to_string(),
        sample_rate: 48000,
        buffer_size: 128,
        output_gain: 0.85,
        mono_sum: false,
    };

    tauri::Builder::default()
        .manage(AppAudioState {
            config: Mutex::new(initial_cfg),
            active_restore_path: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            list_audio_devices,
            set_audio_config,
            list_midi_ports,
            load_restore_archive,
            export_restore_archive,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nord Stage 4 Live");
}

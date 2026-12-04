/*
 * Software Name : GitHub Security Alerts
 * SPDX-FileCopyrightText: Copyright (c) Orange
 * SPDX-License-Identifier: MIT
 * 
 * This software is distributed under the MIT,
 * see the "LICENSE.txt" file for more details or https://opensource.org/license/mit
 * 
 * Software description: A modern desktop application that monitors security vulnerabilities across your GitHub repositories in real-time.
 */

use std::fs;
use std::path::PathBuf;
use crate::models::AppConfig;
use tauri::Manager;

// ============================================================================
// Config File Management
// ============================================================================

pub fn get_config_path() -> PathBuf {
    let config_dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("github-security-alerts");

    fs::create_dir_all(&config_dir).ok();
    config_dir.join("config.json")
}

pub fn load_config() -> AppConfig {
    let path = get_config_path();
    if path.exists() {
        if let Ok(content) = fs::read_to_string(&path) {
            if let Ok(config) = serde_json::from_str(&content) {
                return config;
            }
        }
    }
    AppConfig::default()
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let path = get_config_path();
    let content = serde_json::to_string_pretty(config)
        .map_err(|e| e.to_string())?;
    fs::write(path, content).map_err(|e| e.to_string())?;
    Ok(())
}

// ============================================================================
// Refresh Interval Management
// ============================================================================

#[tauri::command]
pub fn get_refresh_interval(app: tauri::AppHandle) -> Result<u32, String> {
    use crate::state::AppState;
    
    let state = app.try_state::<AppState>().ok_or("No state")?;
    let config = state.config.lock().unwrap();
    Ok(config.refresh_interval_minutes)
}

#[tauri::command]
pub fn set_refresh_interval(app: tauri::AppHandle, minutes: u32) -> Result<(), String> {
    use crate::state::AppState;
    
    let state = app.try_state::<AppState>().ok_or("No state")?;
    let mut config = state.config.lock().unwrap();
    config.refresh_interval_minutes = minutes;
    save_config(&config)?;
    Ok(())
}

#[tauri::command]
pub fn get_launch_at_startup(app: tauri::AppHandle) -> Result<bool, String> {
    use crate::state::AppState;

    let state = app.try_state::<AppState>().ok_or("No state")?;
    let config = state.config.lock().map_err(|error| error.to_string())?;
    Ok(config.launch_at_startup)
}

#[tauri::command]
pub fn set_launch_at_startup(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    use crate::state::AppState;
    use tauri_plugin_autostart::ManagerExt;

    let state = app.try_state::<AppState>().ok_or("No state")?;
    let mut config = state.config.lock().map_err(|error| error.to_string())?;
    let previous = config.launch_at_startup;
    if previous == enabled {
        return Ok(());
    }

    config.launch_at_startup = enabled;
    if let Err(error) = save_config(&config) {
        config.launch_at_startup = previous;
        return Err(error);
    }

    let autostart_manager = app.autolaunch();
    let operation = if enabled {
        autostart_manager.enable()
    } else {
        autostart_manager.disable()
    };

    if let Err(error) = operation {
        config.launch_at_startup = previous;
        if let Err(persist_error) = save_config(&config) {
            return Err(format!(
                "Failed to update autostart: {error}; failed to restore the saved setting: {persist_error}"
            ));
        }
        return Err(format!("Failed to update autostart: {error}"));
    }

    Ok(())
}
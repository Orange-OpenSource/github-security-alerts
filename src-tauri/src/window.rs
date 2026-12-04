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

#[cfg(not(target_os = "macos"))]
use tauri::{LogicalSize, PhysicalPosition};

// ============================================================================
// Window Management
// ============================================================================

pub fn position_window_near_tray(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        position_macos_window_near_pointer(window)
    }

    #[cfg(not(target_os = "macos"))]
    {
        if let Ok(Some(monitor)) = window.primary_monitor() {
            let monitor_size = monitor.size();
            let monitor_position = monitor.position();
            let scale_factor = window.scale_factor().unwrap_or(1.0);

            // Logical size (will be scaled by DPI automatically by Tauri)
            let window_width = 420.0;
            let window_height = 700.0;
            let margin = 10i32;

            let taskbar_height = 48i32;
            let x = monitor_position.x + monitor_size.width as i32 - (window_width * scale_factor) as i32 - margin;
            let y = monitor_position.y + monitor_size.height as i32 - (window_height * scale_factor) as i32 - taskbar_height - margin;

            window.set_position(PhysicalPosition::new(x, y))?;
            window.set_size(LogicalSize::new(window_width, window_height))?;
        }

        Ok(())
    }
}

#[cfg(target_os = "macos")]
fn position_macos_window_near_pointer(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    use objc2_app_kit::{NSEvent, NSScreen, NSWindow};
    use objc2_foundation::{MainThreadMarker, NSPoint};

    let main_thread = MainThreadMarker::new()
        .ok_or_else(|| std::io::Error::other("Window positioning must run on the main thread"))?;
    let pointer = NSEvent::mouseLocation();
    let screens = NSScreen::screens(main_thread);

    let screen_frames = screens.iter().find_map(|screen| {
        let frame = screen.frame();
        let pointer_is_on_screen = pointer.x >= frame.origin.x
            && pointer.x <= frame.origin.x + frame.size.width
            && pointer.y >= frame.origin.y
            && pointer.y <= frame.origin.y + frame.size.height;

        pointer_is_on_screen.then(|| (frame, screen.visibleFrame()))
    });
    let (screen_frame, visible_frame) = screen_frames
        .or_else(|| {
            NSScreen::mainScreen(main_thread)
                .map(|screen| (screen.frame(), screen.visibleFrame()))
        })
        .ok_or_else(|| std::io::Error::other("No macOS screen is available"))?;

    let ns_window: &NSWindow = unsafe { &*window.ns_window()?.cast() };
    let window_width = ns_window.frame().size.width;
    let margin = 8.0;
    let min_x = screen_frame.origin.x + margin;
    let max_x = (screen_frame.origin.x + screen_frame.size.width - window_width - margin)
        .max(min_x);
    let x = (pointer.x - window_width / 2.0).clamp(min_x, max_x);
    let y = visible_frame.origin.y + visible_frame.size.height;

    ns_window.setFrameTopLeftPoint(NSPoint::new(x, y));
    Ok(())
}

// ============================================================================
// macOS Window Configuration
// ============================================================================

/// Configure the window for macOS tray-app behavior:
/// - Visible on all Spaces (never swept away by swipe gestures)
/// - Does not auto-hide when the app loses focus
#[cfg(target_os = "macos")]
pub fn set_macos_window_level(window: &tauri::WebviewWindow) {
    use objc2_app_kit::NSWindow;

    // Visible on all Spaces via Tauri native API
    // (sets NSWindowCollectionBehaviorCanJoinAllSpaces under the hood)
    let _ = window.set_visible_on_all_workspaces(true);

    // setHidesOnDeactivate is not exposed by Tauri — call via objc2-app-kit.
    // Prevents macOS from auto-hiding the window when the app loses focus.
    unsafe {
        let ns_window: &NSWindow = &*window
            .ns_window()
            .expect("Failed to get NSWindow handle")
            .cast();
        ns_window.setHidesOnDeactivate(false);
    }
}

#[cfg(not(target_os = "macos"))]
pub fn set_macos_window_level(_window: &tauri::WebviewWindow) {
    // No-op on non-macOS platforms
}

pub fn show_app_window(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::NSApplication;
        use objc2_foundation::MainThreadMarker;

        if let Some(main_thread) = MainThreadMarker::new() {
            NSApplication::sharedApplication(main_thread).activate();
        } else {
            eprintln!("Failed to activate app: window activation must run on the main thread");
        }
    }

    set_macos_window_level(window);
    if let Err(error) = position_window_near_tray(window) {
        eprintln!("Failed to position app window: {error}");
    }
    window.show()?;
    window.unminimize()?;
    window.set_focus()?;
    Ok(())
}

// ============================================================================
// Window Control Commands
// ============================================================================

#[tauri::command]
pub fn minimize_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| format!("Failed to hide window: {}", e))
}

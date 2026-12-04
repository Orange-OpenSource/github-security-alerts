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

import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, OnInit, OnDestroy } from '@angular/core';
import { TauriService, UpdateService } from '../../../core/services';

@Component({
  selector: 'app-settings-panel',
  templateUrl: './settings-panel.component.html',
  styleUrls: ['./settings-panel.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SettingsPanelComponent implements OnInit, OnDestroy {
  @Input() username: string | null = null;
  @Input() refreshInterval: number = 60; // in minutes

  @Output() logout = new EventEmitter<void>();
  @Output() refreshIntervalChange = new EventEmitter<number>();

  isWindows = false;
  isTauri = false;
  currentVersion = '';
  updateAvailable = false;
  isCheckingForUpdates = false;
  isInstallingUpdate = false;
  launchAtStartup = true;
  isLoadingLaunchAtStartup = true;
  isSavingLaunchAtStartup = false;
  launchAtStartupError: string | null = null;

  constructor(
    private tauriService: TauriService,
    public updateService: UpdateService
  ) {}

  async ngOnInit(): Promise<void> {
    this.isWindows = this.tauriService.isWindows();
    this.isTauri = this.tauriService.isTauri;
    await Promise.all([this.loadUpdateInfo(), this.loadLaunchAtStartup()]);
  }

  onLogout(): void {
    this.logout.emit();
  }

  onRefreshIntervalChange(event: Event): void {
    const value = parseInt((event.target as HTMLSelectElement).value, 10);
    this.refreshInterval = value;
    this.refreshIntervalChange.emit(value);
  }

  async loadLaunchAtStartup(): Promise<void> {
    if (!this.isTauri) {
      this.isLoadingLaunchAtStartup = false;
      return;
    }

    try {
      this.launchAtStartup = await this.tauriService.getLaunchAtStartup();
    } catch (error) {
      this.launchAtStartupError = 'Failed to load the launch-at-startup setting.';
      console.error(this.launchAtStartupError, error);
    } finally {
      this.isLoadingLaunchAtStartup = false;
    }
  }

  async onLaunchAtStartupChange(event: Event): Promise<void> {
    const enabled = (event.target as HTMLInputElement).checked;
    const previous = this.launchAtStartup;
    this.launchAtStartup = enabled;
    this.isSavingLaunchAtStartup = true;
    this.launchAtStartupError = null;

    try {
      await this.tauriService.setLaunchAtStartup(enabled);
    } catch (error) {
      this.launchAtStartup = previous;
      this.launchAtStartupError = 'Failed to update the launch-at-startup setting.';
      console.error(this.launchAtStartupError, error);
    } finally {
      this.isSavingLaunchAtStartup = false;
    }
  }

  async openTaskbarSettings(): Promise<void> {
    if (this.isWindows) {
      try {
        await this.tauriService.openTaskbarSettings();
      } catch (error) {
        console.error('Failed to open taskbar settings:', error);
      }
    }
  }

  async loadUpdateInfo(): Promise<void> {
    try {
      this.currentVersion = await this.updateService.getCurrentVersion();
      // Get current state from UpdateService instead of calling checkForUpdates
      this.updateAvailable = this.updateService.updateAvailable;
    } catch (error) {
      console.error('Failed to load update info:', error);
    }
  }

  async checkForUpdates(): Promise<void> {
    this.isCheckingForUpdates = true;
    try {
      this.updateAvailable = await this.updateService.checkForUpdates();
      if (!this.updateAvailable) {
        // Show a toast or notification that no updates are available
        console.log('No updates available');
      }
    } catch (error) {
      console.error('Failed to check for updates:', error);
    } finally {
      this.isCheckingForUpdates = false;
    }
  }

  async installUpdate(): Promise<void> {
    this.isInstallingUpdate = true;
    try {
      await this.updateService.installUpdate();
      console.log('Update installation started');
    } catch (error) {
      console.error('Failed to install update:', error);
    } finally {
      this.isInstallingUpdate = false;
    }
  }

  ngOnDestroy(): void {
   
  }
}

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

import { ApplicationRef, NgZone, provideZoneChangeDetection } from '@angular/core';
import { fakeAsync, flushMicrotasks, TestBed, tick, waitForAsync } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { AppComponent } from './app.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AlertsResponse, AuthStatus, RepoInfo, TauriService, UpdateService } from './core/services';
import { SharedModule } from './shared/shared.module';

describe('AppComponent', () => {
  let tauri: jasmine.SpyObj<TauriService>;
  let updateService: jasmine.SpyObj<UpdateService>;

  beforeEach(waitForAsync(() => {
    tauri = jasmine.createSpyObj<TauriService>('TauriService', [
      'getRefreshInterval',
      'getAuthStatus',
      'getToken',
    ]);
    tauri.getRefreshInterval.and.resolveTo(60);
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    tauri.getToken.and.resolveTo(null);
    updateService = jasmine.createSpyObj<UpdateService>('UpdateService', [
      'startAutomaticUpdateCheck',
      'stopAutomaticUpdateCheck',
    ]);

    TestBed.configureTestingModule({
      declarations: [AppComponent],
      providers: [
        { provide: TauriService, useValue: tauri },
        { provide: UpdateService, useValue: updateService },
      ],
      imports: [RouterTestingModule, SharedModule, TranslateModule.forRoot()],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
  }));

  it('should create the app', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    const initialized = new Promise<void>((resolve) => {
      updateService.startAutomaticUpdateCheck.and.callFake(() => resolve());
    });
    fixture.detectChanges();
    await initialized;

    expect(app).toBeTruthy();
    expect(tauri.getRefreshInterval).toHaveBeenCalled();
    expect(tauri.getAuthStatus).toHaveBeenCalled();
    expect(tauri.getToken).toHaveBeenCalled();
    expect(updateService.startAutomaticUpdateCheck).toHaveBeenCalledWith(60);
  });
});

describe('AppComponent authentication recovery', () => {
  let tauri: jasmine.SpyObj<TauriService>;
  let app: AppComponent;

  beforeEach(() => {
    tauri = jasmine.createSpyObj<TauriService>('TauriService', [
      'getRefreshInterval',
      'getAuthStatus',
      'getToken',
      'getGitHubSecurityAlerts',
      'updateTrayIcon',
      'logout',
      'setToken',
    ]);
    tauri.getRefreshInterval.and.resolveTo(0);
    tauri.getToken.and.resolveTo('saved-token');
    tauri.getGitHubSecurityAlerts.and.resolveTo({ total_alerts: 2, repos: [] });
    tauri.updateTrayIcon.and.resolveTo();
    tauri.logout.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: TauriService, useValue: tauri },
        {
          provide: UpdateService,
          useValue: jasmine.createSpyObj<UpdateService>('UpdateService', [
            'startAutomaticUpdateCheck',
            'stopAutomaticUpdateCheck',
          ]),
        },
      ],
    });
    app = new AppComponent(tauri, TestBed.inject(UpdateService), TestBed.inject(TranslateService));
  });

  it('loads alerts and updates the tray during initialization', fakeAsync(() => {
    tauri.getAuthStatus.and.resolveTo({ authenticated: true, username: 'user' });

    app.ngOnInit();
    flushMicrotasks();

    expect(tauri.getGitHubSecurityAlerts).toHaveBeenCalledTimes(1);
    expect(tauri.updateTrayIcon).toHaveBeenCalledOnceWith(2);
    app.ngOnDestroy();
  }));

  it('retries network failures until connected even with alert auto-refresh disabled', fakeAsync(() => {
    spyOn(console, 'error');
    tauri.getAuthStatus.and.rejectWith(new Error('Network unavailable'));
    app.ngOnInit();
    flushMicrotasks();

    expect(app.authenticated).toBeFalse();
    tick(29999);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(1);
    tick(1);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(2);
    expect(tauri.getGitHubSecurityAlerts).not.toHaveBeenCalled();

    tauri.getAuthStatus.and.resolveTo({ authenticated: true, username: 'user' });
    tick(30000);
    expect(app.authenticated).toBeTrue();
    expect(app.username).toBe('user');
    expect(tauri.getGitHubSecurityAlerts).toHaveBeenCalledTimes(1);
    expect(tauri.updateTrayIcon).toHaveBeenCalledWith(2);

    tick(120000);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(3);
    expect(tauri.getGitHubSecurityAlerts).toHaveBeenCalledTimes(1);
    app.ngOnDestroy();
  }));

  it('resumes configured alert auto-refresh after reconnecting', fakeAsync(() => {
    tauri.getRefreshInterval.and.resolveTo(1);
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    app.ngOnInit();
    flushMicrotasks();

    tauri.getAuthStatus.and.resolveTo({ authenticated: true, username: 'user' });
    tick(30000);
    expect(tauri.getGitHubSecurityAlerts).toHaveBeenCalledTimes(1);
    tick(60000);
    expect(tauri.getGitHubSecurityAlerts).toHaveBeenCalledTimes(2);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(2);
    app.ngOnDestroy();
  }));

  it('does not retry without a token or after an invalid token is removed', fakeAsync(() => {
    tauri.getToken.and.resolveTo(null);
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    app.checkAuthStatus();
    flushMicrotasks();
    tick(60000);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(1);
    app.ngOnDestroy();
  }));

  it('shares in-flight checks and waits for completion before scheduling a retry', fakeAsync(() => {
    let resolveStatus!: (status: AuthStatus) => void;
    tauri.getAuthStatus.and.returnValue(
      new Promise<AuthStatus>((resolve) => (resolveStatus = resolve))
    );
    const firstCheck = app.checkAuthStatus();
    expect(app.checkAuthStatus()).toBe(firstCheck);
    tick(60000);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(1);

    resolveStatus({ authenticated: false, username: null });
    flushMicrotasks();
    tauri.getAuthStatus.and.resolveTo({ authenticated: true, username: 'user' });
    app.refreshIntervalMinutes = 0;
    tick(30000);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(2);
    app.ngOnDestroy();
  }));

  it('cancels pending retries on destruction', fakeAsync(() => {
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    app.checkAuthStatus();
    flushMicrotasks();
    app.ngOnDestroy();
    tick(60000);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(1);
  }));

  it('does not schedule retries when an in-flight check finishes after destruction', fakeAsync(() => {
    tauri.getAuthStatus.and.rejectWith(new Error('Network unavailable'));
    spyOn(console, 'error');
    app.checkAuthStatus();
    app.ngOnDestroy();
    flushMicrotasks();
    tick(60000);
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(1);
  }));

  it('cancels reconnection after an explicit logout', fakeAsync(() => {
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    app.checkAuthStatus();
    flushMicrotasks();
    app.logout();
    flushMicrotasks();
    tick(60000);

    expect(tauri.logout).toHaveBeenCalled();
    expect(app.existingToken).toBeNull();
    expect(app.authenticated).toBeFalse();
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(1);
    app.ngOnDestroy();
  }));

  it('keeps retrying the saved token if a manual connection attempt fails', fakeAsync(() => {
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    tauri.setToken.and.rejectWith(new Error('Network unavailable'));
    app.checkAuthStatus();
    flushMicrotasks();
    app.login('new-token');
    flushMicrotasks();

    expect(app.error).toContain('Network unavailable');
    expect(app.authLoading).toBeFalse();
    tauri.getAuthStatus.and.resolveTo({ authenticated: true, username: 'user' });
    app.refreshIntervalMinutes = 0;
    tick(30000);
    expect(app.authenticated).toBeTrue();
    expect(tauri.getAuthStatus).toHaveBeenCalledTimes(2);
    app.ngOnDestroy();
  }));
});

describe('AppComponent async updates', () => {
  let tauri: jasmine.SpyObj<TauriService>;
  let updateService: jasmine.SpyObj<UpdateService>;

  beforeEach(async () => {
    tauri = jasmine.createSpyObj<TauriService>('TauriService', [
      'getGitHubSecurityAlerts',
      'updateTrayIcon',
      'getReposForOwner',
      'getRefreshInterval',
      'getAuthStatus',
      'getToken',
    ]);
    updateService = jasmine.createSpyObj<UpdateService>('UpdateService', [
      'startAutomaticUpdateCheck',
      'stopAutomaticUpdateCheck',
    ]);
    tauri.updateTrayIcon.and.resolveTo();
    tauri.getRefreshInterval.and.resolveTo(0);
    tauri.getAuthStatus.and.resolveTo({ authenticated: false, username: null });
    tauri.getToken.and.resolveTo(null);

    await TestBed.configureTestingModule({
      declarations: [AppComponent],
      imports: [SharedModule, TranslateModule.forRoot()],
      providers: [
        provideZoneChangeDetection(),
        { provide: TauriService, useValue: tauri },
        { provide: UpdateService, useValue: updateService },
      ],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
  });

  async function createApp() {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    fixture.componentInstance.authenticated = true;
    fixture.detectChanges();
    return fixture;
  }

  it('updates the displayed alerts after a refresh completes', async () => {
    let resolveAlerts!: (value: AlertsResponse) => void;
    tauri.getGitHubSecurityAlerts.and.returnValue(
      new Promise<AlertsResponse>((resolve) => (resolveAlerts = resolve))
    );
    const fixture = await createApp();
    const application = TestBed.inject(ApplicationRef);

    fixture.nativeElement.querySelector('button[title="Refresh"]').click();
    application.tick();
    expect(fixture.nativeElement.textContent).toContain('Loading alerts...');

    TestBed.inject(NgZone).runOutsideAngular(() => {
      resolveAlerts({
        total_alerts: 2,
        repos: [{ name: 'owner/repo', alerts: 2, dev_alerts: 0, dependabot_enabled: true }],
      });
    });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).not.toContain('Loading alerts...');
    expect(
      fixture.nativeElement.querySelector('.summary-number').textContent.trim(),
    ).toBe('2');
  });

  it('displays an error and stops loading when a refresh fails', async () => {
    let rejectAlerts!: (reason: Error) => void;
    tauri.getGitHubSecurityAlerts.and.returnValue(
      new Promise<AlertsResponse>((_, reject) => (rejectAlerts = reject))
    );
    spyOn(console, 'error');
    const fixture = await createApp();
    const application = TestBed.inject(ApplicationRef);

    fixture.nativeElement.querySelector('button[title="Refresh"]').click();
    application.tick();
    expect(fixture.nativeElement.textContent).toContain('Loading alerts...');

    TestBed.inject(NgZone).runOutsideAngular(() => rejectAlerts(new Error('Request failed')));
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).not.toContain('Loading alerts...');
    expect(fixture.nativeElement.textContent).toContain('Failed to fetch alerts: Error: Request failed');
  });

  it('updates a repository accordion after its repositories load', async () => {
    let resolveRepos!: (value: RepoInfo[]) => void;
    tauri.getReposForOwner.and.returnValue(
      new Promise<RepoInfo[]>((resolve) => (resolveRepos = resolve))
    );
    const fixture = await createApp();
    const application = TestBed.inject(ApplicationRef);
    fixture.componentInstance.currentView = 'repos';
    fixture.componentInstance.owners = [{
      owner: { name: 'owner', is_user: true },
      expanded: false,
      loading: false,
      loaded: false,
      repos: [],
    }];
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.accordion-header').click();
    application.tick();
    expect(fixture.nativeElement.querySelector('.loading-spinner.small')).not.toBeNull();

    resolveRepos([{ full_name: 'owner/repo', name: 'repo', owner: 'owner', selected: false }]);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.loading-spinner.small')).toBeNull();
    expect(fixture.nativeElement.querySelector('.repos-list').textContent).toContain('repo');
  });
});

import { TauriService, UpdateService } from '../../../core/services';
import { SettingsPanelComponent } from './settings-panel.component';

describe('SettingsPanelComponent launch at startup', () => {
  let tauriService: TauriService;
  let updateService: UpdateService;
  let component: SettingsPanelComponent;
  let getLaunchAtStartupSpy: jasmine.Spy<() => Promise<boolean>>;
  let setLaunchAtStartupSpy: jasmine.Spy<(enabled: boolean) => Promise<void>>;

  beforeEach(() => {
    tauriService = new TauriService();
    spyOnProperty(tauriService, 'isTauri', 'get').and.returnValue(true);
    spyOn(tauriService, 'isWindows').and.returnValue(false);
    getLaunchAtStartupSpy = spyOn(tauriService, 'getLaunchAtStartup').and.resolveTo(true);
    setLaunchAtStartupSpy = spyOn(tauriService, 'setLaunchAtStartup').and.resolveTo();

    updateService = new UpdateService();
    spyOn(updateService, 'getCurrentVersion').and.resolveTo('1.0.0');
    component = new SettingsPanelComponent(tauriService, updateService);
  });

  it('loads the saved preference and persists a change', async () => {
    getLaunchAtStartupSpy.and.resolveTo(false);
    await component.ngOnInit();
    expect(component.launchAtStartup).toBe(false);

    const input = document.createElement('input');
    input.checked = true;
    const event = new Event('change');
    Object.defineProperty(event, 'target', { value: input });

    await component.onLaunchAtStartupChange(event);

    expect(setLaunchAtStartupSpy).toHaveBeenCalledWith(true);
    expect(component.launchAtStartup).toBe(true);
  });

  it('restores the previous value when saving fails', async () => {
    await component.ngOnInit();
    setLaunchAtStartupSpy.and.rejectWith(new Error('Registration failed'));
    const input = document.createElement('input');
    input.checked = false;
    const event = new Event('change');
    Object.defineProperty(event, 'target', { value: input });
    spyOn(console, 'error');

    await component.onLaunchAtStartupChange(event);

    expect(component.launchAtStartup).toBe(true);
    expect(component.launchAtStartupError).toBe(
      'Failed to update the launch-at-startup setting.'
    );
  });
});

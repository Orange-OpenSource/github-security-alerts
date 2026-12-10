import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertsResponse, TauriService } from '../../../core/services';
import { AlertsListComponent } from './alerts-list.component';

describe('AlertsListComponent filters and sort', () => {
  let fixture: ComponentFixture<AlertsListComponent>;

  const alerts: AlertsResponse = {
    total_alerts: 40,
    repos: [
      { name: 'org/dev-only', alerts: 20, dev_alerts: 20, dependabot_enabled: true },
      { name: 'org/alpha', alerts: 5, dev_alerts: 1, dependabot_enabled: true },
      { name: 'org/beta', alerts: 15, dev_alerts: 5, dependabot_enabled: true },
    ],
  };

  const names = (): string[] =>
    Array.from(
      fixture.nativeElement.querySelectorAll('.repo-item .repo-name')
    ).map((el) => (el as HTMLElement).textContent?.trim() ?? '');

  const click = (selector: string, index = 0): void => {
    const buttons = fixture.nativeElement.querySelectorAll(selector);
    (buttons[index] as HTMLButtonElement).click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [AlertsListComponent],
      providers: [{ provide: TauriService, useValue: {} }],
    });
    fixture = TestBed.createComponent(AlertsListComponent);
    fixture.componentRef.setInput('alerts', alerts);
    fixture.detectChanges();
  });

  it('shows the loading indicator only before alerts are first loaded', () => {
    fixture.componentRef.setInput('alerts', null);
    fixture.componentRef.setInput('alertsLoading', true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.loading-spinner'),
    ).not.toBeNull();

    fixture.componentRef.setInput('alerts', alerts);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.loading-spinner'),
    ).toBeNull();
  });

  it('sorts by priority by default', () => {
    expect(names()).toEqual(['beta', 'alpha', 'dev-only']);
  });

  it('sorts by name when toggled', () => {
    click('.repo-sort');
    expect(names()).toEqual(['alpha', 'beta', 'dev-only']);
  });

  it('sorts by repository name before organization name', () => {
    fixture.componentRef.setInput('alerts', {
      total_alerts: 3,
      repos: [
        {
          name: 'z-org/zebra',
          alerts: 1,
          dev_alerts: 0,
          dependabot_enabled: true,
        },
        {
          name: 'a-org/alpha',
          alerts: 1,
          dev_alerts: 0,
          dependabot_enabled: true,
        },
        {
          name: 'm-org/beta',
          alerts: 1,
          dev_alerts: 0,
          dependabot_enabled: true,
        },
      ],
    });
    fixture.detectChanges();

    click('.repo-sort');

    expect(names()).toEqual(['alpha', 'beta', 'zebra']);
  });

  it('keeps only repos with runtime alerts in the runtime tab', () => {
    click('.repo-tab', 1);
    expect(names()).toEqual(['beta', 'alpha']);
    click('.repo-tab', 0);
    expect(names().length).toBe(3);
  });
});

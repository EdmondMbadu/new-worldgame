import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from 'src/app/services/auth.service';
import { SchedulerComponent } from './scheduler.component';

describe('SchedulerComponent booking submission', () => {
  let component: SchedulerComponent;
  let fixture: ComponentFixture<SchedulerComponent>;
  let auth: jasmine.SpyObj<AuthService>;
  let routeData: Record<string, string>;

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-06-19T10:00:00Z'));
    routeData = {};
    auth = jasmine.createSpyObj('AuthService', [
      'getCurrentUserPromise', 'addDemoScheduled', 'listGsl2026PrepBookings',
    ], { currentUser: null });
    auth.getCurrentUserPromise.and.resolveTo(null);
    auth.addDemoScheduled.and.resolveTo({ id: 'saved-booking' } as any);
    auth.listGsl2026PrepBookings.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      declarations: [SchedulerComponent],
      imports: [CommonModule, FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: { snapshot: { data: routeData } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SchedulerComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => jasmine.clock().uninstall());

  function enterBooking(prep = false): void {
    if (prep) routeData['scheduleType'] = 'gsl2026Prep';
    fixture.detectChanges();
    component.selectDate(new Date(2026, 5, 20));
    component.selectTime(component.availableTimes[0]);
    component.nextStep();
    component.userName = 'Test Visitor';
    component.userEmail = 'visitor@example.test';
    component.notes = prep ? '' : 'How can our team use the platform?';
    component.teamName = prep ? 'Test Team' : '';
    fixture.detectChanges();
  }

  it('saves a guest demo without undefined fields or an event slug', async () => {
    enterBooking();
    await component.submitDemo();

    const booking = auth.addDemoScheduled.calls.mostRecent().args[0];
    expect(Object.prototype.hasOwnProperty.call(booking, 'eventSlug')).toBeFalse();
    expect(Object.values(booking)).not.toContain(undefined);
    expect(booking).toEqual(jasmine.objectContaining({
      bookingType: 'demo',
      demoDate: '2026-06-20',
      demoTime: '09:00 AM',
      demoDateTime: Date.parse('2026-06-20T13:00:00Z'),
      bookingTimeZone: 'America/New_York',
      uid: null,
    }));
    expect(component.step).toBe(3);
    expect(component.isSubmitting).toBeFalse();
    expect(component.submitError).toBe('');
  });

  it('preserves the prep event slug, team and slot metadata', async () => {
    enterBooking(true);
    await component.submitDemo();

    expect(auth.addDemoScheduled).toHaveBeenCalledWith(jasmine.objectContaining({
      bookingType: 'gsl2026Prep',
      eventSlug: 'gsl2026-prep',
      teamName: 'Test Team',
      demoTime: '12:00 PM - 12:30 PM',
      demoStartTime: '12:00 PM',
      demoDateTime: Date.parse('2026-06-20T16:00:00Z'),
    }));
    expect(component.step).toBe(3);
  });

  it('waits for a successful save and blocks repeated clicks while pending', async () => {
    enterBooking();
    let finishSave!: (value: any) => void;
    auth.addDemoScheduled.and.returnValue(new Promise((resolve) => finishSave = resolve));

    const submission = component.submitDemo();
    fixture.detectChanges();
    expect(component.step).toBe(2);
    expect(component.isSubmitting).toBeTrue();
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBeTrue();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Scheduling…');

    await component.submitDemo();
    component.prevStep();
    expect(auth.addDemoScheduled).toHaveBeenCalledTimes(1);
    expect(component.step).toBe(2);

    finishSave({ id: 'saved-booking' });
    await submission;
    expect(component.step).toBe(3);
    expect(component.isSubmitting).toBeFalse();
    await component.submitDemo();
    expect(auth.addDemoScheduled).toHaveBeenCalledTimes(1);
  });

  it('shows a save error, retains details and allows a successful retry', async () => {
    enterBooking();
    spyOn(console, 'error');
    auth.addDemoScheduled.and.rejectWith(new Error('offline'));
    await component.submitDemo();
    fixture.detectChanges();

    expect(component.step).toBe(2);
    expect(component.isSubmitting).toBeFalse();
    expect(component.userEmail).toBe('visitor@example.test');
    expect(component.selectedTime).toBe('09:00 AM');
    expect(component.notes).toBe('How can our team use the platform?');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent)
      .toContain('We couldn’t save your booking. Please try again.');
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBeFalse();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBeFalse();

    auth.addDemoScheduled.and.resolveTo({ id: 'saved-booking' } as any);
    await component.submitDemo();
    expect(component.step).toBe(3);
    expect(component.submitError).toBe('');
    expect(auth.addDemoScheduled).toHaveBeenCalledTimes(2);
  });

  it('handles synchronous Firestore validation errors without leaving the form locked', async () => {
    enterBooking();
    spyOn(console, 'error');
    auth.addDemoScheduled.and.callFake(() => { throw new Error('invalid data'); });
    await component.submitDemo();
    expect(component.step).toBe(2);
    expect(component.isSubmitting).toBeFalse();
    expect(component.submitError).toContain('We couldn’t save your booking.');
  });

  it('submits through the form submit event', async () => {
    enterBooking();
    fixture.nativeElement.querySelector('form')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(auth.addDemoScheduled).toHaveBeenCalledTimes(1);
    expect(component.step).toBe(3);
  });

  it('does not save incomplete details', async () => {
    enterBooking();
    component.notes = '   ';
    spyOn(window, 'alert');
    await component.submitDemo();
    expect(auth.addDemoScheduled).not.toHaveBeenCalled();
    expect(component.step).toBe(2);
  });

  it('returns to slot selection if the selected time passes before submission', async () => {
    enterBooking();
    jasmine.clock().mockDate(new Date('2026-06-20T13:01:00Z'));
    spyOn(window, 'alert');
    await component.submitDemo();
    expect(auth.addDemoScheduled).not.toHaveBeenCalled();
    expect(component.step).toBe(1);
    expect(component.selectedTime).toBeNull();
  });
});

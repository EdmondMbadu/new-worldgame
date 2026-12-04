import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { DemoBooking } from 'src/app/models/tournament';
import { AuthService } from 'src/app/services/auth.service';

// Define a type for the day object used in the calendar
interface CalendarDay {
  day: number;
  date: Date;
  isCurrentMonth: boolean;
  isPast: boolean;
  isValidBookingDay: boolean;
}

interface TimeSlot {
  label: string;
  startsAt: string;
}

const demoSlots: TimeSlot[] = Array.from({ length: (17 - 9) * 2 }, (_, index) => {
  const hour = 9 + Math.floor(index / 2);
  const displayHour = String(hour % 12 || 12).padStart(2, '0');
  const minutes = index % 2 === 0 ? '00' : '30';
  const startsAt = `${displayHour}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`;
  return { label: startsAt, startsAt };
});

interface SchedulerConfig {
  bookingType: 'demo' | 'gsl2026Prep';
  eventSlug?: string;
  eventTitle: string;
  meetingTitle: string;
  meetingDescription: string;
  durationText: string;
  availabilityText?: string;
  introText: string;
  scheduledLabel: string;
  detailsTitle: string;
  notesLabel: string;
  submitLabel: string;
  confirmationTitle: string;
  confirmationText: string;
  requireNotes: boolean;
  requireTeamName: boolean;
  fixedSlots?: Record<string, TimeSlot[]>;
  initialMonth?: Date;
  bookingTimeZone: string;
}

@Component({
    selector: 'app-scheduler',
    templateUrl: './scheduler.component.html',
    styleUrl: './scheduler.component.css',
    standalone: false
})
export class SchedulerComponent implements OnInit, OnDestroy {
  // --- State Management ---
  public step = 1; // Controls which step of the scheduler is visible: 1: Time, 2: Details, 3: Confirm

  // --- Date & Time Selection (Step 1) ---
  public selectedDate: Date | null = null;
  public selectedTime: string | null = null;
  public selectedStartTime: string | null = null;
  public availableTimes: TimeSlot[] = [];

  // --- Calendar Properties ---
  public currentMonthDate: Date = new Date();
  public monthDays: CalendarDay[] = [];
  public readonly weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // --- User Details (Step 2) ---
  public userName = '';
  public userEmail = '';
  public teamName = '';
  public notes = '';
  public isSubmitting = false;
  public submitError = '';
  public gslPrepBookings: DemoBooking[] = [];
  public bookedSlotModalMessage = '';
  isLoggedIn: boolean = false;
  private gslPrepBookingsSub?: Subscription;

  private readonly defaultConfig: SchedulerConfig = {
    bookingType: 'demo',
    eventTitle: 'Global Solutions Lab Demonstration',
    meetingTitle: 'Global Solutions Lab Demonstration',
    meetingDescription:
      'Live Global Solutions Lab demonstration with the Global Solutions Lab team.',
    durationText: '20–30 min',
    availabilityText: 'Available Monday through Saturday, 9 AM to 5 PM Eastern time.',
    introText:
      'Join a live Global Solutions Lab demo with our team. We will walk through the platform, its underlying process, and how you can use it to organize knowledge and design practical solutions.',
    scheduledLabel: 'Your Scheduled Demo',
    detailsTitle: 'Enter Your Details',
    notesLabel: 'What questions do you have about Global Solutions Lab?',
    submitLabel: 'Schedule Demo',
    confirmationTitle: 'Demo Scheduled!',
    confirmationText: 'Your demo is confirmed.',
    requireNotes: true,
    requireTeamName: false,
    bookingTimeZone: 'America/New_York',
  };

  private readonly gslPrepConfig: SchedulerConfig = {
    bookingType: 'gsl2026Prep',
    eventSlug: 'gsl2026-prep',
    eventTitle: 'Global Solutions Lab 2026 Prep',
    meetingTitle:
      'Team meeting with Medard Gabel for Global Solutions Lab 2026 prep',
    meetingDescription:
      'Team prep meeting for Global Solutions Lab 2026 solution presentations.',
    durationText: '30 min',
    availabilityText: 'Available Saturday, June 20 and Sunday, June 21, 2026.',
    introText:
      'Schedule your team prep meeting with Medard Gabel for Global Solutions Lab 2026. Bring your team name and the main points you want to review before presentations.',
    scheduledLabel: 'Your Team Meeting',
    detailsTitle: 'Team Meeting Details',
    notesLabel: 'Anything Medard should know before the meeting? (optional)',
    submitLabel: 'Schedule Team Meeting',
    confirmationTitle: 'Team Meeting Scheduled!',
    confirmationText: 'Your Global Solutions Lab 2026 prep meeting is confirmed.',
    requireNotes: false,
    requireTeamName: true,
    bookingTimeZone: 'America/New_York',
    initialMonth: new Date(2026, 5, 1),
    fixedSlots: {
      '2026-06-20': [
        { label: '12:00 PM - 12:30 PM', startsAt: '12:00 PM' },
        { label: '12:30 PM - 1:00 PM', startsAt: '12:30 PM' },
        { label: '1:00 PM - 1:30 PM', startsAt: '1:00 PM' },
        { label: '1:30 PM - 2:00 PM', startsAt: '1:30 PM' },
        { label: '4:00 PM - 4:30 PM', startsAt: '4:00 PM' },
      ],
      '2026-06-21': [
        { label: '11:00 AM - 11:30 AM', startsAt: '11:00 AM' },
        { label: '11:30 AM - 12:00 PM', startsAt: '11:30 AM' },
        { label: '12:00 PM - 12:30 PM', startsAt: '12:00 PM' },
        { label: '12:30 PM - 1:00 PM', startsAt: '12:30 PM' },
        { label: '1:00 PM - 1:30 PM', startsAt: '1:00 PM' },
      ],
    },
  };

  public config: SchedulerConfig = this.defaultConfig;

  constructor(public auth: AuthService, private route: ActivatedRoute) {
    this.auth.getCurrentUserPromise().then((user) => {
      this.isLoggedIn = !!user;
    });
  }

  ngOnInit(): void {
    this.config =
      this.route.snapshot.data['scheduleType'] === 'gsl2026Prep'
        ? this.gslPrepConfig
        : this.defaultConfig;
    this.currentMonthDate = this.config.initialMonth
      ? new Date(this.config.initialMonth)
      : this.getBookingDate(new Date());
    if (this.config.bookingType === 'gsl2026Prep') {
      this.gslPrepBookingsSub = this.auth.listGsl2026PrepBookings().subscribe({
        next: (bookings) => {
          this.gslPrepBookings = [...bookings].sort(
            (a, b) => a.demoDateTime - b.demoDateTime
          );
          if (this.selectedDate && this.selectedTime) {
            const selectedSlot = this.availableTimes.find(
              (slot) => slot.label === this.selectedTime
            );
            if (selectedSlot && this.isSlotBooked(selectedSlot)) {
              this.selectedTime = null;
              this.selectedStartTime = null;
            }
          }
        },
        error: (error) => {
          console.error('Could not load scheduled GSL prep teams', error);
          this.gslPrepBookings = [];
        },
      });
    }
    // Initialize the calendar with the current month and year
    this.generateCalendar();
  }

  ngOnDestroy(): void {
    this.gslPrepBookingsSub?.unsubscribe();
  }

  // --- Calendar Logic ---

  /**
   * Generates the array of days for the current month view.
   * Includes padding days from previous and next months.
   */
  generateCalendar(): void {
    this.monthDays = [];
    const year = this.currentMonthDate.getFullYear();
    const month = this.currentMonthDate.getMonth();
    const now = new Date();
    const today = this.getBookingDate(now);

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    const lastDayOfPrevMonth = new Date(year, month, 0);

    const startingDayOfWeek = firstDayOfMonth.getDay(); // 0 = Sunday, 1 = Monday, etc.
    const totalDaysInMonth = lastDayOfMonth.getDate();

    // 1. Add days from the previous month for padding
    for (let i = startingDayOfWeek; i > 0; i--) {
      const day = lastDayOfPrevMonth.getDate() - i + 1;
      const date = new Date(year, month - 1, day);
      // For previous month padding
      this.monthDays.push({
        day,
        date,
        isCurrentMonth: false,
        isPast: true,
        isValidBookingDay: false,
      });
    }

    // 2. Add days for the current month
    for (let i = 1; i <= totalDaysInMonth; i++) {
      const date = new Date(year, month, i);
      const slots = this.getSlotsForDate(date);
      const hasAvailableSlot = date.getTime() === today.getTime()
        ? slots.some((slot) => this.getBookingTimestamp(date, slot.startsAt) > now.getTime())
        : slots.length > 0;

      this.monthDays.push({
        day: i,
        date: date,
        isCurrentMonth: true,
        isPast: date < today,
        isValidBookingDay: hasAvailableSlot,
      });
    }

    // 3. Add days from the next month for padding to fill the grid (6 rows * 7 days = 42)
    const gridEndFiller = 42 - this.monthDays.length;
    for (let i = 1; i <= gridEndFiller; i++) {
      const date = new Date(year, month + 1, i);
      // For next month padding
      this.monthDays.push({
        day: i,
        date,
        isCurrentMonth: false,
        isPast: false,
        isValidBookingDay: false,
      });
    }
  }

  /**
   * Changes the calendar to the previous or next month.
   * @param direction -1 for previous, 1 for next.
   */
  changeMonth(direction: number): void {
    this.currentMonthDate = new Date(
      this.currentMonthDate.getFullYear(),
      this.currentMonthDate.getMonth() + direction,
      1
    );
    this.generateCalendar();
    this.selectedDate = null; // Reset selection when changing month
    this.selectedTime = null;
    this.selectedStartTime = null;
  }

  // --- Selection Logic ---

  /**
   * Handles the click event on a calendar day.
   * @param date The full Date object of the selected day.
   */
  selectDate(date: Date): void {
    this.selectedDate = date;
    this.selectedTime = null; // Reset time when a new date is selected
    this.selectedStartTime = null;
    const now = Date.now();
    this.availableTimes = this.getSlotsForDate(date).filter(
      (slot) => this.getBookingTimestamp(date, slot.startsAt) > now
    );
  }

  /**
   * Checks if a given date is the currently selected one to apply styling.
   * @param date The date to check.
   */
  isDateSelected(date: Date): boolean {
    if (!this.selectedDate) return false;
    return date.toDateString() === this.selectedDate.toDateString();
  }

  /**
   * Handles the click event on a time slot.
   * @param time The selected time string (e.g., "09:00 AM").
   */
  selectTime(slot: TimeSlot): void {
    if (this.isSlotBooked(slot)) {
      const teamSummary = this.getBookedTeamSummary(slot);
      this.bookedSlotModalMessage = teamSummary
        ? `This time is already taken by ${teamSummary}. Please choose another slot.`
        : 'This time is already taken. Please choose another slot.';
      return;
    }

    this.selectedTime = slot.label;
    this.selectedStartTime = slot.startsAt;
  }

  closeBookedSlotModal(): void {
    this.bookedSlotModalMessage = '';
  }

  getBookingsForSlot(slot: TimeSlot): DemoBooking[] {
    if (!this.selectedDate) return [];
    const selectedDateKey = this.toDateKey(this.selectedDate);
    return this.gslPrepBookings.filter(
      (booking) =>
        booking.demoDate === selectedDateKey &&
        booking.demoTime === slot.label
    );
  }

  getBookedTeamSummary(slot: TimeSlot): string {
    const teams = this.getBookingsForSlot(slot)
      .map((booking) => booking.teamName?.trim())
      .filter((teamName): teamName is string => !!teamName);

    if (!teams.length) return '';
    return teams.join(', ');
  }

  isSlotBooked(slot: TimeSlot): boolean {
    return (
      this.config.bookingType === 'gsl2026Prep' &&
      this.getBookingsForSlot(slot).length > 0
    );
  }

  // --- Step Navigation ---

  /**
   * Moves from the time selection step to the details step.
   */
  nextStep(): void {
    if (this.step === 1 && this.selectedTime) {
      const selectedSlot = this.availableTimes.find(
        (slot) => slot.label === this.selectedTime
      );
      if (selectedSlot && this.isSlotBooked(selectedSlot)) {
        this.selectTime(selectedSlot);
        return;
      }
      this.step = 2;
    }
  }

  /**
   * Moves back from the details step to the time selection step.
   */
  prevStep(): void {
    if (this.step === 2 && !this.isSubmitting) {
      this.step = 1;
      this.submitError = '';
    }
  }

  /**
   * Saves the booking before showing confirmation, keeping details on failure.
   */
  async submitDemo(): Promise<void> {
    if (this.isSubmitting || this.step !== 2) return;
    this.submitError = '';

    if (
      !this.userName ||
      !this.userEmail ||
      !this.selectedDate ||
      !this.selectedTime ||
      !this.selectedStartTime ||
      (this.config.requireTeamName && !this.teamName.trim()) ||
      (this.config.requireNotes && !this.notes.trim())
    ) {
      alert('Please fill out all fields.');
      return;
    }

    const selectedSlot = this.availableTimes.find(
      (slot) => slot.label === this.selectedTime
    );
    if (selectedSlot && this.isSlotBooked(selectedSlot)) {
      this.selectTime(selectedSlot);
      this.step = 1;
      return;
    }

    const bookingTimestamp = this.getBookingTimestamp(this.selectedDate, this.selectedStartTime);
    if (bookingTimestamp <= Date.now()) {
      this.selectDate(this.selectedDate);
      this.step = 1;
      alert('This time has passed. Please choose another slot.');
      return;
    }

    const booking: DemoBooking = {
      demoDate: this.toDateKey(this.selectedDate),
      demoTime: this.selectedTime,
      demoStartTime: this.selectedStartTime,
      demoDateTime: bookingTimestamp,
      name: this.userName,
      email: this.userEmail,
      teamName: this.teamName.trim(),
      notes: this.notes || '',
      bookingType: this.config.bookingType,
      // Ordinary demos have no event slug; Firestore rejects undefined values.
      ...(this.config.eventSlug ? { eventSlug: this.config.eventSlug } : {}),
      eventTitle: this.config.eventTitle,
      meetingTitle: this.config.meetingTitle,
      meetingDescription: this.config.meetingDescription,
      bookingTimeZone: this.config.bookingTimeZone,
      uid: this.auth.currentUser?.uid || null,
      createdAt: Date.now(), // will be overwritten by serverTimestamp()
    };

    this.isSubmitting = true;
    try {
      await this.auth.addDemoScheduled(booking);
      this.step = 3;
    } catch (error) {
      console.error('Could not save scheduled booking', error);
      this.submitError =
        'We couldn’t save your booking. Please try again. If the problem continues, email newworld@newworld-game.org.';
    } finally {
      this.isSubmitting = false;
    }
  }

  private getSlotsForDate(date: Date): TimeSlot[] {
    if (this.config.fixedSlots) {
      return this.config.fixedSlots[this.toDateKey(date)] ?? [];
    }
    return date.getDay() === 0 ? [] : demoSlots;
  }

  private getBookingDate(now: Date): Date {
    const [month, day, year] = new Intl.DateTimeFormat('en-US', {
      timeZone: this.config.bookingTimeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).format(now).split('/').map(Number);
    return new Date(year, month - 1, day);
  }

  private getBookingTimestamp(date: Date, startsAt: string): number {
    const [time, meridian] = startsAt.split(' ');
    const [hour, minute] = time.split(':').map(Number);
    const hour24 = hour % 12 + (meridian === 'PM' ? 12 : 0);
    const utcGuess = new Date(Date.UTC(
      date.getFullYear(), date.getMonth(), date.getDate(), hour24, minute
    ));
    // The daytime booking hours fall after any Eastern daylight-saving transition.
    const offset = new Intl.DateTimeFormat('en-US', {
      timeZone: this.config.bookingTimeZone,
      timeZoneName: 'longOffset',
    }).formatToParts(utcGuess).find((part) => part.type === 'timeZoneName');
    return Date.parse(utcGuess.toISOString().replace('Z', offset?.value.slice(3) || '+00:00'));
  }

  private toDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

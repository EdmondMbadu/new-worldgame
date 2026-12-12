import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { NavbarModule } from '../../shared/navbar.module';
import { SolutionService } from '../../services/solution.service';
import { CreateSolutionComponent } from './create-solution.component';

describe('Custom challenge', () => {
  let fixture: ComponentFixture<CreateSolutionComponent>;
  let builder: CreateSolutionComponent;
  let create: jasmine.Spy, send: jasmine.Spy, suggest: jasmine.Spy, navigate: jasmine.Spy;
  const reviewer = { email: 'reader@example.test', firstName: 'Sam', lastName: 'Jones' };

  beforeEach(() => {
    suggest = jasmine.createSpy().and.returnValue(of([reviewer]));
    create = jasmine.createSpy().and.resolveTo({ solutionId: 'project' });
    send = jasmine.createSpy().and.returnValue(of({ success: true }));
    TestBed.configureTestingModule({
      imports: [CreateSolutionComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: SolutionService, useValue: { createdNewSolution: create } },
        { provide: DataService, useValue: { getSdgLabel: (key: string) => key + ' goal' } },
        {
          provide: AuthService,
          useValue: {
            currentUser: { email: 'Owner@example.test', firstName: 'Taylor' },
            getAllOtherUsers: suggest,
            getUsersByEmails: async () => [],
          },
        },
      ],
    });
    TestBed.overrideComponent(CreateSolutionComponent, {
      remove: { imports: [NavbarModule] },
      add: {
        schemas: [NO_ERRORS_SCHEMA],
        providers: [{ provide: AngularFireFunctions, useValue: { httpsCallable: () => send } }],
      },
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(CreateSolutionComponent);
    builder = fixture.componentInstance;
    fixture.detectChanges();
  });

  function click(selector: string) {
    fixture.nativeElement.querySelector(selector).click();
    fixture.detectChanges();
  }
  function fill(selector: string, value: string) {
    const field = fixture.nativeElement.querySelector(selector);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  async function toPeople() {
    fill('#area', '  Housing ');
    click('button.primary');
    // Let ngModel register without waiting for a pending reviewer lookup.
    await Promise.resolve();
    fill('#title', ' Home repair ');
    fill('#problem', ' Which homes need a new roof? ');
    click('button.primary');
    await Promise.resolve();
    fixture.detectChanges();
  }

  it('keeps member navigation available as the challenge advances', async () => {
    const nav = fixture.nativeElement.querySelector('app-navbar');
    expect(nav.sideBarSmall).toBeTrue();
    expect(nav.getAttribute('hoveredStartLabPath')).toBe('start');
    expect(nav.email).toBe('owner@example.test');
    await toPeople();
    expect(fixture.nativeElement.querySelector('app-navbar')).toBe(nav);
  });

  it('validates required fields, keeps edits and never creates on navigation', async () => {
    fill('#area', '  ');
    expect(builder.blocked).toBeTrue();
    await toPeople();
    expect(fixture.nativeElement.textContent).toContain('Sam J.');
    expect(fixture.nativeElement.textContent).not.toContain(reviewer.email);
    click('.remove');
    click('button.primary');
    expect(builder.blocked).toBeTrue();
    click('.back');
    expect(suggest).toHaveBeenCalledTimes(1);
    expect(builder.lists.reviewers.members).toEqual([]);
    click('button.primary');
    click('.none input');
    click('button.primary');
    click('dl div:nth-child(2) button');
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#title').value.trim()).toBe('Home repair');
    fill('#title', 'Roof repair');
    click('button.primary');
    expect(builder.page).toBe('review');
    expect(fixture.nativeElement.textContent).toContain('Roof repair');
    expect(create).not.toHaveBeenCalled();
  });

  it('saves the selected SDG numbers and only emails added teammates once', async () => {
    await toPeople();
    fill('#team', 'ALEX@example.test');
    click('button.primary');
    click('.none input');
    click('.goals label:last-child input');
    click('.goals label:first-child input');
    expect(builder.none).toBeFalse();
    click('button.primary');
    await Promise.all([builder.launch(), builder.launch()]);
    expect(create).toHaveBeenCalledOnceWith(
      'Home repair',
      'Housing',
      'Which homes need a new roof?',
      undefined,
      [{ name: 'owner@example.test' }, { name: 'alex@example.test' }],
      [{ name: reviewer.email }],
      ['SDG1 goal', 'SDG17 goal'],
    );
    expect(send).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        email: 'alex@example.test',
        isNewUser: true,
        path: 'https://globalsolutionlab.com/dashboard/project',
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/dashboard', 'project']);
  });

  it('ignores reviewer suggestions that arrive after the people step', async () => {
    const pending = new Subject<(typeof reviewer)[]>();
    suggest.and.returnValue(pending);
    await toPeople();
    click('button.primary');
    expect(builder.page).toBe('goals');
    pending.next([reviewer]);
    await Promise.resolve();
    expect(builder.lists.reviewers.members).toEqual([]);
  });

  it('keeps the dashboard available on partial invite failure without creating twice', async () => {
    send.and.returnValues(
      of({ success: true }),
      throwError(() => new Error('offline')),
    );
    await toPeople();
    fill('#team', 'alex@example.test,lee@example.test');
    click('button.primary');
    click('.none input');
    click('button.primary');
    await builder.launch();
    await builder.launch();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.calls.first().args[6]).toEqual(['None']);
    expect(builder.failedInvites).toEqual(['lee@example.test']);
    expect(fixture.nativeElement.querySelector('.result a').getAttribute('href')).toBe('/dashboard/project');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('retains the draft after a failed save and allows a retry', async () => {
    await toPeople();
    click('button.primary');
    click('.none input');
    click('button.primary');
    create.and.rejectWith(new Error('offline'));
    await builder.launch();
    expect(builder.error).toBe('failed');
    expect(send).not.toHaveBeenCalled();
    create.and.resolveTo({ solutionId: 'retry' });
    await builder.launch();
    expect(create.calls.mostRecent().args).toEqual(create.calls.first().args);
    expect(navigate).toHaveBeenCalledWith(['/dashboard', 'retry']);
  });
});

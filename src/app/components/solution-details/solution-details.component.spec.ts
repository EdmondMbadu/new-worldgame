import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { PresenceService } from '../../services/presence.service';
import { SolutionService } from '../../services/solution.service';
import { NavbarModule } from '../../shared/navbar.module';
import { SolutionDetailsComponent } from './solution-details.component';

describe('Solution details', () => {
  const owner = { uid: 'owner', email: 'owner@example.test', firstName: 'Owner' };
  const member = { uid: 'member', email: 'member@example.test', firstName: 'Member' };
  const solution = {
    solutionId: 'demo', title: 'Example', description: 'Read this',
    authorAccountId: owner.uid, authorEmail: owner.email,
    participants: [owner, member, { name: member.email.toUpperCase() }],
    evaluators: [{ name: member.email }, { name: 'done@example.test', evaluated: 'true' }],
    sdgs: ['SDG4  Quality Education'],
  };
  let stream: BehaviorSubject<any>;
  let fixture: ComponentFixture<SolutionDetailsComponent>;
  let component: SolutionDetailsComponent;
  let auth: any;
  let presence: jasmine.Spy;
  let update: jasmine.Spy;
  let root: HTMLElement;

  beforeEach(async () => {
    stream = new BehaviorSubject<any>(solution);
    auth = {
      currentUser: owner,
      getUsersByEmailsOnce: jasmine.createSpy().and.resolveTo([member, { uid: 'other', email: 'other@example.test' }]),
    };
    presence = jasmine.createSpy().and.returnValue(of(new Set([member.uid])));
    update = jasmine.createSpy().and.resolveTo();
    await TestBed.configureTestingModule({
      imports: [SolutionDetailsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({id: 'demo'}) } } },
        { provide: AuthService, useValue: auth },
        { provide: PresenceService, useValue: { watchOnlineUids$: presence } },
        { provide: DataService, useValue: { isValidEmail: DataService.prototype.isValidEmail, sdgsPaths: { 'SDG4   Quality Education-link': 'https://sdgs.un.org/goals/goal4' } } },
        { provide: SolutionService, useValue: { getSolution: () => stream, updateSolutionReadMe: update } },
      ]
    }).overrideComponent(SolutionDetailsComponent, {
      remove: { imports: [NavbarModule] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA], providers: [{ provide: AngularFireFunctions, useValue: {} }] },
    }).compileComponents();
    fixture = TestBed.createComponent(SolutionDetailsComponent);
    component = fixture.componentInstance;
    root = fixture.nativeElement;
  });

  async function render() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows unique team presence, counts overlapping roles once, and ignores unrelated users', async () => {
    await render();
    expect(root.querySelector('.presence')?.textContent).toContain('1 of 2 online');
    expect(component.roster.designer.length).toBe(2);
    expect(component.roster.evaluator).toEqual([member]);
    expect(presence.calls.first().args[0]).toEqual(['owner', 'member']);
    stream.next({ ...solution, discussion: [{ content: 'A new message' }] });
    expect(auth.getUsersByEmailsOnce).toHaveBeenCalledTimes(1);
  });

  it('keeps discussion and goal links and prevents duplicate SDGs with different spacing', async () => {
    await render();
    expect(root.querySelector('.discuss')?.getAttribute('href')).toBe('/full-discussion/demo');
    expect(root.querySelector('.goal')?.getAttribute('href')).toBe('https://sdgs.un.org/goals/goal4');
    expect(component.availableSdgs).not.toContain('SDG4   Quality Education');
  });

  it('preserves a draft across snapshot updates and retries a failed save', async () => {
    await render();
    component.openPanel('description');
    expect(component.draft).toBe(solution.description);
    component.draft = 'My draft';
    stream.next({ ...solution });
    update.and.rejectWith(new Error('Offline'));
    await component.saveChanges();
    expect(component.panel).toBe('description');
    expect(component.draft).toBe('My draft');
    expect(component.workspaceAccessError).toBeTruthy();
    update.and.resolveTo();
    await component.saveChanges();
    expect(update).toHaveBeenCalledWith('demo', 'My draft');
    expect(component.panel).toBeNull();
  });

  it('hides management actions from a non-admin and allows leaving', async () => {
    auth.currentUser = member;
    await render();
    expect(root.querySelector('[aria-label="Edit title"]')).toBeNull();
    expect(root.querySelector('[aria-label="Invite designer"]')).toBeNull();
    expect(root.textContent).toContain('Leave solution');
    expect(root.textContent).not.toContain('Delete solution');
  });

  it('recovers from an unavailable solution without rendering stale team information', async () => {
    stream.next(undefined);
    await render();
    expect(root.querySelector('[role=alert]')).toBeTruthy();
    expect(presence).not.toHaveBeenCalled();
    stream.next(solution);
    await render();
    expect(root.querySelector('h1')?.textContent).toBe('Example');
  });

  it('keeps large teams compact and expands the complete list on request', async () => {
    stream.next({ ...solution, participants: Array.from({ length: 9 }, (_, i) => ({ name: 'p' + i + '@example.test' })) });
    await render();
    const designers = root.querySelector('.grouping')!;
    expect(designers.querySelectorAll('.person').length).toBe(6);
    designers.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
    fixture.detectChanges();
    expect(designers.querySelectorAll('.person').length).toBe(9);
  });

  it('shows roster matches immediately, updates suggestions, and cancels on selection', async () => {
    await render();
    const first = new Subject<any[]>();
    const second = new Subject<any[]>();
    auth.searchUsers = jasmine.createSpy().and.returnValues(first, second);
    component.openPanel('invite', 'designer');
    const input = root.querySelector<HTMLInputElement>('#invite')!;
    input.value = 'mem';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('.choices')?.textContent).toContain(member.email);
    input.value = 'alex';
    input.dispatchEvent(new Event('input'));
    expect(first.observed).toBeFalse();
    const person = { email: 'alex@example.test', firstName: 'Alex' };
    second.next([{ email: 'alexis@example.test' }]);
    second.next([{ email: 'alexis@example.test' }, person]);
    fixture.detectChanges();
    const option = root.querySelector<HTMLButtonElement>('.choices button')!;
    expect(option.textContent).toContain(person.email);
    option.click();
    expect(second.observed).toBeFalse();
    expect(component.selectedUser).toEqual(person);
    component.closePanel();
  });

  it('allows staging a group invitation without sending it and clears it on reopen', async () => {
    await render();
    component.openPanel('invite', 'designer');
    component.selectUser(member);
    component.addEmailToPending();
    expect(component.pendingParticipants.length).toBe(1);
    component.closePanel();
    component.openPanel('invite', 'admin');
    expect(component.pendingParticipants).toEqual([]);
    expect(component.allowTypedEmail).toBeFalse();
    component.closePanel();
  });

  it('uses both filtered email queries and never reads the whole users collection', async () => {
    const get = jasmine.createSpy().and.resolveTo({ docs: [{ data: () => member }] });
    const where = jasmine.createSpy().and.returnValue({ get });
    const ref = { where, get: jasmine.createSpy('unfiltered') };
    const database = { collection: () => ({ ref }) };
    const result = await AuthService.prototype.getUsersByEmailsOnce.call(
      { afs: database } as any, [member.email]
    );
    expect(ref.get).not.toHaveBeenCalled();
    expect(where).toHaveBeenCalledWith('emailLower', 'in', [member.email]);
    expect(where).toHaveBeenCalledWith('email', 'in', [member.email]);
    expect(result).toEqual([member]);
  });
});

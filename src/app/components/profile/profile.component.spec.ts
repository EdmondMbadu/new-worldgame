import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { ActivityService } from '../../services/activity.service';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { SolutionService } from '../../services/solution.service';
import { NavbarModule } from '../../shared/navbar.module';
import { ChatbotModule } from '../../shared/chatbot.module';
import { FooterComponent } from '../footer/footer.component';
import { defaultLandscape, ProfileCoverComponent } from './profile-cover.component';
import { ProfileComponent } from './profile.component';

describe('My profile', () => {
  const user = {uid: 'u1', email: 'maya@example.test', firstName: 'Maya', lastName: 'Lin',
    location: 'NA', profileDescription: 'Hello', followers: '12', following: '4'};
  let fixture: ComponentFixture<ProfileComponent>;
  let profile: ProfileComponent;
  let update: jasmine.Spy;
  let upload: jasmine.Spy;
  let setPicture: jasmine.Spy;
  let activity: Subject<unknown[]>;
  let load: jasmine.Spy;
  let memberLoad: jasmine.Spy;
  let addLikes: jasmine.Spy;
  let setCover: jasmine.Spy;
  let user$: BehaviorSubject<any>;
  let solutions: BehaviorSubject<any[]>;

  beforeEach(async () => {
    user$ = new BehaviorSubject(user);
    activity = new Subject();
    solutions = new BehaviorSubject<any[]>([
      {solutionId: 'one', title: 'River project', finished: 'true', participants: [
        {name: 'a@example.test'}, {name: 'A@example.test'}, {name: 'b@example.test'}],
        evaluationSummary: {average: '6.8'}},
      {solutionId: 'two', title: 'Garden', isPrivate: true, finished: 'true', evaluationSummary: {average: 'unknown'}},
      {solutionId: 'draft', finished: 'false', evaluationSummary: {average: '75'}},
    ]);
    memberLoad = jasmine.createSpy().and.returnValue(of([
      {solutionId: 'memberItem', title: 'Open', finished: 'true', isPrivate: false},
      {solutionId: 'privateItem', title: 'Private', finished: 'true', isPrivate: true},
    ]));
    addLikes = jasmine.createSpy().and.resolveTo();
    setCover = jasmine.createSpy().and.resolveTo();
    load = jasmine.createSpy().and.returnValue(solutions);
    update = jasmine.createSpy().and.resolveTo();
    upload = jasmine.createSpy().and.resolveTo({ref: {getDownloadURL: async () => 'avatar.jpg'}, totalBytes: 24});
    setPicture = jasmine.createSpy().and.resolveTo();
    await TestBed.configureTestingModule({
      imports: [ProfileComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {provide: AuthService, useValue: {currentUser: user, user$}},
        {provide: ActivityService, useValue: {getActivityForUser: () => activity}},
        {provide: DataService, useValue: {updateProfileDetails: update, updateProfileCover: setCover, uploadPictureToCloudStorage: setPicture}},
        {provide: SolutionService, useValue: {getAuthenticatedUserAllSolutions: load, getMemberProfileSolutions: memberLoad, addLikes}},
      ],
    }).overrideComponent(ProfileComponent, {
      remove: {imports: [NavbarModule, ChatbotModule, FooterComponent]},
      add: {schemas: [CUSTOM_ELEMENTS_SCHEMA], providers: [
        {provide: AngularFireFunctions, useValue: {httpsCallable: () => () => of(null)}},
        {provide: AngularFireStorage, useValue: {upload}},
      ]},
    }).overrideComponent(ProfileCoverComponent, {
      add: { providers: [{provide: AngularFireStorage, useValue: {upload}}] },
    }).compileComponents();
    fixture = TestBed.createComponent(ProfileComponent);
    profile = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('counts completed work, unique teammates and valid scores independently of search', () => {
    expect(profile.cards.length).toBe(2);
    expect(profile.cards[0].team).toBe(2);
    expect(profile.points).toBe(6.8);
    expect(fixture.nativeElement.querySelector('.score').textContent).toContain('6.8/10');
    expect(fixture.nativeElement.querySelectorAll('article footer button').length).toBe(3);
    profile.filterCards(' RIVER ');
    expect(profile.visibleCards.map(c => c.solution.solutionId)).toEqual(['one']);
    expect(profile.cards.length).toBe(2);
    profile.filterCards('');
    expect(profile.visibleCards.length).toBe(2);
  });

  it('reuses the activity and portfolio listeners on live profile updates and releases them on exit', () => {
    user$.next({...user, followers: '13'});
    fixture.detectChanges();
    expect(profile.user.followers).toBe('13');
    expect(load).toHaveBeenCalledTimes(1);
    expect(activity.observers.length).toBe(1);
    fixture.destroy();
    expect(activity.observed).toBeFalse();
    expect(solutions.observed).toBeFalse();
  });

  it('prefills edits and merges only changed fields when a live update arrives', async () => {
    profile.edit();
    expect(profile.draft.profileDescription).toBe('Hello');
    expect(profile.draft.location).toBe('');
    expect(profile.hideLocation).toBeTrue();
    profile.draft.employement = '  Designer ';
    user$.next({...user, education: 'New degree'});
    await profile.save();
    expect(update).toHaveBeenCalledOnceWith('u1', {employement: 'Designer'});
    expect(profile.user.education).toBe('New degree');
    expect(profile.editor.nativeElement.open).toBeFalse();
  });

  it('discards cancelled edits, leaves failed saves open and supports a retry', async () => {
    profile.edit();
    profile.draft.profileDescription = 'Discard';
    profile.editor.nativeElement.close();
    profile.edit();
    expect(profile.draft.profileDescription).toBe('Hello');
    profile.hideLocation = false;
    profile.draft.location = 'Boston';
    update.and.rejectWith(new Error('offline'));
    await profile.save();
    expect(profile.saveError).toBeTrue();
    expect(profile.editor.nativeElement.open).toBeTrue();
    update.and.resolveTo();
    await profile.save();
    expect(profile.user.location).toBe('Boston');
    profile.edit();
    profile.hideLocation = true;
    await profile.save();
    expect(update).toHaveBeenCalledWith('u1', {location: 'NA'});
  });

  it('checks photo type and size before uploading and updates the avatar in place', async () => {
    const file = (type: string, size: number) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(size)], 'a.jpg', {type}));
      return transfer.files;
    };
    await profile.startUpload(file('text/plain', 50));
    await profile.startUpload(file('image/jpeg', 5000000));
    expect(upload).not.toHaveBeenCalled();
    await profile.startUpload(file('image/jpeg', 24));
    expect(setPicture).toHaveBeenCalledOnceWith(user, {downloadURL: 'avatar.jpg', size: '24', path: 'avatar/u1-a.jpg'});
    expect(profile.picture).toBe('avatar.jpg');
  });

  it('renders the member cover and public work while keeping edits and game records private', async () => {
    const member = {uid: 'u2', email: 'visitor@example.test', profileCoverUrl: 'member-cover.jpg'};
    fixture.componentRef.setInput('member', member);
    fixture.detectChanges();
    expect(profile.cover).toBe('member-cover.jpg');
    expect(fixture.nativeElement.querySelector('.cover-button, .edit, .game, dialog')).toBeNull();
    expect(profile.cards.map(card => card.solution.solutionId)).toEqual(['memberItem']);
    expect(memberLoad).toHaveBeenCalledOnceWith(member.email);
    await profile.toggleLike(profile.cards[0].solution);
    expect(addLikes).toHaveBeenCalledWith(jasmine.objectContaining({likes: ['u1']}));
    fixture.componentRef.setInput('member', {...member, followers: '7'});
    fixture.detectChanges();
    expect(memberLoad).toHaveBeenCalledTimes(1);
    await profile.save();
    expect(update).not.toHaveBeenCalled();
  });

  it('uses the default landscape, follows live cover changes, and restores the default', () => {
    expect(profile.cover).toBe(defaultLandscape);
    user$.next({...user, profileCoverUrl: 'my-cover.jpg'});
    expect(profile.cover).toBe('my-cover.jpg');
    user$.next({...user, profileCoverUrl: ''});
    expect(profile.cover).toBe(defaultLandscape);
  });

  it('validates cover selection and updates only the cover after an explicit save', async () => {
    const coverFixture = TestBed.createComponent(ProfileCoverComponent);
    const editor = coverFixture.componentInstance;
    coverFixture.componentRef.setInput('uid', 'u1');
    coverFixture.detectChanges();
    editor.choose(new File(['x'], 'bad.txt', {type: 'text/plain'}));
    expect(editor.error).toBeTruthy();
    editor.choose(new File([new Uint8Array(5000000)], 'big.png', {type: 'image/png'}));
    expect(editor.error).toBe('profile.upload.errors.fileTooLarge');
    // Exercise the actual file input and the browser decoder with a 1px PNG.
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), c => c.charCodeAt(0));
    const file = new File([bytes], 'cover.png', {type: 'image/png'});
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const picker = coverFixture.nativeElement.querySelector('input');
    const image = coverFixture.nativeElement.querySelector('img');
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = reject;
    });
    picker.files = transfer.files;
    picker.dispatchEvent(new Event('change'));
    coverFixture.detectChanges();
    await loaded;
    expect(editor.canSave).toBeTrue();
    expect(editor.preview).toMatch(/^blob:/);
    expect(upload).not.toHaveBeenCalled();
    await editor.save();
    expect(upload).toHaveBeenCalledWith(jasmine.stringMatching(/^profile-covers\/u1\//), file);
    expect(setCover).toHaveBeenCalledOnceWith('u1', 'avatar.jpg');
    expect(setPicture).not.toHaveBeenCalled();
    coverFixture.componentRef.setInput('current', 'avatar.jpg');
    editor.restore();
    await editor.save();
    expect(setCover).toHaveBeenCalledWith('u1', '');
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

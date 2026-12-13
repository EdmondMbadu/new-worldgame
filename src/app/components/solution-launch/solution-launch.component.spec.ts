import { TranslateModule } from '@ngx-translate/core';
import { LaunchStudioService, Material } from './launch-studio.service';
import { SchoolService } from '../../services/school.service';
import { DataService } from '../../services/data.service';
import { LanguageService } from '../../services/language.service';
import { DiscussionNotificationsService } from '../../services/discussion-notifications.service';
import { DirectMessageService } from '../../services/direct-message.service';
import { SiteSettingsService } from '../../services/site-settings.service';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { LaunchSearchService } from './launch-search.service';
import { SolutionLaunchComponent } from './solution-launch.component';

describe('Solution Launch workspace', () => {
  const user = {uid:crypto.randomUUID(),firstName:'Sal',email:'sal@example.org'};
  const key = 'gsl:launch:1:' + user.uid + ':demo';
  let harness: RouterTestingHarness;
  let research: jasmine.Spy;
  beforeEach(async () => {
    research = jasmine.createSpy('search').and.returnValue(of({leads:[],generatedAt:'',nextPage:1,message:'No new matches'}));
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([
          {path:'solution-launch/:solutionId',component:SolutionLaunchComponent,data:{lane:'publish'}},
          {path:'solution-launch/:solutionId/fund',component:SolutionLaunchComponent,data:{lane:'fund'}},
        ]),
        provideHttpClient(),
        {provide: AuthService,useValue:{user$:of(user),currentUser:user}},
        {provide: SolutionService,useValue:{getSolution:()=>of({title:'Test project', description:'Students ask better questions.', solutionArea:'Education',isPrivate:true})}},
        { provide: SchoolService, useValue: { getPendingInvitesForEmail: () => of([]) } },
        { provide: DataService, useValue: {} },
        { provide: LanguageService, useValue: {
          currentLanguage: 'en', getLanguageOptions: () => [{code: 'en'}], languageChanges$: new Subject(),
        }},
        { provide: DiscussionNotificationsService, useValue: { watchUnreadCount: () => of(3) } },
        { provide: DirectMessageService, useValue: { watchUnreadCount: () => of(2) } },
        { provide: SiteSettingsService, useValue: { watchGsl2026BannerConfig: () => of({enabled:false}) } },
        {provide: LaunchStudioService,useValue:{recent:()=>of([{
          id:'report',type:'executive-summary',label:'Executive summary',heading:'Test project',
          state:'ready',time:1700100000000,byline:'Team',fr:false,text:'Our approach\n\nStudents ask questions.'
        } satisfies Material])}},
        {provide: LaunchSearchService,useValue:{pending:()=>undefined,search:research,
          read:()=>({leads:[],generatedAt:'',nextPage:1})}},
      ],
    });
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => localStorage.removeItem(key));

  it('shows immediate suggestions, starts research only on request and keeps guides on an empty result',async () => {
    const page = await harness.navigateByUrl('/solution-launch/demo/fund',SolutionLaunchComponent);
    const root = harness.routeNativeElement!;
    expect(root.querySelector('#leads-title')?.textContent).toContain('Funding');
    expect(root.textContent).toContain('Spencer Foundation');
    expect(root.textContent).not.toContain('Share solution');
    expect(research).not.toHaveBeenCalled();
    page.dialog.selectPlace();
    harness.detectChanges();
    expect(research).not.toHaveBeenCalled();
    page.dialog.apply({mode:'global'});
    harness.detectChanges();
    expect(research).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('No new matches');
    expect(root.textContent).toContain('Spencer Foundation');
    localStorage.removeItem('slp_publish_location:demo:'+user.uid);
  });

  it('displays progress without removing suggestions or issuing a duplicate search', async () => {
    const result = new Subject();
    research.and.returnValue(result);
    const page = await harness.navigateByUrl('/solution-launch/demo/fund', SolutionLaunchComponent);
    page.find('find');
    page.find('find');
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    expect(root.querySelector('.progress')?.textContent).toContain('funding opportunities');
    expect(root.textContent).toContain('Spencer Foundation');
    expect(root.querySelector('app-navbar #logo-sidebar')).toBeTruthy();
    expect(research).toHaveBeenCalledTimes(1);
    result.error(new Error('Offline'));
    harness.detectChanges();
    expect(root.querySelector('.progress')).toBeNull();
    expect(root.textContent).toContain('Search couldn’t finish');
  });

  it('inserts saved Studio text before the signature without losing the draft or opening mail', async () => {
    const page = await harness.navigateByUrl('/solution-launch/demo/fund', SolutionLaunchComponent);
    const root = harness.routeNativeElement!;
    const click = (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      harness.detectChanges();
    };
    page.dialog.inspect(page.starters[0]);
    page.dialog.compose();
    harness.detectChanges();
    click('.editor-tools button');
    click('launch-studio .row');
    expect(root.querySelector('launch-studio .prose-report')?.textContent).toContain('Students ask questions.');
    click('launch-studio .actions .primary');
    expect(page.dialog.letter.body).toContain('Students ask questions.\n\nThank you,');
    expect(page.dialog.letter.body).toContain('I’m exploring support');
    expect(page.dialog.panel).toBe('write');
    expect(page.entries).toEqual([]);
    page.dialog.reset();
  });

  it('restores the same notes and draft across launch sections and protects unsaved edits', async () => {
    const page = await harness.navigateByUrl('/solution-launch/demo',SolutionLaunchComponent);
    const lead = page.starters[0];
    page.dialog.inspect(lead);
    page.dialog.item!.notes = 'Ask about format';
    page.dialog.compose();
    page.dialog.letter.body = 'A lesson from the project';
    page.dialog.save();
    const saved = await harness.navigateByUrl('/solution-launch/demo/fund?view=saved',SolutionLaunchComponent);
    expect(saved.saved).toBeTrue();
    expect(saved.list.map(l=>l.name)).toEqual([lead.name]);
    expect(saved.entry(lead)?.draft?.body).toBe('A lesson from the project');
    saved.dialog.inspect(lead);
    saved.dialog.item!.notes = 'Unsaved change';
    saved.dialog.close();
    expect(saved.dialog.discard).toBeTrue();
    saved.dialog.reset();
    expect(saved.entry(lead)?.notes).toBe('Ask about format');
  });
});

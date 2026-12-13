import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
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
      providers: [
        provideRouter([
          {path:'solution-launch/:solutionId',component:SolutionLaunchComponent,data:{lane:'publish'}},
          {path:'solution-launch/:solutionId/fund',component:SolutionLaunchComponent,data:{lane:'fund'}},
        ]),
        provideHttpClient(),
        {provide: AuthService,useValue:{user$:of(user)}},
        {provide: SolutionService,useValue:{getSolution:()=>of({title:'Test project',solutionArea:'Education',isPrivate:true})}},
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
    expect(root.querySelector('h2')?.textContent).toContain('Funding');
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

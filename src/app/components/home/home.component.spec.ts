import { communityShareUrl, shareDestinations } from "src/app/utils/solution-share";
import { of } from 'rxjs';
import { Solution } from 'src/app/models/solution';
import { SolutionService } from 'src/app/services/solution.service';
import { HomeComponent } from './home.component';

describe('Community home feed', () => {
  let component: HomeComponent;
  let service: jasmine.SpyObj<SolutionService>;
  const featured: Solution[] = Array.from({ length: 12 }, (_, i) => ({
    solutionId: String(i), title: 'Solution ' + i, finished: 'true',
  }));
  const recent: Solution = {solutionId: 'draft', title: 'New idea', finished: 'false'};

  beforeEach(() => {
    service = jasmine.createSpyObj('SolutionService', ['getHomePageSolutions', 'getCommunitySolutionsPage']);
    service.getHomePageSolutions.and.returnValue(of(featured));
    service.getCommunitySolutionsPage.and.resolveTo({
      solutions: [featured[0], recent], hasMore: false, cursor: null,
    });
    const stub = {} as any;
    component = new HomeComponent(stub, service, stub, stub, stub, stub, stub, stub, stub, stub, stub);
  });

  afterEach(() => component.ngOnDestroy());

  it('renders a full featured page before requesting recent cards, then skips duplicates', async () => {
    await component.loadCommunitySolutions(true);
    expect(component.communitySolutions.length).toBe(12);
    expect(service.getCommunitySolutionsPage).not.toHaveBeenCalled();
    expect(component.communityRoute(featured[0])).toBe('/solution-view');
    await component.loadCommunitySolutions();
    expect(component.communitySolutions.length).toBe(13);
    expect(component.communitySolutions[12]).toEqual(recent);
    expect(component.communityRoute(recent)).toBe('/solution-preview');
    expect(component.hasMoreCommunitySolutions).toBeFalse();
  });

  it('fills a partial first page with recent cards', async () => {
    service.getHomePageSolutions.and.returnValue(of(featured.slice(0, 2)));
    await component.loadCommunitySolutions(true);
    expect(component.communitySolutions.map(item => item.solutionId)).toEqual(['0', '1', 'draft']);
  });

  it('requests only the selected status for work in progress', async () => {
    component.communityFilter = 'in-development';
    service.getCommunitySolutionsPage.and.resolveTo({solutions:[recent], hasMore:false, cursor:null});
    await component.loadCommunitySolutions(true);
    expect(service.getHomePageSolutions).not.toHaveBeenCalled();
    expect(service.getCommunitySolutionsPage).toHaveBeenCalledOnceWith('in-development', 12, null);
    expect(component.communitySolutions).toEqual([recent]);
  });

  it('keeps team uploads and supplies a local illustration for missing images', () => {
    const image = 'https://example.org/solutions%2Fclimate.webp';
    expect(component.communityCover({image})).toBe(image);
    expect(component.communityCover({title:'Solar energy'})).toBe('/assets/img/community/energy.webp');
  });
});

describe('Solution share links', () => {
  it('uses clean reader links and encodes the title and URL once per destination', () => {
    const title = 'Water & food #1 + été';
    const url = communityShareUrl('/solution-preview', 'a b');
    expect(url).toBe('https://globalsolutionlab.com/share/solution-preview/a%20b');
    const links = shareDestinations(title, url);
    expect(new URL(links.X).searchParams.get('text')).toBe(title);
    expect(new URL(links.X).searchParams.get('url')).toBe(url);
    expect(new URL(links.Facebook).searchParams.get('u')).toBe(url);
    expect(new URL(links.LinkedIn).searchParams.get('url')).toBe(url);
    expect(new URL(links.WhatsApp).searchParams.get('text')).toBe(title + '\n' + url);
    expect(new URL(links.Email).searchParams.get('body')).toBe(url);
  });
});

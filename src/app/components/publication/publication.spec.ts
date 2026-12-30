import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { BehaviorSubject, of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { PublicationCatalog } from '../../services/publication-catalog';
import { AuthorComponent } from './author.component';
import { EditorComponent } from './editor.component';

describe('Publication pages', () => {
  const item = {
    i:1908, s:'climate-change-and-regeneration', t:'Climate Change and Regeneration', a:'Climate',
    names:['Mohanad Aljarboua','Gurinder Singh'], image:'/assets/img/community/1908.webp', minutes:6,
  };
  let account: BehaviorSubject<any>;
  let callable: jasmine.Spy;
  beforeEach(async () => {
    account = new BehaviorSubject({uid:'member'});
    callable = jasmine.createSpy().and.returnValue(of({
      fields:{title:item.t},current:{revision:0,changes:{}},history:[],suggestions:[],reviewer:true,
    }));
    await TestBed.configureTestingModule({
      imports:[AuthorComponent,EditorComponent],
      providers:[
        provideRouter([]),
        {provide:ActivatedRoute,useValue:{snapshot:{
          queryParamMap:convertToParamMap({name:'Mohanad Aljarboua',edit:1}),
          paramMap:convertToParamMap({key:'a1908'}),
        }}},
        {provide:AuthService,useValue:{user$:account}},
        {provide:PublicationCatalog,useValue:{
          archive:async()=>[item],
          catalog:async()=>({rows:[item,{...item,i:2,image:'',names:['Other'],credit:'Advisors: Mohanad Aljarboua'}]}),
        }},
      ],
    }).overrideComponent(EditorComponent, {
      add:{providers:[{provide:AngularFireFunctions,useValue:{httpsCallable:()=>callable}}]},
    }).compileComponents();
  });

  it('shows report artwork and a category fallback for credited work',async()=>{
    const fixture=TestBed.createComponent(AuthorComponent);
    fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
    const root=fixture.nativeElement;
    const covers=root.querySelectorAll('article img');
    expect(covers.length).toBe(2);
    expect(covers[0].getAttribute('src')).toBe(item.image);
    expect(covers[1].getAttribute('src')).toBe('/assets/img/community/climate.webp');
    expect(root.querySelector('article a').getAttribute('href')).toBe('/solutions/'+item.s+'/');
    expect(root.querySelectorAll('article button').length).toBe(2);
  });

  it('shows only the suggestion form when a member opens an old edit link', async()=>{
    const fixture=TestBed.createComponent(EditorComponent);
    fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
    expect(callable).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain('Manage publication');
    expect(fixture.nativeElement.querySelector('#suggestion')).toBeTruthy();
  });

  it('opens management only after an admin read and hides it on account switch',async()=>{
    account.next({uid:'editor',admin:'true'});
    const fixture=TestBed.createComponent(EditorComponent);
    fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Manage publication');
    account.next({uid:'member'});
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Manage publication');
    expect(fixture.nativeElement.textContent).not.toContain('Check editorial inbox');
  });
});

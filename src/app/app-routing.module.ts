import { inject, NgModule } from '@angular/core';
import { Router, RouterModule, Routes } from '@angular/router';
import { adminCanMatch } from './admin/admin-can-match.guard';
import { playgroundCanMatch } from './playground/playground-can-match.guard';
import { PageNotFoundComponent } from './components/page-not-found/page-not-found.component';
import { authPathsCanMatch } from './auth/auth-paths.can-match';
import { dynamicCampaignCanMatch } from './campaign-public/campaign-public-can-match.guard';
import { protectedPathsCanMatch } from './protected/protected-paths.can-match';

const routes: Routes = [
  { path:'publication/:key',loadComponent:()=>import('./components/publication/editor.component').then(m=>m.EditorComponent) },
  { path:'report-author',loadComponent:()=>import('./components/publication/author.component').then(m=>m.AuthorComponent) },
  {
    path: 'blogs/instructions',
    title: 'How to use Global Solutions Lab',
    loadComponent: () => import('./blogs/instructions/instructions.component').then(m => m.InstructionsComponent),
  },
  {
    path: 'get-started',
    loadComponent: () => import('./components/welcome/welcome.component').then(m => m.WelcomeComponent),
  },
  {
    path: 'welcome',
    loadComponent: () => import('./components/welcome/welcome.component').then(m => m.WelcomeComponent),
  },
  {
    path: 'login',
    loadComponent: () => import('./components/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    canMatch: [(_route, segments) => ['full-discussion', 'challenge-discussion'].includes(segments[0]?.path)],
    loadChildren: () => import('./protected/discussion-page.module').then((m) => m.DiscussionPageModule),
  },
  {
    path: 'create-solution',
    loadChildren: () => import('./components/create-solution/create-solution.routes').then(m => m.createSolutionRoutes),
  },
  {
    path: 'whiteboard/:id',
    loadChildren: () => import('./components/whiteboard/whiteboard.routes').then(m => m.whiteboardRoutes),
  },
  {
    path: 'solution-details/:id',
    loadChildren: () => import('./components/solution-details/solution-details.routes').then(m => m.solutionDetailsRoutes),
  },
  {
    path: 'user-profile/:id',
    loadComponent: () => import('./components/user-profile/user-profile.component').then(m => m.UserProfileComponent),
  },
  {
    path: 'operating-manual',
    loadComponent: () => import('./components/operating-manual/operating-manual.component').then(m => m.OperatingManualComponent),
  },
  {
    path: 'profile',
    loadChildren: () => import('./components/profile/profile.routes').then(m => m.profileRoutes),
  },
  {
    path: 'dashboard/:id',
    loadChildren: () => import('./protected/dashboard-page.module').then((m) => m.DashboardPageModule),
  },
  {
    path: 'playground-steps/:id',
    loadChildren: () => import('./playground/playground-steps-page.module').then((m) => m.PlaygroundStepsPageModule),
  },
  {
    path: 'landing-alternative',
    loadComponent: () => import('./components/landing-alternative/landing-alternative.component').then(m => m.LandingAlternativeComponent),
  },
  {
    // /unmet is a standalone document that Hosting serves directly. This route
    // only catches in-app links and ng serve, and hands over to that document.
    path: 'unmet',
    pathMatch: 'full',
    loadComponent: () => import('./components/unmet-launcher/unmet-launcher.component').then(m => m.UnmetLauncherComponent),
  },
  {
    // Direct visits hit the static library on Hosting. Its member entry
    // returns to the canonical route without adding a browser history entry.
    path: 'member-library',
    pathMatch: 'full',
    redirectTo: ({queryParams, fragment}) => inject(Router).createUrlTree(['/solutions'], {
      queryParams, fragment: fragment ?? undefined,
    }),
  },
  {
    path: 'solutions',
    pathMatch: 'full',
    title: 'Solutions Library · Global Solutions Lab',
    loadComponent: () => import('./components/solutions-launcher/solutions-library.component').then(m => m.SolutionsLibraryComponent),
  },
  {
    path: 'solutions/:slug',
    loadComponent: () => import('./components/solutions-launcher/solutions-launcher.component').then(m => m.SolutionsLauncherComponent),
  },
  {
    // /everyone is a standalone document too (unmet/src/everyone), served from
    // /unmet/everyone/. Same hand-over as /unmet.
    path: 'everyone',
    pathMatch: 'full',
    loadComponent: () => import('./components/everyone-launcher/everyone-launcher.component').then(m => m.EveryoneLauncherComponent),
  },
  { path: 'community-brief/:token', loadComponent: () => import('./community-starter/shared-starter-brief.component').then(m => m.SharedStarterBriefComponent) },
  {
    path: 'start-a-solution',
    loadComponent: () => import('./community-starter/community-starter.component').then(m => m.CommunityStarterComponent),
  },
  {
    path: 'create-class',
    loadComponent: () => import('./components/create-class/create-class.component').then(m => m.CreateClassComponent),
  },
  {
    path: 'games/last-light',
    pathMatch: 'full',
    data: { game: 'last-light' },
    loadComponent: () => import('./games/game-launcher.component').then((m) => m.GameLauncherComponent),
  },
  {
    path: 'games/lost-in-orbit',
    pathMatch: 'full',
    loadComponent: () => import('./games/game-launcher.component').then((m) => m.GameLauncherComponent),
  },
  {
    path: 'games',
    pathMatch: 'full',
    loadComponent: () => import('./games/games-catalog.component').then((m) => m.GamesCatalogComponent),
  },
  {
    path: '',
    canMatch: [authPathsCanMatch],
    loadChildren: () => import('./auth/auth.module').then((m) => m.AuthModule),
  },
  {
    path: 'solution-launch/:solutionId/site',
    loadChildren: () =>
      import('./campaign-studio/campaign-studio.module').then(
        (m) => m.CampaignStudioModule
      ),
  },
  {
    path: 'campaigns/:slug',
    canMatch: [dynamicCampaignCanMatch],
    loadChildren: () =>
      import('./campaign-public/campaign-public.module').then(
        (m) => m.CampaignPublicModule
      ),
  },
  {
    path: 'home',
    loadChildren: () =>
      import('./protected/home-page.module').then((m) => m.HomePageModule),
  },
  {
    path: 'problem-list-view',
    loadChildren: () =>
      import('./protected/problem-list-view-page.module').then(
        (m) => m.ProblemListViewPageModule
      ),
  },
  {
    path: 'home-challenge',
    loadChildren: () => import('./protected/home-challenge-page.module').then(m => m.HomeChallengePageModule),
  },
  {
    path: 'challenge-spaces',
    loadChildren: () =>
      import('./protected/challenge-spaces-page.module').then(
        (m) => m.ChallengeSpacesPageModule
      ),
  },
  {
    path: '',
    canMatch: [playgroundCanMatch],
    loadChildren: () =>
      import('./playground/playground.module').then(
        (m) => m.PlaygroundModule
      ),
  },
  {
    path: '',
    canMatch: [adminCanMatch],
    loadChildren: () =>
      import('./admin/admin.module').then((m) => m.AdminModule),
  },
  {
    path: '',
    canMatch: [protectedPathsCanMatch],
    loadChildren: () =>
      import('./protected/protected.module').then((m) => m.ProtectedModule),
  },
  {
    path: '',
    loadChildren: () =>
      import('./public/public.module').then((m) => m.PublicModule),
  },

  { path: '**', component: PageNotFoundComponent },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      anchorScrolling: 'enabled', //  ← NEW
      scrollPositionRestoration: 'enabled', //  (nice to have)
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}

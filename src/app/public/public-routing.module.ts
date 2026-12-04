import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { NoAuthGuard } from '../services/no-auth.guard';
import { LandingPageComponent } from '../components/landing-page/landing-page.component';
import { LandingTestComponent } from '../components/landing-test/landing-test.component';
import { LandingCollegeComponent } from '../components/landing-college/landing-college.component';
import { LandingUnComponent } from '../components/landing-un/landing-un.component';
import { LandingCommunityComponent } from '../components/landing-community/landing-community.component';
import { CareersComponent } from '../blogs/careers/careers.component';
import { PrivacyComponent } from '../blogs/privacy/privacy.component';
import { FeaturesComponent } from '../blogs/features/features.component';
import { NwgStepsComponent } from '../blogs/nwg-steps/nwg-steps.component';
import { TournamentComponent } from '../blogs/tournament/tournament.component';
import { StateOfWorldComponent } from '../blogs/state-of-world/state-of-world.component';
import { AskBuckyComponent } from '../blogs/ask-bucky/ask-bucky.component';
import { FacilitatorsComponent } from '../blogs/facilitators/facilitators.component';
import { SamplePrefferedStatesComponent } from '../blogs/sample-preffered-states/sample-preffered-states.component';
import { InstructionsComponent } from '../blogs/instructions/instructions.component';
import { PricingPlansComponent } from '../blogs/pricing-plans/pricing-plans.component';
import { ContactUsComponent } from '../blogs/contact-us/contact-us.component';
import { OurTeamComponent } from '../components/our-team/our-team.component';
import { NwgAiComponent } from '../blogs/nwg-ai/nwg-ai.component';
import { CareersSocialComponent } from '../blogs/careers-social/careers-social.component';
import { GlobalStatisticalToolsComponent } from '../blogs/global-statistical-tools/global-statistical-tools.component';
import { NwgNewsComponent } from '../blogs/nwg-news/nwg-news.component';
import { WeeklyBriefSampleComponent } from '../blogs/weekly-brief-sample/weekly-brief-sample.component';
import { ArchivePicturesComponent } from '../blogs/archive-pictures/archive-pictures.component';
import { EvaluatorsComponent } from '../blogs/evaluators/evaluators.component';
import { CustomGptDesignScienceStoryboardComponent } from '../blogs/custom-gpt-design-science-storyboard/custom-gpt-design-science-storyboard.component';
import { NwgSolutionTourComponent } from '../blogs/nwg-solution-tour/nwg-solution-tour.component';
import { WelcomeComponent } from '../components/welcome/welcome.component';
import { GlobalLabComponent } from '../blogs/global-lab/global-lab.component';
import { GlobalLabsComponent } from '../blogs/global-labs/global-labs.component';
import { GlobalRegisterComponent } from '../blogs/global-register/global-register.component';
import { GlobalRegistersComponent } from '../blogs/global-registers/global-registers.component';
import { NewFeaturesComponent } from '../blogs/new-features/new-features.component';
import { WorkshopComponent } from '../blogs/workshop/workshop.component';
import { WorkshopRegisterComponent } from '../blogs/workshop-register/workshop-register.component';
import { TemplateThanksComponent } from '../blogs/template-thanks/template-thanks.component';
import { PrimerComponent } from '../blogs/primer/primer.component';
import { PrimerRegisterComponent } from '../blogs/primer-register/primer-register.component';
import { WorldgamePacketComponent } from '../blogs/worldgame-packet/worldgame-packet.component';
import { ChabotStandaloneComponent } from '../game/chabot-standalone/chabot-standalone.component';
import { BuckyComponent } from '../blogs/bucky/bucky.component';
import { TournamentLandingComponent } from '../blogs/tournament-landing/tournament-landing.component';
import { TournamentUniversityComponent } from '../blogs/tournament-university/tournament-university.component';
import { AskAnythingComponent } from '../blogs/ask-anything/ask-anything.component';
import { AskFeedbackComponent } from '../blogs/ask-feedback/ask-feedback.component';
import { EmailFeedbackComponent } from '../blogs/email-feedback/email-feedback.component';
import { OperatingManualComponent } from '../components/operating-manual/operating-manual.component';
import { OverviewComponent } from '../components/overview/overview.component';
import { OtherAisComponent } from '../components/other-ais/other-ais.component';
import { TournamentInstructionsComponent } from '../blogs/tournament-instructions/tournament-instructions.component';
import { ChesterReportComponent } from '../blogs/chester-report/chester-report.component';
import { CommunitySponsorshipComponent } from '../blogs/community-sponsorship/community-sponsorship.component';
import { GslSponsorshipComponent } from '../blogs/gsl-sponsorship/gsl-sponsorship.component';
import { IntellectualPropertyComponent } from '../blogs/intellectual-property/intellectual-property.component';
import { SolutionAThonComponent } from '../blogs/solution-a-thon/solution-a-thon.component';
import { SolutionAThonHubsComponent } from '../blogs/solution-a-thon-hubs/solution-a-thon-hubs.component';
import { SolutionAThonSponsorsComponent } from '../blogs/solution-a-thon-sponsors/solution-a-thon-sponsors.component';
import { SlpPublishComponent } from '../components/slp-publish/slp-publish.component';
import { SlpFundComponent } from '../components/slp-fund/slp-fund.component';
import { SlpPartnerComponent } from '../components/slp-partner/slp-partner.component';
import { SlpReachComponent } from '../components/slp-reach/slp-reach.component';
import { DymaxionComponent } from '../components/dymaxion/dymaxion.component';
import { DrcClinicCampaignComponent } from '../components/drc-clinic-campaign/drc-clinic-campaign.component';
import { TournamentDetailsComponent } from '../components/tournament-details/tournament-details.component';
import { BoundlessSfComponent } from '../blogs/boundless-sf/boundless-sf.component';
import { AiPositionComponent } from '../blogs/ai-position/ai-position.component';
import { ForProfessorsComponent } from '../blogs/for-professors/for-professors.component';

const routes: Routes = [
  { path: '', component: LandingPageComponent, canActivate: [NoAuthGuard] },
  { path: 'landing', component: LandingTestComponent },
  { path: 'landing-college', component: LandingCollegeComponent },
  { path: 'landing-un', component: LandingUnComponent },
  { path: 'landing-community', component: LandingCommunityComponent },
  { path: 'careers', component: CareersComponent },
  { path: 'privacy', component: PrivacyComponent },
  { path: 'intellectual-property', component: IntellectualPropertyComponent },
  { path: 'blogs/features', component: FeaturesComponent },
  { path: 'blogs/nwg-steps', component: NwgStepsComponent },
  { path: 'blogs/tournament', component: TournamentComponent },
  { path: 'blogs/state-of-world', component: StateOfWorldComponent },
  // Replaced by the Solutions Library at /solutions (the solutions/ folder). Hosting redirects this address;
  // the launcher covers in-app links and ng serve.
  { path: 'blogs/solution-libraries', loadComponent: () => import('../components/solutions-launcher/solutions-launcher.component').then(m => m.SolutionsLauncherComponent) },
  { path: 'blogs/ask-bucky', component: AskBuckyComponent },
  { path: 'blogs/facilitators', component: FacilitatorsComponent },
  {
    path: 'blogs/sample-preferred-states',
    component: SamplePrefferedStatesComponent,
  },
  { path: 'blogs/instructions', component: InstructionsComponent },
  { path: 'pricing', component: PricingPlansComponent },
  { path: 'plans', component: PricingPlansComponent },
  { path: 'contact', component: ContactUsComponent },
  { path: 'contact-us', component: ContactUsComponent },
  { path: 'our-team', component: OurTeamComponent },
  { path: 'blogs/nwg-ai', component: NwgAiComponent },
  { path: 'social-media', component: CareersSocialComponent },
  {
    path: 'blogs/global-statistical-tools',
    component: GlobalStatisticalToolsComponent,
  },
  { path: 'nwg-news', component: NwgNewsComponent },
  { path: 'weekly-intelligence-brief', component: WeeklyBriefSampleComponent },
  { path: 'archive-pictures', component: ArchivePicturesComponent },
  { path: 'evaluators', component: EvaluatorsComponent },
  {
    path: 'blogs/custom-storyboard',
    component: CustomGptDesignScienceStoryboardComponent,
  },
  { path: 'blogs/nwg-solution-tour', component: NwgSolutionTourComponent },
  { path: 'get-started', component: WelcomeComponent },
  { path: 'welcome', component: WelcomeComponent },
  { path: 'global-lab', component: GlobalLabComponent },
  { path: 'global-labs', component: GlobalLabsComponent },
  { path: 'solution-a-thon', component: SolutionAThonComponent },
  { path: 'gsl-solution-a-thon', component: SolutionAThonComponent },
  { path: 'solution-a-thon-hubs', component: SolutionAThonHubsComponent },
  { path: 'solution-a-thon-sponsors', component: SolutionAThonSponsorsComponent },
  { path: 'global-register', component: GlobalRegisterComponent },
  { path: 'global-registers', component: GlobalRegistersComponent },
  {
    path: 'drexel-register',
    component: GlobalRegisterComponent,
    data: { drexelOnly: true },
  },
  {
    path: 'global-register-drexel',
    component: GlobalRegisterComponent,
    data: { drexelOnly: true },
  },
  { path: 'blogs/new-features', component: NewFeaturesComponent },
  { path: 'workshop', component: WorkshopComponent },
  { path: 'workshop-register', component: WorkshopRegisterComponent },
  { path: 'thank-you', component: TemplateThanksComponent },
  { path: 'primer', component: PrimerComponent },
  { path: 'primer-register', component: PrimerRegisterComponent },
  { path: 'blogs/worldgame-packet', component: WorldgamePacketComponent },
  { path: 'ask-bucky', component: ChabotStandaloneComponent },
  { path: 'bucky', component: BuckyComponent },
  { path: 'tournament-landing', component: TournamentLandingComponent },
  { path: 'tournament-university', component: TournamentUniversityComponent },
  { path: 'ask-anything', component: AskAnythingComponent },
  { path: 'ask-feedback', component: AskFeedbackComponent },
  { path: 'email-feedback', component: EmailFeedbackComponent },
  { path: 'operating-manual', component: OperatingManualComponent },
  { path: 'about', component: OverviewComponent },
  { path: 'overview', component: OverviewComponent },
  { path: 'other-ais', component: OtherAisComponent },
  { path: 'tournament-instructions', component: TournamentInstructionsComponent },
  { path: 'chester-report', component: ChesterReportComponent },
  { path: 'community-sponsorship', component: CommunitySponsorshipComponent },
  { path: 'gsl-sponsorship', component: GslSponsorshipComponent },
  { path: 'boundless-sf', component: BoundlessSfComponent },
  { path: 'ai-position', component: AiPositionComponent },
  { path: 'position-on-ai', component: AiPositionComponent },
  { path: 'our-position-on-ai', component: AiPositionComponent },
  { path: 'for-professors', component: ForProfessorsComponent },
  { path: 'professors', component: ForProfessorsComponent },
  { path: 'for-faculty', component: ForProfessorsComponent },
  { path: 'solution-launch/:solutionId/fund', component: SlpFundComponent },
  { path: 'solution-launch/:solutionId/partner', component: SlpPartnerComponent },
  { path: 'solution-launch/:solutionId/reach', component: SlpReachComponent },
  { path: 'solution-launch/:solutionId', component: SlpPublishComponent },
  { path: 'solution-launch', component: SlpPublishComponent },
  { path: 'slp/:solutionId/fund', component: SlpFundComponent },
  { path: 'slp/:solutionId/partner', component: SlpPartnerComponent },
  { path: 'slp/:solutionId/reach', component: SlpReachComponent },
  { path: 'slp/:solutionId', component: SlpPublishComponent },
  { path: 'slp', component: SlpPublishComponent },
  { path: 'fund', component: SlpFundComponent },
  { path: 'partner', component: SlpPartnerComponent },
  { path: 'reach', component: SlpReachComponent },
  { path: 'dymaxion', component: DymaxionComponent },
  {
    path: 'campaigns/power-drc-clinics',
    component: DrcClinicCampaignComponent,
  },
  {
    path: 'tournament-details/:id',
    component: TournamentDetailsComponent,
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PublicRoutingModule {}

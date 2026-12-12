import { getLanguage, setLanguage as saveGameLanguage } from '../../../../content/last-light-locale';
import {
  AfterViewInit,
  Component,
  ElementRef,
  Inject,
  OnInit,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser, ViewportScroller } from '@angular/common';
import { DataService } from '../../services/data.service';
import { Meta, Title } from '@angular/platform-browser';
import { geoMercator, geoPath } from 'd3-geo';

type ClinicStage =
  | 'online'
  | 'verification'
  | 'assessment'
  | 'ready';

type Language = 'en' | 'fr';

interface ClinicProfile {
  id: string;
  index: string;
  name: string;
  nameFr: string;
  location: string;
  locationFr: string;
  stage: ClinicStage;
  stageLabel: string;
  stageLabelFr: string;
  images: string[];
  description: string;
  descriptionFr: string;
  nextMilestone: string;
  nextMilestoneFr: string;
  capacity?: string;
  capacityFr?: string;
  careAreas?: string[];
  careAreasFr?: string[];
}

@Component({
  selector: 'app-drc-clinic-campaign',
  templateUrl: './drc-clinic-campaign.component.html',
  styleUrls: [
    './drc-clinic-campaign.component.css',
    './drc-clinic-campaign.video.css',
    './drc-clinic-campaign.evidence.css',
    './drc-clinic-campaign.power.css',
    './drc-clinic-campaign.donation.css',
    './drc-clinic-campaign.clinics.css',
    './drc-clinic-campaign.team.css',
    './drc-clinic-campaign.design.css',
  ],
  standalone: false,
})
export class DrcClinicCampaignComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly sections = [
    { id: 'video', en: 'Film', fr: 'Film' },
    { id: 'field-proof', en: 'Progress', fr: 'Travaux' },
    { id: 'team', en: 'Team', fr: 'Équipe' },
    { id: 'geography', en: 'Map', fr: 'Carte' },
    { id: 'clinics', en: 'Clinics', fr: 'Centres' },
    { id: 'system', en: 'Solar', fr: 'Solaire' },
    { id: 'ledger', en: 'Budget', fr: 'Budget' },
  ];
  readonly teamMembers = [
    'Nicholson Thamba Vuadi', 'Yves Thamba', 'Augustin Phambu', 'Blessing Nguama',
    'Peter Kamango', 'Clayton Nzau', 'Isaac Tembo', 'Mysterdie Nzinga', 'Francis Thamba',
  ];
  readonly teamPhotos = [
    { src: 'assets/campaigns/drc-clinics/team/team-portrait.jpg',
      alt: 'Members of the DRC Health Clinic Electrification Team together',
      fr: 'Des membres de l’équipe d’électrification des centres de santé en RDC réunis',
      caption: 'The project team', captionFr: 'L’équipe du projet' },
    { src: 'assets/campaigns/drc-clinics/team/team-at-work.jpg',
      alt: 'Team members working together around a table with laptops',
      fr: 'Les membres de l’équipe travaillent ensemble autour d’une table',
      caption: 'Planning the work', captionFr: 'Préparation des travaux' },
  ];
  teamPhotoIndex = 0;
  get teamPhoto() { return this.teamPhotos[this.teamPhotoIndex]; }
  changeTeamPhoto(step: number) {
    this.teamPhotoIndex = (this.teamPhotoIndex + step + this.teamPhotos.length) % this.teamPhotos.length;
  }

  activeSection = 'video';
  private sectionObserver?: IntersectionObserver;
  @ViewChild('missionHeader') private header!: ElementRef<HTMLElement>;
  @ViewChild('clinicTrack') private clinicTrack!: ElementRef<HTMLElement>;

  @ViewChild('drcMap') private drcMap?: ElementRef<SVGSVGElement>;
  @ViewChild('campaignVideo') private campaignVideo?: ElementRef<HTMLVideoElement>;

  readonly donationUrl = 'https://buy.stripe.com/8wM5lR1IK2og8r6000';
  readonly solutionUrl =
    'https://globalsolutionlab.com/solution-view/o0eqjssL6yn1qZVqAY60';
  readonly presentationUrl =
    'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/ndingi%2FNDINGI%20Clinic%20Electrification%20Scale-Up%20Project%20DAY%204.pptx.pdf?alt=media&token=c60bb41a-d6d7-4b6b-bc94-32f6c51735e8';
  readonly achievedMasterImage = 'assets/campaigns/drc-clinics/ndingi-achieved-master-v1.jpg';
  readonly powerOffImage = 'assets/campaigns/drc-clinics/ndingi-achieved-power-off-v1.jpg';
  readonly powerOnImage = 'assets/campaigns/drc-clinics/ndingi-achieved-power-on-v1.jpg';
  readonly videoThumbnail = this.powerOnImage;
  readonly videoSources: Record<Language, string> = {
    en: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/nwgNewsVideos%2Fvideos%2F2026%2Fux8SCCU6hH3WYwBznYrE-drc-health-clinis-v1.mp4?alt=media&token=1f5c043b-45e6-4bee-a0a4-0306ab96bef0',
    fr: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/nwgNewsVideos%2Fvideos%2F2026%2FDVsh6rzPOrOngXEOv8Z4-drc-clinics-french.mp4?alt=media&token=f06bc90d-bf2f-46e1-b05c-284b514ef1d1',
  };

  readonly clinics: ClinicProfile[] = [
    {
      id: 'ndingi',
      index: '01',
      name: 'Ndingi Clinic',
      nameFr: 'Clinique de Ndingi',
      location: 'Ndingi · Tshela Territory · Kongo Central',
      locationFr: 'Ndingi · Territoire de Tshela · Kongo Central',
      stage: 'online',
      stageLabel: 'Solar power installed',
      stageLabelFr: 'Énergie solaire installée',
      images: [
        this.achievedMasterImage,
        'assets/campaigns/drc-clinics/ndingi-solar-installation.png',
        'assets/campaigns/drc-clinics/ndingi-care-after-dark.png',
      ],
      description:
        'Solar power now serves the maternity ward, laboratory, inpatient rooms, consultation office, and operating room.',
      descriptionFr:
        'L’énergie solaire alimente désormais la maternité, le laboratoire, les chambres, le cabinet de consultation et la salle d’opération.',
      nextMilestone: 'Publish the first-year results report',
      nextMilestoneFr: 'Publier le rapport des résultats de la première année',
      capacity: '2.0 kW solar system',
      capacityFr: 'Système solaire de 2,0 kW',
      careAreas: [
        'Maternity',
        'Laboratory',
        'Inpatient rooms',
        'Consultation',
        'Operating room',
      ],
      careAreasFr: [
        'Maternité',
        'Laboratoire',
        'Chambres d’hospitalisation',
        'Consultation',
        'Salle d’opération',
      ],
    },
    {
      id: 'nganga-tsanga',
      index: '02',
      name: 'Centre de santé ophtalmologique CEAC / Nganga–Tsanga',
      nameFr: 'Centre de santé ophtalmologique CEAC / Nganga–Tsanga',
      location: '17 km from Tsanga Nord · Democratic Republic of the Congo',
      locationFr: 'À 17 km de Tsanga Nord · République démocratique du Congo',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: ['assets/campaigns/drc-clinics/nganga-tsanga-01.jpg'],
      description:
        'The clinic has been visited and documented. The next step is to confirm the final system size and schedule the solar installation.',
      descriptionFr:
        'Le centre a été visité et documenté. La prochaine étape consiste à confirmer la taille finale du système et à programmer l’installation solaire.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'nsioni',
      index: '03',
      name: 'Centre de santé ophtalmologique CEAC Nsioni',
      nameFr: 'Centre de santé ophtalmologique CEAC Nsioni',
      location: 'Democratic Republic of the Congo · Exact location to be confirmed',
      locationFr: 'République démocratique du Congo · Lieu exact à confirmer',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/nsioni-01.jpg',
        'assets/campaigns/drc-clinics/nsioni-02.jpg',
      ],
      description:
        'The clinic has been visited and photographed. The next step is to confirm the final system size and schedule the solar installation.',
      descriptionFr:
        'Le centre a été visité et photographié. La prochaine étape consiste à confirmer la taille finale du système et à programmer l’installation solaire.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'kiobo-kwimba',
      index: '04',
      name: 'Centre de santé CEAC Kiobo–Kwimba',
      nameFr: 'Centre de santé CEAC Kiobo–Kwimba',
      location: 'Democratic Republic of the Congo · Exact location to be confirmed',
      locationFr: 'République démocratique du Congo · Lieu exact à confirmer',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/kiobo-kwimba-01.jpg',
        'assets/campaigns/drc-clinics/kiobo-kwimba-02.jpg',
        'assets/campaigns/drc-clinics/kiobo-kwimba-03.jpg',
        'assets/campaigns/drc-clinics/kiobo-kwimba-04.jpg',
        'assets/campaigns/drc-clinics/kiobo-kwimba-05.jpg',
      ],
      description:
        'The clinic has been visited and documented through five photographs of its exterior, treatment rooms, and current condition. It is ready for final system sizing and installation scheduling.',
      descriptionFr:
        'Le centre a été visité et documenté grâce à cinq photographies de son extérieur, de ses salles de soins et de son état actuel. Il est prêt pour le dimensionnement final du système et la programmation de l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'mont-sinai',
      index: '05',
      name: 'Centre Hospitalier Mont Sinaï',
      nameFr: 'Centre Hospitalier Mont Sinaï',
      location: 'Boma · Kongo Central · Democratic Republic of the Congo',
      locationFr: 'Boma · Kongo Central · République démocratique du Congo',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/mont-sinai-01.jpg',
        'assets/campaigns/drc-clinics/mont-sinai-02.jpg',
        'assets/campaigns/drc-clinics/mont-sinai-03.jpg',
      ],
      description:
        'The hospital has been visited and photographed. The team can now confirm the rooms and medical equipment to be powered, finalize the system size, and schedule installation.',
      descriptionFr:
        'L’hôpital a été visité et photographié. L’équipe peut maintenant confirmer les salles et les équipements médicaux à alimenter, finaliser la taille du système et programmer l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'tsasa-mbambi',
      index: '06',
      name: 'Centre de santé Tsasa Mbambi',
      nameFr: 'Centre de santé Tsasa Mbambi',
      location: 'Village de Kimbenza Khutu · Tsundi-Sud Sector · Lukula Territory',
      locationFr: 'Village de Kimbenza Khutu · Secteur de Tsundi-Sud · Territoire de Lukula',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/tsasa-mbambi-01.jpg',
        'assets/campaigns/drc-clinics/tsasa-mbambi-02.jpg',
      ],
      description:
        'The visit documented the Tsasa Mbambi clinic and its maternity building in Kimbenza Khutu. The clinic is ready for final solar system sizing and installation scheduling.',
      descriptionFr:
        'La visite a documenté le centre Tsasa Mbambi et son bâtiment de maternité à Kimbenza Khutu. Le centre est prêt pour le dimensionnement final du système solaire et la programmation de l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'mami',
      index: '07',
      name: 'Centre de Santé Communautaire Mami',
      nameFr: 'Centre de Santé Communautaire Mami',
      location: 'Village de Mao · Boma Bungu Sector · Moanda Territory',
      locationFr: 'Village de Mao · Secteur de Boma Bungu · Territoire de Moanda',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/mami-01.jpg',
        'assets/campaigns/drc-clinics/mami-02.jpg',
        'assets/campaigns/drc-clinics/mami-03.jpg',
        'assets/campaigns/drc-clinics/mami-04.jpg',
        'assets/campaigns/drc-clinics/mami-05.jpg',
        'assets/campaigns/drc-clinics/mami-06.jpg',
      ],
      description:
        'The visit documented the community clinic, its buildings, and the surrounding community in the village of Mao. It is ready for final solar system sizing and installation scheduling.',
      descriptionFr:
        'La visite a documenté le centre communautaire, ses bâtiments et la communauté environnante dans le village de Mao. Il est prêt pour le dimensionnement final du système solaire et la programmation de l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'kungu-mbambi',
      index: '08',
      name: 'Centre de santé Kungu Mbambi',
      nameFr: 'Centre de santé Kungu Mbambi',
      location: 'Democratic Republic of the Congo · Exact location to be confirmed',
      locationFr: 'République démocratique du Congo · Lieu exact à confirmer',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/kungu-mbambi-01.jpg',
        'assets/campaigns/drc-clinics/kungu-mbambi-02.jpg',
        'assets/campaigns/drc-clinics/kungu-mbambi-03.jpg',
      ],
      description:
        'The visit documented the Kungu Mbambi clinic across three buildings. The clinic is ready for final solar system sizing and installation scheduling.',
      descriptionFr:
        'La visite a documenté le centre Kungu Mbambi dans trois bâtiments. Le centre est prêt pour le dimensionnement final du système solaire et la programmation de l’installation.',
      nextMilestone: 'Confirm the location, solar system size, and installation schedule',
      nextMilestoneFr: 'Confirmer le lieu, la taille du système solaire et le calendrier d’installation',
    },
    {
      id: 'kanzi',
      index: '09',
      name: 'Centre de Santé de Référence de Kanzi',
      nameFr: 'Centre de Santé de Référence de Kanzi',
      location: 'Moanda Territory · Democratic Republic of the Congo',
      locationFr: 'Territoire de Moanda · République démocratique du Congo',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/kanzi-01.jpg',
        'assets/campaigns/drc-clinics/kanzi-02.jpg',
        'assets/campaigns/drc-clinics/kanzi-03.jpg',
        'assets/campaigns/drc-clinics/kanzi-04.jpg',
        'assets/campaigns/drc-clinics/kanzi-05.jpg',
        'assets/campaigns/drc-clinics/kanzi-06.jpg',
        'assets/campaigns/drc-clinics/kanzi-07.jpg',
        'assets/campaigns/drc-clinics/kanzi-08.jpg',
        'assets/campaigns/drc-clinics/kanzi-09.jpg',
      ],
      description:
        'The visit documented the Kanzi referral clinic and its wider health campus in Moanda Territory. It is ready for final solar system sizing and installation scheduling.',
      descriptionFr:
        'La visite a documenté le centre de référence de Kanzi et l’ensemble de son site de santé dans le territoire de Moanda. Il est prêt pour le dimensionnement final du système solaire et la programmation de l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'tabernacle',
      index: '10',
      name: 'Centre de Santé Communautaire Tabernacle',
      nameFr: 'Centre de Santé Communautaire Tabernacle',
      location: 'Mbangu Quarter · Boma · Kongo Central',
      locationFr: 'Quartier Mbangu · Boma · Kongo Central',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/tabernacle-01.jpg',
        'assets/campaigns/drc-clinics/tabernacle-02.jpg',
        'assets/campaigns/drc-clinics/tabernacle-03.jpg',
      ],
      description:
        'The visit documented the Tabernacle community clinic in Boma, including the exterior and patient entrance. It is ready for final solar system sizing and installation scheduling.',
      descriptionFr:
        'La visite a documenté le centre communautaire Tabernacle à Boma, notamment l’extérieur et l’entrée des patients. Il est prêt pour le dimensionnement final du système solaire et la programmation de l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
    {
      id: 'mao',
      index: '11',
      name: 'Centre de Santé de Mao',
      nameFr: 'Centre de Santé de Mao',
      location: 'Village de Mao · Democratic Republic of the Congo',
      locationFr: 'Village de Mao · République démocratique du Congo',
      stage: 'ready',
      stageLabel: 'Visited — ready for electrification',
      stageLabelFr: 'Visité — prêt pour l’électrification',
      images: [
        'assets/campaigns/drc-clinics/mao-01.jpg',
        'assets/campaigns/drc-clinics/mao-02.jpg',
        'assets/campaigns/drc-clinics/mao-03.jpg',
        'assets/campaigns/drc-clinics/mao-04.jpg',
        'assets/campaigns/drc-clinics/mao-05.jpg',
      ],
      description:
        'The visit documented the Mao clinic and its place within the village. The clinic is ready for final solar system sizing and installation scheduling.',
      descriptionFr:
        'La visite a documenté le centre de Mao et sa place dans le village. Le centre est prêt pour le dimensionnement final du système solaire et la programmation de l’installation.',
      nextMilestone: 'Confirm the solar system size and schedule installation',
      nextMilestoneFr: 'Confirmer la taille du système solaire et programmer l’installation',
    },
  ];

  selectedClinic = this.clinics[0];
  selectedPhotoIndex = 0;
  showAllClinics = false;
  currentLanguage: Language = 'en';
  filmOpen = false;
  isClinicPowerOn = true;
  powerOffImageLoaded = false;
  powerOnImageLoaded = false;
  powerImageError = false;
  fromLastLight = false;
  donationPresets = [50, 100, 250, 500];
  donationMinimum = 50;
  readonly donationSliderMaximum = 5000;
  readonly donationInputMaximum = 10000;
  donationStep = 50;
  donationAmount = 250;
  donationAmountInput = '250';

  readonly proofImages = {
    before: {
      src: 'assets/campaigns/drc-clinics/ndingi-before.jpg',
      label: 'Before solar power',
      labelFr: 'Avant l’électrification',
      note: 'Photo taken at the clinic',
      noteFr: 'Photo prise au centre',
    },
    after: {
      src: this.achievedMasterImage,
      label: 'Solar power installed',
      labelFr: 'Énergie solaire installée',
      note: 'Approved image of completed work',
      noteFr: 'Image approuvée des travaux réalisés',
    },
  };

  constructor(
    readonly themes: DataService,
    private readonly viewport: ViewportScroller,
    private readonly title: Title,
    private readonly meta: Meta,
    @Inject(PLATFORM_ID) private readonly platformId: object
  ) {}

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      const query = new URLSearchParams(location.search);
      this.fromLastLight = query.get('source') === 'last-light';
      if (this.fromLastLight) {
        this.donationPresets = [10, 25, 50, 100];
        this.donationMinimum = 10;
        this.donationStep = 1;
        this.selectDonationAmount(10);
        this.setLanguage(getLanguage());
      } else if (query.get('lang') === 'fr' || query.get('lang') === 'en') {
        this.setLanguage(query.get('lang') as Language);
      }
    }
    this.updateDocumentMetadata();
  }

  setLanguage(language: Language): void {
    if (this.currentLanguage === language) return;
    this.currentLanguage = language;
    if (this.fromLastLight) this.syncGameLanguage();
    this.filmOpen = false;
    this.updateDocumentMetadata();
    if (isPlatformBrowser(this.platformId)) {
      document.documentElement.lang = language;
      const label = this.drcMap?.nativeElement.querySelector('.drc-map__label');
      if (label) label.textContent = this.tr('DR Congo', 'RD Congo');
      setTimeout(() => this.campaignVideo?.nativeElement.load());
    }
  }

  syncGameLanguage(): void {
    // The game prioritizes its saved language over the URL hint.
    saveGameLanguage(this.currentLanguage);
  }

  playVideo(): void {
    const video = this.campaignVideo?.nativeElement;
    if (!video) return;
    this.filmOpen = true;
    // Keep the native controls available for manual playback if autoplay is blocked.
    void video.play().catch(() => video.focus());
  }

  markPowerImageLoaded(state: 'off' | 'on'): void {
    if (state === 'off') {
      this.powerOffImageLoaded = true;
    } else {
      this.powerOnImageLoaded = true;
    }
  }

  markPowerImageError(): void {
    this.powerImageError = true;
  }

  toggleClinicPower(): void {
    if (!this.isPowerSceneReady || this.powerImageError) return;
    this.isClinicPowerOn = !this.isClinicPowerOn;
  }

  selectDonationAmount(amount: number): void {
    this.donationAmount = amount;
    this.donationAmountInput = String(amount);
  }

  updateDonationFromSlider(event: Event): void {
    const amount = Number((event.target as HTMLInputElement).value);
    this.selectDonationAmount(amount);
  }

  updateDonationFromInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.donationAmountInput = value;

    if (this.isDonationInputValid) {
      this.donationAmount = Number(value);
    }
  }

  guardDonationCheckout(event: Event): void {
    if (!this.isDonationInputValid) {
      event.preventDefault();
    }
  }

  tr(english: string, french: string): string {
    return this.currentLanguage === 'fr' ? french : english;
  }

  clinicName(clinic: ClinicProfile): string {
    return this.currentLanguage === 'fr' ? clinic.nameFr : clinic.name;
  }

  clinicLocation(clinic: ClinicProfile): string {
    return this.currentLanguage === 'fr' ? clinic.locationFr : clinic.location;
  }

  clinicStageLabel(clinic: ClinicProfile): string {
    return this.currentLanguage === 'fr' ? clinic.stageLabelFr : clinic.stageLabel;
  }

  clinicDescription(clinic: ClinicProfile): string {
    return this.currentLanguage === 'fr' ? clinic.descriptionFr : clinic.description;
  }

  clinicMilestone(clinic: ClinicProfile): string {
    return this.currentLanguage === 'fr' ? clinic.nextMilestoneFr : clinic.nextMilestone;
  }

  clinicCapacity(clinic: ClinicProfile): string {
    return this.currentLanguage === 'fr'
      ? clinic.capacityFr || 'Taille finale du système à confirmer'
      : clinic.capacity || 'Final system size to be confirmed';
  }

  get videoSource(): string {
    return this.videoSources[this.currentLanguage];
  }

  get isPowerSceneReady(): boolean {
    return this.powerOffImageLoaded && this.powerOnImageLoaded;
  }

  get isDonationInputValid(): boolean {
    const amount = Number(this.donationAmountInput);
    return (
      this.donationAmountInput.trim() !== '' &&
      Number.isInteger(amount) &&
      amount >= this.donationMinimum &&
      amount <= this.donationInputMaximum
    );
  }

  get formattedDonationAmount(): string {
    if (!this.isDonationInputValid) return '$—';
    return this.currentLanguage === 'fr' ? `${this.donationAmount.toLocaleString('fr-FR')} $ US` : `$${this.donationAmount.toLocaleString('en-US')}`;
  }

  get donationSliderValue(): number {
    return Math.min(
      Math.max(this.donationAmount, this.donationMinimum),
      this.donationSliderMaximum
    );
  }

  get donationSliderProgress(): string {
    const range = this.donationSliderMaximum - this.donationMinimum;
    return `${((this.donationSliderValue - this.donationMinimum) / range) * 100}%`;
  }

  sectionHref(section: string): string {
    const query = new URLSearchParams({ lang: this.currentLanguage });
    if (this.fromLastLight) { query.set('source', 'last-light'); query.set('amount', '10'); }
    return `/campaigns/power-drc-clinics?${query}#${section}`;
  }

  get donationCheckoutUrl(): string {
    const separator = this.donationUrl.includes('?') ? '&' : '?';
    const params = new URLSearchParams({
      locale: this.currentLanguage,
      prefilled_amount: String(this.donationAmount * 100),
      utm_source: 'newworld-game',
      utm_medium: this.fromLastLight ? 'last-light' : 'campaign-page',
      utm_campaign: 'drc-clinics',
      utm_content: `amount-${this.donationAmount}`,
    });
    return `${this.donationUrl}${separator}${params.toString()}`;
  }

  ngAfterViewInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      void this.renderDrcMap();
      // Angular's initial fragment navigation ignores the CSS scroll margin.
      this.viewport.setOffset(() => [0, this.header.nativeElement.offsetHeight]);
      const ids = [...this.sections.map(item => item.id), 'donate'];
      const sections = ids.map(id => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
      if ('IntersectionObserver' in window) {
        this.sectionObserver = new IntersectionObserver(() => {
          const current = sections.filter(el => el.getBoundingClientRect().top <= window.innerHeight * .32);
          this.activeSection = current[current.length - 1]?.id || 'video';
        }, { rootMargin: '0px 0px -70% 0px' });
        sections.forEach(el => this.sectionObserver!.observe(el));
      }
      const fragment = location.hash.slice(1);
      const target = sections.find(el => el.id === fragment);
      if (target) {
        // Correct small shifts from the display font without pulling a reader back after scrolling.
        void document.fonts.ready.then(() => {
          if (!target.isConnected || location.hash.slice(1) !== fragment) return;
          const shift = target.getBoundingClientRect().top - this.header.nativeElement.offsetHeight;
          if (Math.abs(shift) > 1 && Math.abs(shift) < 180) {
            target.scrollIntoView({ behavior: 'instant' });
          }
        });
      }
    }
  }

  ngOnDestroy(): void {
    this.sectionObserver?.disconnect();
    if (isPlatformBrowser(this.platformId)) this.viewport.setOffset([0, 0]);
  }

  selectClinic(clinic: ClinicProfile): void {
    this.selectedClinic = clinic;
    this.selectedPhotoIndex = 0;
    requestAnimationFrame(() => {
      const track = this.clinicTrack.nativeElement;
      const selected = track.querySelector<HTMLElement>('.selected');
      if (!selected || !track.isConnected) return;
      const offset = selected.getBoundingClientRect().left - track.getBoundingClientRect().left;
      if (offset < 0 || offset + selected.offsetWidth > track.clientWidth) {
        track.scrollBy({ left: offset + (selected.offsetWidth - track.clientWidth) / 2 });
      }
    });
  }

  showPreviousClinic(): void {
    const index = this.clinics.findIndex(
      (clinic) => clinic.id === this.selectedClinic.id
    );
    this.selectClinic(
      this.clinics[(index - 1 + this.clinics.length) % this.clinics.length]
    );
  }

  showNextClinic(): void {
    const index = this.clinics.findIndex(
      (clinic) => clinic.id === this.selectedClinic.id
    );
    this.selectClinic(this.clinics[(index + 1) % this.clinics.length]);
  }

  toggleClinicDirectory(): void {
    this.showAllClinics = !this.showAllClinics;
  }

  selectClinicPhoto(index: number): void {
    this.selectedPhotoIndex = index;
  }

  showPreviousClinicPhoto(): void {
    const count = this.selectedClinic.images.length;
    this.selectedPhotoIndex = (this.selectedPhotoIndex - 1 + count) % count;
  }

  showNextClinicPhoto(): void {
    const count = this.selectedClinic.images.length;
    this.selectedPhotoIndex = (this.selectedPhotoIndex + 1) % count;
  }

  scrollToSection(sectionId: string, event: Event): void {
    event.preventDefault();
    history.replaceState(history.state, '', this.sectionHref(sectionId));
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  }


  get selectedClinicPhoto(): string {
    return this.selectedClinic.images[this.selectedPhotoIndex];
  }

  get onlineClinicCount(): number {
    return this.clinics.filter((clinic) => clinic.stage === 'online').length;
  }

  get readyClinicCount(): number {
    return this.clinics.filter((clinic) => clinic.stage === 'ready').length;
  }

  get selectedClinicCareAreas(): string[] {
    return this.currentLanguage === 'fr'
      ? this.selectedClinic.careAreasFr || []
      : this.selectedClinic.careAreas || [];
  }

  get selectedClinicSupportingImages(): Array<{ src: string; index: number }> {
    return this.selectedClinic.images
      .map((src, index) => ({ src, index }))
      .filter((image) => image.index !== this.selectedPhotoIndex)
      .slice(0, 2);
  }

  clinicDirectoryStage(clinic: ClinicProfile): string {
    if (clinic.stage === 'online') return this.tr('Online', 'En ligne');
    if (clinic.stage === 'ready') return this.tr('Ready', 'Prêt');
    return this.clinicStageLabel(clinic);
  }

  clinicPeopleServed(): string {
    return this.tr('Verified count pending', 'Chiffre vérifié en attente');
  }

  clinicEssentialDescription(clinic: ClinicProfile): string {
    if (clinic.stage === 'online') {
      return this.tr(
        'Reliable solar power now supports five essential care areas.',
        'Une énergie solaire fiable soutient désormais cinq services de soins essentiels.'
      );
    }
    return this.tr(
      'Visited and documented. Ready for final solar system sizing and installation scheduling.',
      'Visité et documenté. Prêt pour le dimensionnement final du système solaire et la programmation de l’installation.'
    );
  }

  clinicCareAreaCount(): string {
    const count = this.selectedClinicCareAreas.length;
    return count ? String(count) : this.tr('Pending', 'En attente');
  }

  clinicMediaLabel(index: number): string {
    if (this.selectedClinic.id === 'ndingi' && index === 1) {
      return this.tr('Installation', 'Installation');
    }
    if (this.selectedClinic.id === 'ndingi' && index === 2) {
      return this.tr('Care after dark', 'Soins après la tombée de la nuit');
    }
    return `${this.tr('Field photo', 'Photo de terrain')} ${index + 1}`;
  }

  private async renderDrcMap(): Promise<void> {
    const svg = this.drcMap?.nativeElement;
    if (!svg) return;

    try {
      const response = await fetch('assets/files/countries.geo.json');
      const world = await response.json();
      const africaCountryNames = new Set([
        'Algeria', 'Angola', 'Benin', 'Botswana', 'Burkina Faso', 'Burundi',
        'Cameroon', 'Central African Rep.', 'Chad', 'Congo', 'Dem. Rep. Congo',
        "Côte d'Ivoire", 'Djibouti', 'Egypt', 'Eq. Guinea', 'Eritrea',
        'eSwatini', 'Ethiopia', 'Gabon', 'Gambia', 'Ghana', 'Guinea',
        'Guinea-Bissau', 'Kenya', 'Lesotho', 'Liberia', 'Libya', 'Madagascar',
        'Malawi', 'Mali', 'Mauritania', 'Morocco', 'Mozambique', 'Namibia',
        'Niger', 'Nigeria', 'Rwanda', 'S. Sudan', 'Senegal', 'Sierra Leone',
        'Somalia', 'Somaliland', 'South Africa', 'Sudan', 'Tanzania', 'Togo',
        'Tunisia', 'Uganda', 'W. Sahara', 'Zambia', 'Zimbabwe',
      ]);
      const africaFeatures = world.features.filter(
        (feature: { properties?: { name?: string } }) =>
          africaCountryNames.has(feature.properties?.name || '')
      );
      const drc = africaFeatures.find(
        (feature: { properties?: { name?: string } }) =>
          feature.properties?.name === 'Dem. Rep. Congo'
      );
      if (!drc) return;

      const africa = {
        type: 'FeatureCollection',
        features: africaFeatures,
      };

      const projection = geoMercator().fitExtent(
        [
          [42, 36],
          [598, 486],
        ],
        africa as never
      );
      const pathGenerator = geoPath(projection);
      const namespace = 'http://www.w3.org/2000/svg';

      africaFeatures.forEach(
        (feature: { properties?: { name?: string } }) => {
          const country = document.createElementNS(namespace, 'path');
          country.setAttribute('d', pathGenerator(feature as never) || '');
          country.setAttribute(
            'class',
            feature.properties?.name === 'Dem. Rep. Congo'
              ? 'africa-map__country africa-map__country--active'
              : 'africa-map__country'
          );
          svg.appendChild(country);
        }
      );

      const drcPosition = projection([23.65, -2.88]);
      if (drcPosition) {
        const [x, y] = drcPosition;
        const pulse = document.createElementNS(namespace, 'circle');
        pulse.setAttribute('cx', String(x));
        pulse.setAttribute('cy', String(y));
        pulse.setAttribute('r', '15');
        pulse.setAttribute('class', 'drc-map__pulse');
        svg.appendChild(pulse);

        const marker = document.createElementNS(namespace, 'circle');
        marker.setAttribute('cx', String(x));
        marker.setAttribute('cy', String(y));
        marker.setAttribute('r', '5');
        marker.setAttribute('class', 'drc-map__marker');
        svg.appendChild(marker);

        const label = document.createElementNS(namespace, 'text');
        label.setAttribute('x', String(x + 20));
        label.setAttribute('y', String(y + 4));
        label.setAttribute('class', 'drc-map__label');
        label.textContent = this.tr('DR Congo', 'RD Congo');
        svg.appendChild(label);
      }
    } catch {
      svg.setAttribute('data-map-status', 'unavailable');
    }
  }

  private updateDocumentMetadata(): void {
    this.title.setTitle(
      this.tr(
        'Power the Next 15 Clinics | Global Solutions Lab',
        'Électrifier les 15 prochains centres | Global Solutions Lab'
      )
    );
    this.meta.updateTag({
      name: 'description',
      content: this.tr(
        'A project to bring reliable solar power to 15 health clinics in the Democratic Republic of the Congo.',
        'Un projet visant à fournir une énergie solaire fiable à 15 centres de santé en République démocratique du Congo.'
      ),
    });
  }
}

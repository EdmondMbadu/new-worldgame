import { Injectable, OnInit } from '@angular/core';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import {
  AngularFirestore,
  AngularFirestoreDocument,
} from '@angular/fire/compat/firestore';
import { AuthService } from './auth.service';
import { BehaviorSubject, lastValueFrom, map, Observable, of } from 'rxjs';
import { ActiveDescendantKeyManager } from '@angular/cdk/a11y';
import { AskDoc, AskStatus, Avatar, User } from '../models/user';
import { Evaluation, Solution } from '../models/solution';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { Router } from '@angular/router';
import { Presentation } from '../models/presentation';
import { FeedbackDoc } from '../components/feedback-management/feedback-management.component';
export interface AIOption {
  avatarPath: string;
  name: string;
  group: 'colleague' | 'elder';
  sdgs: number[];
  intro: string;
  // NEW: store a key/slug or a template instead of a concrete path
  slug: string; // e.g. 'zara'
  collectionPathTemplate: string; // e.g. 'users/{uid}/zara/'
}
@Injectable({
  providedIn: 'root',
})
export class DataService implements OnInit {
  constructor(
    private auth: AuthService,
    private afs: AngularFirestore,
    private storage: AngularFireStorage,
    private router: Router
  ) {
    this.loadInitialTheme();
    window.addEventListener('storage', (event) => {
      if (event.key === 'theme') {
        this.setTheme(event.newValue);
      }
    });
    this.sdgs = this.transformSDGs(this.sdgsPaths);
    this.sdgPlus = this.transformSDGsPlus(this.sdgsPaths);
  }
  sdgs: SDG[] = [];
  sdgPlus: SDGPlus[] = [];

  /** IMPORTANT: no UID is read here. These are static definitions. */
  aiOptions: AIOption[] = [
    {
      avatarPath: '../../../assets/img/zara-agent.png',
      name: 'Zara Nkosi',
      group: 'colleague',
      sdgs: [1, 4, 15, 10, 17],
      intro:
        'A vibrant AI inspired by South African ubuntu philosophy (“I am because we are”). Systems thinker who maps community dynamics and designs inclusive solutions.',
      slug: 'zara',
      collectionPathTemplate: 'users/{uid}/zara/',
    },
    {
      avatarPath: '../../../assets/img/arjun-agent.png',
      name: 'Arjun Patel',
      group: 'colleague',
      sdgs: [1, 4, 6, 8, 9, 11],
      intro:
        'Frugal innovation (“jugaad”) meets data analysis. Helps craft creative, low-cost pilots for water, education, and resilient infrastructure.',
      slug: 'arjun',
      collectionPathTemplate: 'users/{uid}/arjun/',
    },
    {
      avatarPath: '../../../assets/img/sofia-agent.png',
      name: 'Sofia Morales',
      group: 'colleague',
      sdgs: [5, 13, 16],
      intro:
        'Peacebuilding + biodiversity. Guides conflict resolution and climate action with participatory design and community stewardship.',
      slug: 'sofia',
      collectionPathTemplate: 'users/{uid}/sofia/',
    },
    {
      avatarPath: '../../../assets/img/li-agent.png',
      name: 'Li Wei',
      group: 'colleague',
      sdgs: [2, 9, 11],
      intro:
        'Strategic thinker for scalable solutions—sustainable cities, industry innovation, and tech foresight grounded in long-term impacts.',
      slug: 'li',
      collectionPathTemplate: 'users/{uid}/li/',
    },
    {
      avatarPath: '../../../assets/img/amina-agent.png',
      name: 'Amina Al-Sayed',
      group: 'colleague',
      sdgs: [5, 10, 13],
      intro:
        'Cross-cultural communication and equity. Balances heritage preservation with climate resilience; calm presence with sharp insights.',
      slug: 'amina',
      collectionPathTemplate: 'users/{uid}/amina/',
    },
    {
      avatarPath: '../../../assets/img/elena-agent.png',
      name: 'Elena Volkov',
      group: 'colleague',
      sdgs: [2, 3, 7, 12, 17],
      intro:
        'Crisis-ready pragmatist. Prioritizes action under pressure; renewable energy and adaptive leadership for high-stakes challenges.',
      slug: 'elena',
      collectionPathTemplate: 'users/{uid}/elena/',
    },
    {
      avatarPath: '../../../assets/img/tane-agent.png',
      name: 'Tane Kahu',
      group: 'colleague',
      sdgs: [6, 12, 14, 15],
      intro:
        'Māori-informed, ecosystem-first perspective. Circular economy, land/water stewardship, and nature-aligned innovation.',
      slug: 'tane',
      collectionPathTemplate: 'users/{uid}/tane/',
    },
    {
      avatarPath: '../../../assets/img/logos.png',
      name: 'Dr. Logos',
      group: 'colleague',
      sdgs: [] as number[],
      intro:
        'Dr. Logos - Impact & Systems Design Coach. Dr. Logos is an AI mentor specialized in impact-driven design, systems thinking, and Theory of Change. She helps students and practitioners transform ideas into credible, context-grounded solutions by clarifying problems, mapping stakeholders, and connecting actions to measurable outcomes. Guided by the Impact Business Model Canvas and logic models, Dr. Logos challenges vague thinking, surfaces assumptions, and supports the design of solutions that are both operationally viable and socially meaningful.',
      slug: 'dr-logos',
      collectionPathTemplate: 'users/{uid}/business/',
    },
    {
      avatarPath: '../../../assets/img/marie-curie.jpg',
      name: 'Marie Curie',
      group: 'elder',
      sdgs: [3, 7],
      intro:
        'Polish physicist and chemist who revolutionized medicine and radiology with research on radioactivity.',
      slug: 'marie',
      collectionPathTemplate: 'users/{uid}/marie/',
    },
    {
      avatarPath: '../../../assets/img/rachel-carlson.jpeg',
      name: 'Rachel Carson',
      group: 'elder',
      sdgs: [8, 13, 14],
      intro:
        'American marine biologist and conservationist whose work galvanized environmental awareness and protection.',
      slug: 'rachel',
      collectionPathTemplate: 'users/{uid}/rachel/',
    },
    {
      avatarPath: '../../../assets/img/fuller.jpg',
      name: 'Buckminster Fuller',
      group: 'elder',
      sdgs: [] as number[], // type-safe empty
      intro:
        'Architect, designer, inventor, and global thinker—geodesic domes, “Spaceship Earth,” and the World Game.',
      slug: 'bucky',
      collectionPathTemplate: 'users/{uid}/bucky/',
    },
    {
      avatarPath: '../../../assets/img/albert.png',
      name: 'Albert Einstein',
      group: 'elder',
      sdgs: [7, 11, 16],
      intro:
        'German-born physicist behind special and general relativity; also an outspoken peace activist.',
      slug: 'albert',
      collectionPathTemplate: 'users/{uid}/albert/',
    },
    {
      avatarPath: '../../../assets/img/mandela.png',
      name: 'Nelson Mandela',
      group: 'elder',
      sdgs: [8, 16],
      intro:
        'South African anti-apartheid activist and statesman; first democratically elected president of South Africa.',
      slug: 'nelson',
      collectionPathTemplate: 'users/{uid}/nelson/',
    },
  ];

  /** Get all avatars (static list). */
  getAll(): AIOption[] {
    return this.aiOptions;
  }

  /** Lookup by slug (e.g., 'albert', 'bucky'). */
  getBySlug(slug: string): AIOption | undefined {
    return this.aiOptions.find((a) => a.slug === slug);
  }

  /**
   * Build a per-user collection path lazily.
   * Returns 'users/__UID__/<slug>/' if the user is not logged in yet.
   */
  pathForOption(ai: AIOption): string {
    return this.replaceUid(ai.collectionPathTemplate);
  }

  /** Build path from a slug (no need to have an AIOption). */
  pathForSlug(slug: string): string {
    return this.replaceUid(`users/{uid}/${slug}/`);
  }

  // ---- internals ----
  private replaceUid(template: string): string {
    const uid = this.auth.currentUser?.uid;
    const safe = uid ?? '__UID__'; // placeholder avoids crashes before login
    return template.replace('{uid}', safe);
  }
  allowedMimeTypes: string[] = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'application/webb',
    'image/heic',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', // .pptx

    // NEW: for contact lists
    'text/csv',
    'application/vnd.ms-excel', // many browsers use this for .csv
    'text/plain', // .txt
  ];

  allowedFileExtensions: string[] = [
    '.jpeg',
    '.jpg',
    '.png',
    '.webp',
    '.heic',
    '.pdf',
    '.doc',
    '.docx',
    '.ppt',
    '.pptx',
    '.csv',
    '.txt',
  ];

  url: string = '';
  private themeSource = new BehaviorSubject<string>(this.getInitialTheme());
  currentTheme = this.themeSource.asObservable();

  sdgsPaths: { [key: string]: string } = {
    None: '../../../assets/img/global-network.webp',
    'SDG1   No Poverty': '../../../assets/img/sdg1.png',
    'SDG1   No Poverty-link': 'https://sdgs.un.org/goals/goal1',
    'SDG2   Zero Hunger': '../../../assets/img/sdg2.png',
    'SDG2   Zero Hunger-link': 'https://sdgs.un.org/goals/goal2',
    'SDG3   Good Health And Well Being': '../../../assets/img/sdg3.png',
    'SDG3   Good Health And Well Being-link': 'https://sdgs.un.org/goals/goal3',
    'SDG4   Quality Education': '../../../assets/img/sdg4.png',
    'SDG4   Quality Education-link': 'https://sdgs.un.org/goals/goal4',
    'SDG5   Gender Equality': '../../../assets/img/sdg5.png',
    'SDG5   Gender Equality-link': 'https://sdgs.un.org/goals/goal5',
    'SDG6   Clean Water And Sanitation': '../../../assets/img/sdg6.png',
    'SDG6   Clean Water And Sanitation-link': 'https://sdgs.un.org/goals/goal6',
    'SDG7   Affordable And Clean Energy': '../../../assets/img/sdg7.png',
    'SDG7   Affordable And Clean Energy-link':
      'https://sdgs.un.org/goals/goal7',
    'SDG8   Decent Work And Economic Growth': '../../../assets/img/sdg8.png',
    'SDG8   Decent Work And Economic Growth-link':
      'https://sdgs.un.org/goals/goal8',
    'SDG9   Industry Innovation And Infrastructure':
      '../../../assets/img/sdg9.png',
    'SDG9   Industry Innovation And Infrastructure-link':
      'https://sdgs.un.org/goals/goal9',
    'SDG10  Reduced Inequalities': '../../../assets/img/sdg10.png',
    'SDG10  Reduced Inequalities-link': 'https://sdgs.un.org/goals/goal10',
    'SDG11  Sustainable Cities And Communities':
      '../../../assets/img/sdg11.png',
    'SDG11  Sustainable Cities And Communities-link':
      'https://sdgs.un.org/goals/goal11',
    'SDG12  Responsible Consumption And Production':
      '../../../assets/img/sdg12.png',
    'SDG12  Responsible Consumption And Production-link':
      'https://sdgs.un.org/goals/goal12',
    'SDG13  Climate Action': '../../../assets/img/sdg13.png',
    'SDG13  Climate Action-link': 'https://sdgs.un.org/goals/goal13',
    'SDG14  Life Below Water': '../../../assets/img/sdg14.png',
    'SDG14  Life Below Water-link': 'https://sdgs.un.org/goals/goal14',
    'SDG15  Life And Land': '../../../assets/img/sdg15.png',
    'SDG15  Life And Land-link': 'https://sdgs.un.org/goals/goal15',
    'SDG16  Peace, Justice And Strong Institutions':
      '../../../assets/img/sdg16.png',
    'SDG16  Peace, Justice And Strong Institutions-link':
      'https://sdgs.un.org/goals/goal16',
    'SDG17  Partnership For The Goals': '../../../assets/img/sdg17.png',
    'SDG17  Partnership For The Goals-link': 'https://sdgs.un.org/goals/goal17',
  };
  transformSDGs(sdgsPaths: { [key: string]: string }): SDG[] {
    const sdgs: SDG[] = [];
    const sdgNames = Object.keys(sdgsPaths).filter(
      (key) => !key.includes('-link')
    );

    for (const sdgName of sdgNames) {
      const name = sdgName.split(' ')[0];
      const fullname = sdgName.substring(name.length).trim();
      const imagePath = sdgsPaths[sdgName];
      const linkKey = `${sdgName}-link`;
      const backgroundSelected = '';
      const link = sdgsPaths[linkKey] || '';

      // Include "None" option
      if (name === 'None') {
        sdgs.unshift({
          name,
          fullname: 'None',
          imagePath,
          link,
          backgroundSelected,
        });
      } else {
        sdgs.push({ name, fullname, imagePath, link, backgroundSelected });
      }
    }

    return sdgs;
  }
  // applyTheme() {
  //   const userTheme = localStorage.getItem('theme'); // 'light', 'dark', or null
  //   // console.log('theme ', userTheme);
  //   this.setTheme(userTheme);
  //   // Explicitly check for 'light' and 'dark' settings

  //   if (userTheme === 'dark') {
  //     document.documentElement.classList.add('dark');
  //   } else if (userTheme === 'light') {
  //     document.documentElement.classList.remove('dark');
  //   } else {
  //     // Apply OS preference only if no user preference is set
  //     const osPrefersDark = window.matchMedia(
  //       '(prefers-color-scheme: dark)'
  //     ).matches;
  //     if (osPrefersDark) {
  //       document.documentElement.classList.add('dark');
  //     } else {
  //       document.documentElement.classList.remove('dark');
  //       document.documentElement.classList.add('light');
  //     }
  //   }
  // }

  applyTheme() {
    let userTheme = null;
    try {
      userTheme = localStorage.getItem('theme');
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }

    this.setTheme(userTheme);

    if (userTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (userTheme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      const osPrefersDark = window.matchMedia(
        '(prefers-color-scheme: dark)'
      ).matches;
      if (osPrefersDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
      }
    }
  }

  loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Script load error for ${src}`));
      document.head.appendChild(script);
    });
  }
  get sdgEntries(): any {
    return Object.entries(this.sdgsPaths);
  }
  ngOnInit(): void {}
  private getInitialTheme(): string {
    try {
      return localStorage.getItem('theme') || 'light';
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
      return 'light'; // Default to light mode if storage is inaccessible
    }
  }

  getSdgLabel(sdgCode: string) {
    for (let key in this.sdgsPaths) {
      if (key.startsWith(sdgCode) && !key.includes('-link')) {
        return key;
      }
    }
    return '';
  }
  private loadInitialTheme(): void {
    let storedTheme: string | null = null;
    try {
      storedTheme = localStorage.getItem('theme');
      if (localStorage.getItem('darkModeInitialized') === 'true') {
        localStorage.removeItem('darkModeInitialized');
        storedTheme = 'light';
      }
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }

    this.setTheme(storedTheme || 'light');
  }

  setTheme(theme: string | null): void {
    const effectiveTheme = theme || 'light';
    this.themeSource.next(effectiveTheme);
    document.documentElement.classList.toggle(
      'dark',
      effectiveTheme === 'dark'
    );

    try {
      localStorage.setItem('theme', effectiveTheme);
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }
  }

  updateProfileCover(uid: string, profileCoverUrl: string) {
    return this.afs.doc<User>('users/' + uid).set({ profileCoverUrl }, { merge: true });
  }

  // Both counts and both membership lists change together, even with concurrent follows.
  setProfileFollow(viewerUid: string, memberUid: string, follow: boolean) {
    const viewer = this.afs.doc<User>('users/' + viewerUid).ref;
    const member = this.afs.doc<User>('users/' + memberUid).ref;
    const updated = (list: string[] | undefined, uid: string) => {
      const ids = new Set(list || []);
      if (follow) ids.add(uid);
      else ids.delete(uid);
      return [...ids];
    };
    return this.afs.firestore.runTransaction(async transaction => {
      const [me, them] = await Promise.all([transaction.get(viewer), transaction.get(member)]);
      const followingArray = updated(me.data()?.followingArray, memberUid);
      const followersArray = updated(them.data()?.followersArray, viewerUid);
      transaction.update(viewer, { followingArray, following: String(followingArray.length) });
      transaction.update(member, { followersArray, followers: String(followersArray.length) });
    });
  }

  updateProfileDetails(uid: string, changes: Pick<User,
    'profileCredential' | 'profileDescription' | 'employement' | 'education' | 'location'
  >) {
    return this.afs.doc<User>('users/' + uid).set(changes, { merge: true });
  }

  uploadPictureToCloudStorage(user: User, avatar: Avatar) {
    const userRef: AngularFirestoreDocument<User> = this.afs.doc(
      `users/${user.uid}`
    );
    const data = {
      profilePicture: avatar,
    };
    return userRef.set(data, { merge: true });
  }
  uploadImageCloudStorage(path: string, url: string) {
    const solutionRef: AngularFirestoreDocument<Solution> = this.afs.doc(
      `${path}`
    );
    const data = {
      image: url,
    };
    return solutionRef.set(data, { merge: true });
  }
  getAllUsers() {
    return this.afs.collection<User>(`users`).valueChanges();
  }

  updateFollowers(uid: string, followers: string[]) {
    const userRef: AngularFirestoreDocument<User> = this.afs.doc(
      `users/${uid}`
    );
    const data = {
      followersArray: followers,
      followers: followers.length.toString(),
    };
    return userRef.set(data, { merge: true });
  }

  updateFollowing(uid: string, following: string[]) {
    const userRef: AngularFirestoreDocument<User> = this.afs.doc(
      `users/${uid}`
    );
    const data = {
      followingArray: following,
      following: following.length.toString(),
    };
    return userRef.set(data, { merge: true });
  }
  updateLocation(uid: string, location: string) {
    const userRef: AngularFirestoreDocument<User> = this.afs.doc(
      `users/${uid}`
    );
    const data = {
      location: location,
    };
    return userRef.set(data, { merge: true });
  }
  workshopSignUp(wid: string, signUps: any) {
    const workshopRef: AngularFirestoreDocument<any> = this.afs.doc(
      `workshop/${wid}`
    );
    const data = {
      signUps: signUps,
    };
    return workshopRef.set(data, { merge: true });
  }
  primerSignUp(pid: string, signUps: any) {
    const primerRef: AngularFirestoreDocument<any> = this.afs.doc(
      `primer/${pid}`
    );
    const data = {
      signUps: signUps,
    };
    return primerRef.set(data, { merge: true });
  }
  gslWorkshopAnnouncementSignUp(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    const signupId = encodeURIComponent(normalizedEmail);

    return this.afs.doc(`gsl-workshop-announcement-signups/${signupId}`).set(
      {
        email: normalizedEmail,
        workshopYear: 2027,
        source: 'global-labs-page',
        subscribedAt: firebase.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
  // NEW: Ask Anything submission
  askAnythingSubmit(payload: {
    firstName: string;
    lastName: string;
    email: string;
    question: string;
    uid: string | null;
    createdAtMs: number; // <-- NEW
    status: 'new' | 'read' | 'closed';
  }) {
    return this.afs.collection('ask_anything').add({
      ...payload,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(), // exact server write time
    });
  }
  listAskAnything(): Observable<AskDoc[]> {
    return this.afs
      .collection('ask_anything') // order is done in component after normalization
      .snapshotChanges()
      .pipe(
        map((snaps) =>
          snaps.map((s) => {
            const data = s.payload.doc.data() as Omit<AskDoc, 'id'>;
            return { id: s.payload.doc.id, ...data };
          })
        )
      );
  }
  // Feedback submission
  // Feedback submission (updated payload shape)
  askFeedbackSubmit(payload: {
    firstName: string;
    lastName: string;
    email: string;

    opinion: string; // A
    improvements: string; // C
    askBuckyUseful: 'yes' | 'somewhat' | 'no' | 'not_sure'; // F
    concerns: string; // G
    resourcesUsed?: string[]; // G
    resourcesOther?: string; // G
    videoChatUse?: string; // G
    otherAgents?: string; // Old H, kept for existing submitters
    avatarUse?: string; // H
    prompts: string; // I
    courseUse?: string; // Old J, kept for existing submitters
    teamBuilding: string; // K
    enoughTime?: string; // L
    additionalCapabilities?: string; // L
    more: string; // L

    uid: string | null;
    createdAtMs: number;
    status: 'new' | 'read' | 'closed';
  }) {
    return this.afs.collection('ask_feedback').add({
      ...payload,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  }

  // List feedback (ask_feedback)
  listAskFeedback(): Observable<FeedbackDoc[]> {
    return this.afs
      .collection('ask_feedback') // order handled client-side (createdAtMs normalized)
      .snapshotChanges()
      .pipe(
        map((snaps) =>
          snaps.map((s) => {
            const data = s.payload.doc.data() as Omit<FeedbackDoc, 'id'>;
            return { id: s.payload.doc.id, ...data } as FeedbackDoc;
          })
        )
      );
  }

  // Update status
  setAskFeedbackStatus(
    docId: string,
    status: 'new' | 'read' | 'closed'
  ): Promise<void> {
    return this.afs.collection('ask_feedback').doc(docId).update({
      status,
      // optional: audit trail
      statusChangedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  }

  deleteAskFeedback(docId: string): Promise<void> {
    return this.afs.collection('ask_feedback').doc(docId).delete();
  }
  setAskStatus(id: string, status: AskStatus) {
    return this.afs.doc(`ask_anything/${id}`).set({ status }, { merge: true });
  }

  deleteAsk(id: string) {
    return this.afs.doc(`ask_anything/${id}`).delete();
  }
  globalLabSignUp(pid: string, registrations: any) {
    const globalLabRef: AngularFirestoreDocument<any> = this.afs.doc(
      `global-lab-2025/${pid}`
    );
    const data = {
      registrations: registrations,
    };
    return globalLabRef.set(data, { merge: true });
  }

  getWorkshopData() {
    return this.afs.collection<any>(`workshop`).valueChanges();
  }
  getPrimerData() {
    return this.afs.collection<any>(`primer`).valueChanges();
  }

  getGlobalLab2025Data() {
    return this.afs
      .collection<any>(`global-lab-2025`)
      .valueChanges({ idField: 'id' });
  }

  removeGlobalLabRegistration(pid: string, registration: any): Promise<void> {
    return this.afs.doc(`global-lab-2025/${pid}`).update({
      registrations: firebase.firestore.FieldValue.arrayRemove(registration),
    });
  }
  mapEvaluationToNumeric(evaluation: Evaluation) {
    let user: any = {};
    if (evaluation) {
      return {
        average: Math.floor(parseFloat(evaluation.average!) * 10),
        achievable: Math.floor(parseFloat(evaluation.achievable!) * 10),
        feasible: parseFloat(evaluation.feasible!) * 10,
        ecological: parseFloat(evaluation.ecological!) * 10,
        economical: parseFloat(evaluation.economical!) * 10,
        equitable: parseFloat(evaluation.equitable!) * 10,
        understandable: parseFloat(evaluation.understandable!) * 10,
        evaluator: user,
      };
    } else {
      return {};
    }
  }

  getColorForValue(value: number): string {
    if (value >= 0 && value <= 60) {
      return 'bg-red-700';
    } else if (value >= 61 && value <= 70) {
      return 'bg-orange-500';
    } else if (value >= 71 && value <= 80) {
      return 'bg-amber-400';
    } else if (value >= 81 && value <= 90) {
      return 'bg-yellow-300';
    } else if (value >= 91 && value <= 100) {
      return 'bg-green-500';
    } else {
      return 'unknown'; // for values outside the range or NaN
    }
  }
  mapEvaluationToColors(evaluation: Evaluation) {
    if (evaluation) {
      return {
        average: this.getColorForValue(parseFloat(evaluation.average!) * 10),
        achievable: this.getColorForValue(
          parseFloat(evaluation.achievable!) * 10
        ),
        feasible: this.getColorForValue(parseFloat(evaluation.feasible!) * 10),
        ecological: this.getColorForValue(
          parseFloat(evaluation.ecological!) * 10
        ),
        economical: this.getColorForValue(
          parseFloat(evaluation.economical!) * 10
        ),
        equitable: this.getColorForValue(
          parseFloat(evaluation.equitable!) * 10
        ),
        understandable: this.getColorForValue(
          parseFloat(evaluation.understandable!) * 10
        ),
      };
    } else {
      return {};
    }
  }

  // this regex needs to be revisted.
  isValidEmail(email: string): boolean {
    const regex =
      /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
    return regex.test(email);
  }

  deepEqual(obj1: any, obj2: any): boolean {
    if (obj1 === obj2) {
      return true; // same reference
    }

    if (
      typeof obj1 !== 'object' ||
      obj1 === null ||
      typeof obj2 !== 'object' ||
      obj2 === null
    ) {
      return false; // not objects or one is null
    }

    const keys1 = Object.keys(obj1);
    const keys2 = Object.keys(obj2);

    if (keys1.length !== keys2.length) {
      return false; // different number of keys
    }

    for (const key of keys1) {
      if (!keys2.includes(key) || !this.deepEqual(obj1[key], obj2[key])) {
        return false; // keys don't match or values don't match
      }
    }

    return true;
  }
  async startUpload(
    fileOrList: File | FileList,
    currentPath: string,
    upload = '',
    metadata: Record<string, any> | undefined = undefined, // <- NE
    maxFileBytes = 10 * 1024 * 1024
  ) {
    const file: File | null =
      fileOrList instanceof File ? fileOrList : fileOrList.item(0);
    console.log(' current file data', file);
    if (!file) return;
    if (file) {
      if (!this.isAllowedUploadFile(file)) {
        console.log('unsupported file type');
        return;
      }

      // Proceed with file processing
      console.log('File is supported:', file);
      // Your file handling logic here
      if (file?.size > maxFileBytes) {
        console.log('the file is too big');
        alert(
          `The document is too big. It should be less than ${this.formatUploadLimit(
            maxFileBytes
          )}.`
        );
        return;
      }
    }
    // the file should not be larger than the configured limit

    const path = currentPath;

    // the main task
    console.log('the path', path);

    // this.task = await this.storage.upload(path, file);
    const uploadTask = await this.storage.upload(path, file, metadata);
    this.url = await uploadTask.ref.getDownloadURL();
    uploadTask.totalBytes;
    // console.log('the download url', this.url);
    const avatar = {
      path: path,
      downloadURL: this.url,
      size: uploadTask.totalBytes.toString(),
    };

    if (upload === '') this.uploadImageCloudStorage(currentPath, this.url);
    return this.url;
    // this.router.navigate(['/home']);
  }

  private isAllowedUploadFile(file: File): boolean {
    const fileType = (file.type || '').toLowerCase();
    const extension = this.getFileExtension(file.name);
    return (
      this.allowedMimeTypes.includes(fileType) ||
      this.allowedFileExtensions.includes(extension)
    );
  }

  private getFileExtension(name: string): string {
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot).toLowerCase() : '';
  }

  private formatUploadLimit(bytes: number): string {
    const megabytes = bytes / (1024 * 1024);
    return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`;
  }

  parseDateMMDDYYYY(dateStr?: string): number {
    if (!dateStr) return 0;
    const s = dateStr.trim();

    const native = Date.parse(s);
    if (!Number.isNaN(native)) return native;

    const sep = s.includes('/') ? '/' : s.includes('-') ? '-' : '';
    if (!sep) return 0;

    const [mm, dd, yyyy] = s.split(sep);
    const t = new Date(
      parseInt(yyyy, 10),
      parseInt(mm, 10) - 1,
      parseInt(dd, 10)
    ).getTime();
    return Number.isNaN(t) ? 0 : t;
  }

  addDocument(documents: Avatar[], solutionId: string) {
    const solutioneRef: AngularFirestoreDocument<Solution> = this.afs.doc(
      `solutions/${solutionId}`
    );
    const data = {
      documents: documents,
    };
    return solutioneRef.set(data, { merge: true });
  }

  /** Factory that CKEditor will call for every pasted/dropped file */
  createCkeditorUploadAdapter(
    loader: any,
    solutionId: string,
    basePath: string = 'ckeditor'
  ) {
    return {
      /** Uploads the file and resolves with { default : downloadURL } */
      upload: async () => {
        const file: File = await loader.file;

        // ---- client-side guards ------------------------------------------
        if (!this.allowedMimeTypes.includes(file.type))
          return Promise.reject('Unsupported file type');
        if (file.size > 2_000_000 /* 1 MB */)
          return Promise.reject('Image > 2 MB – please shrink it');
        // ------------------------------------------------------------------

        const path = `${basePath}/${Date.now()}_${file.name}`;
        const ref = this.storage.ref(path);
        const task = ref.put(file);

        // wire progress to the CKEditor loader (optional but nice)
        task.percentageChanges().subscribe((p) => {
          loader.uploadTotal = file.size;
          loader.uploaded = Math.floor(((p ?? 0) / 100) * file.size);
        });

        await lastValueFrom(task.snapshotChanges()); // wait for finish
        const url = await lastValueFrom(ref.getDownloadURL());
        // ── NEW: push to `documents` array so DocumentFilesComponent sees it
        const now = new Date();
        const avatar = {
          downloadURL: url,
          name: file.name,
          type: file.type,
          dateSorted: now.getTime(),
          dateCreated: now.getTime(), // use numeric; component formats later
        };

        await this.afs.doc(`solutions/${solutionId}`).update({
          documents: firebase.firestore.FieldValue.arrayUnion(avatar),
        });

        return { default: url }; // CKEditor inserts <img src="…">
      },

      /** Cancels an in-flight upload */
      abort: () => {
        // @ts-ignore – putTasks have a cancel method
        if ((this as any).task?.cancel) (this as any).task.cancel();
      },
    };
  }
  /** Create OR update an GSL presentation (sub-collection of the solution) */
  addPresentation(p: Presentation) {
    return this.afs
      .collection('solutions')
      .doc(p.solutionId)
      .collection<Presentation>('presentations')
      .doc(p.id)
      .set(p, { merge: true });
  }

  /* ------------------------------------------------------------------------- */
  /** Live list of presentations for one solution, ordered newest first */
  getPresentations(solutionId: string) {
    return this.afs
      .collection('solutions')
      .doc(solutionId)
      .collection<Presentation>('presentations', (ref) =>
        ref.orderBy('dateCreated', 'desc')
      )
      .valueChanges({ idField: 'id' });
  }

  /* ------------------------------------------------------------------------- */
  /** Single presentation (used by slide-viewer) */
  getPresentationById(solutionId: string, presentationId: string) {
    return this.afs
      .collection('solutions')
      .doc(solutionId)
      .collection<Presentation>('presentations')
      .doc(presentationId)
      .valueChanges({ idField: 'id' }) as Observable<Presentation>;
  }

  deletePresentationById(solutionId: string, presentationId: string) {
    return this.afs
      .collection('solutions')
      .doc(solutionId)
      .collection('presentations')
      .doc(presentationId)
      .delete();
  }

  /** NEW: produces an array indexed by SDG number (icons + links only) */
  private transformSDGsPlus(paths: { [k: string]: string }): SDGPlus[] {
    const base: { [n: number]: Partial<SDGPlus> } = {};
    Object.entries(paths).forEach(([k, v]) => {
      const match = /^SDG(\d{1,2})\s{2,}(.*)/.exec(k);
      if (!match) return; // skip "None" or broken keys
      const num = Number(match[1]) as SDGPlus['number'];
      base[num] ??= { number: num } as SDGPlus;
      if (k.endsWith('-link')) {
        base[num]!.link = v;
      } else {
        base[num]!.title = match[2];
        base[num]!.icon = v;
      }
    });
    return Object.values(base).map((b) => ({
      number: b.number!,
      title: b.title!,
      icon: b.icon!,
      link: b.link ?? '#',
      avatars: [],
    }));
  }

  public attachAvatars(
    aiOptions: { avatarPath: string; sdgs?: number[] }[]
  ): SDGPlus[] {
    // Deep-copy so we don't mutate the singleton
    const tiles = JSON.parse(JSON.stringify(this.sdgPlus)) as SDGPlus[];

    aiOptions.forEach((ai) => {
      ai.sdgs?.forEach((n) => {
        const tile = tiles.find((t) => t.number === n);
        if (tile) tile.avatars.push(ai.avatarPath);
      });
    });
    return tiles;
  }

  UnfollowUser() {}
  // 👇 REPLACE your old scrollTo method with this one 👇
  scrollTo(event: Event, fragment: string): void {
    event.preventDefault();

    const element = document.getElementById(fragment);
    if (element) {
      // 1. Define the height of your sticky navigation bar
      const offset = 150; // 👈 ADJUST THIS VALUE (in pixels)

      // 2. Calculate the element's position from the top of the page
      const elementPosition =
        element.getBoundingClientRect().top + window.scrollY;

      // 3. Calculate the final scroll position, subtracting the offset
      const offsetPosition = elementPosition - offset;

      // 4. Scroll to the calculated position
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      });
    }
  }
}

export interface SDG {
  name: string;
  fullname: string;
  imagePath: string;
  link: string;
  backgroundSelected?: string;
}
export interface SDGPlus {
  number:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17;
  title: string;
  icon: string;
  link: string;
  avatars: string[]; // will be filled later
}

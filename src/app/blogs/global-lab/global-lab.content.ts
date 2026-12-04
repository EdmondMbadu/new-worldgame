import { GSL_2027_DATES, GSL_2027_DATES_FR } from 'src/app/utils/gsl-workshop-dates';

// Copy for /global-lab, in English and French. Every fact here comes from the
// Lab's own materials; change dates in src/app/utils/gsl-workshop-dates.ts.

/**
 * The film at the top of the page. When the new video is ready, put its embed
 * address in `src` (YouTube, Vimeo or HeyGen embed URLs all work) and, if you
 * like, a still frame in `poster`.
 */
export const GSL_FILM = {
  src: 'https://app.heygen.com/embeds/968bdd6e41df46d2b759fef5caabe0d3',
  poster: 'assets/img/zara-agent.png',
};

export const GSL_PHOTOS = {
  un: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fglobal-lab-un.JPEG?alt=media&token=f9322408-b6ee-4b80-b83f-65a5aa3d092d',
  team: 'https://designsciencelab.com/wordpress/wp-content/uploads/2016/06/IMG_0431.jpg',
};

export const GSL_LINKS = {
  apply: '/global-register',
  winner: '/solutions/electrifying-health-clinics-in-drc/',
  winnerPlatform: 'https://new-worldgame.web.app/solution-view-external/o0eqjssL6yn1qZVqAY60',
  library: '/solutions/',
  ais: '/other-ais',
  sponsorship: '/gsl-sponsorship',
  donate: 'https://buy.stripe.com/8wM5lR1IK2og8r6000',
  contact: 'info@1earthgame.org',
};

export interface GslVideo {
  id: string;
  src: string;
  poster: string;
  title: string;
  label: string;
}

export interface GslStep {
  title: string;
  text: string;
}

export interface GslBenefit {
  icon: 'ai' | 'platform' | 'agent' | 'book' | 'mentor' | 'globe' | 'primer';
  title: string;
  text: string;
}

export interface GslColleague {
  photo: string;
  name: string;
  focus: string;
}

export interface GslFaq {
  q: string;
  a: string;
}

export interface GlobalLabContent {
  meta: { title: string; description: string };
  hero: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    lede: string;
    apply: string;
    watch: string;
    facts: { label: string; value: string }[];
    photoCaption: string;
    startsIn: (days: number) => string;
    underway: string;
  };
  film: {
    eyebrow: string;
    title: string;
    text: string;
    play: string;
    more: string;
    videos: GslVideo[];
  };
  how: {
    eyebrow: string;
    title: string;
    lede: string;
    steps: GslStep[];
    rhythm: string;
  };
  focus: {
    eyebrow: string;
    title: string;
    lede: string;
    areas: { title: string; text: string }[];
    ownTitle: string;
    ownText: string;
    alsoTitle: string;
    also: string[];
  };
  gets: {
    eyebrow: string;
    title: string;
    lede: string;
    items: GslBenefit[];
  };
  proof: {
    eyebrow: string;
    title: string;
    winnerLabel: string;
    winnerTitle: string;
    winnerText: string;
    winnerRead: string;
    winnerPlatform: string;
    stats: { value: string; label: string }[];
    libraryCta: string;
    countriesTitle: string;
    countries: string[];
    unTitle: string;
    un: string[];
    quote: string;
    quoteBy: string;
  };
  colleagues: {
    eyebrow: string;
    title: string;
    lede: string;
    cta: string;
    people: GslColleague[];
  };
  details: {
    eyebrow: string;
    title: string;
    lede: string;
    inPerson: string;
    online: string;
    where: string;
    whereText: string;
    onlineWhere: string;
    photoAlt: string;
    tuitionInPerson: { who: string; price: string }[];
    tuitionOnline: { who: string; price: string }[];
    scholarshipTitle: string;
    scholarship: string;
    faqTitle: string;
    faq: GslFaq[];
  };
  support: {
    eyebrow: string;
    title: string;
    text: string;
    sponsor: string;
    donate: string;
    earthgame: string;
  };
  final: {
    title: string;
    by: string;
    text: string;
    apply: string;
    question: string;
  };
}

const colleaguePhotos = {
  zara: 'assets/img/zara-agent.png',
  arjun: 'assets/img/arjun-agent.png',
  sofia: 'assets/img/sofia-agent.png',
  li: 'assets/img/li-agent.png',
  amina: 'assets/img/amina-agent.png',
  elena: 'assets/img/elena-agent.png',
  tane: 'assets/img/tane-agent.png',
};

const videos = {
  promo: { id: 'promo', src: 'https://app.heygen.com/embeds/625a1fb51b704c7796b455de9cdb2970', poster: 'assets/img/sofia-agent.png' },
  mission: { id: 'mission', src: 'https://app.heygen.com/embeds/f6e00c1aab4d4135bf51dfb9e4d314e0', poster: 'assets/img/li-agent.png' },
};

const COUNTRIES_EN = [
  'Spain', 'France', 'Germany', 'England', 'Ireland', 'Poland', 'Georgia', 'Lithuania', 'Ukraine', 'Tanzania', 'Nigeria', 'Ghana', 'Cameroon', 'Sudan',
  'South Sudan', 'Ivory Coast', 'Kenya', 'Uganda', 'Zimbabwe', 'DR Congo', 'Haiti', 'Canada', 'Mexico', 'Honduras', 'Venezuela', 'China', 'Hong Kong',
  'Vietnam', 'Singapore', 'Thailand', 'Japan', 'New Zealand', 'Australia', 'India', 'Pakistan', 'Bangladesh', 'Palestine', 'Saudi Arabia', 'Nepal',
  'Turkey', 'United States',
];
const COUNTRIES_FR = [
  'Espagne', 'France', 'Allemagne', 'Angleterre', 'Irlande', 'Pologne', 'Géorgie', 'Lituanie', 'Ukraine', 'Tanzanie', 'Nigeria', 'Ghana', 'Cameroun',
  'Soudan', 'Soudan du Sud', 'Côte d’Ivoire', 'Kenya', 'Ouganda', 'Zimbabwe', 'RD Congo', 'Haïti', 'Canada', 'Mexique', 'Honduras', 'Venezuela', 'Chine',
  'Hong Kong', 'Vietnam', 'Singapour', 'Thaïlande', 'Japon', 'Nouvelle-Zélande', 'Australie', 'Inde', 'Pakistan', 'Bangladesh', 'Palestine',
  'Arabie saoudite', 'Népal', 'Turquie', 'États-Unis',
];
const UN_EN = [
  'WHO', 'UNDP', 'UNEP', 'UNESCO', 'UNICEF', 'FAO', 'WFP', 'Sustainable Energy for All', 'UN SDSN', 'Office of the Secretary-General', 'UN DESA', 'UNFPA',
  'UN-Habitat', 'UN Academic Impact', 'OHCHR', 'UN SDG Action Campaign',
];
const UN_FR = [
  'OMS', 'PNUD', 'PNUE', 'UNESCO', 'UNICEF', 'FAO', 'PAM', 'Énergie durable pour tous', 'UN SDSN', 'Bureau du Secrétaire général', 'DAES', 'UNFPA',
  'ONU-Habitat', 'Impact universitaire', 'HCDH', 'Campagne d’action ODD',
];

export const GLOBAL_LAB_CONTENT: Record<'en' | 'fr', GlobalLabContent> = {
  en: {
    meta: {
      title: `Global Solutions Lab 2027 · ${GSL_2027_DATES} · Drexel University and online`,
      description:
        'Ten days to research a real problem with people from around the world and AI colleagues, and leave with a strategy ready to use. In person at Drexel University in Philadelphia, and online.',
    },
    hero: {
      eyebrow: 'Global Solutions Lab 2027',
      title: 'Ten days to design a solution',
      titleAccent: 'the world can use.',
      lede:
        'Join students and professionals from around the world, with AI colleagues at your side, to take on a real problem in your community or on the planet, and leave with a strategy that is affordable, regenerative and ready to put to work.',
      apply: 'Apply for 2027',
      watch: 'Watch the film',
      facts: [
        { label: 'When', value: GSL_2027_DATES },
        { label: 'Where', value: 'Drexel University, Philadelphia, and online' },
        { label: 'Who', value: 'Anyone 17 or older' },
        { label: 'Cost', value: 'From $0, with scholarships' },
      ],
      photoCaption: 'Global Solutions Lab participants at the United Nations in New York.',
      startsIn: (days) => (days === 1 ? 'Starts tomorrow' : `Starts in ${days} days`),
      underway: 'The 2027 Lab is underway',
    },
    film: {
      eyebrow: 'The film',
      title: 'See what the Lab is like.',
      text: 'Real problems, real solutions, real impact: what makes this Lab different, and what you will take away from it.',
      play: 'Play the film',
      more: 'More from the Lab',
      videos: [
        { ...videos.promo, title: 'An introduction to 2027', label: 'The Lab’s vision, community and what you take away' },
        { ...videos.mission, title: 'Choose your mission', label: 'The challenges on offer, and how to pick yours' },
      ],
    },
    how: {
      eyebrow: 'How it works',
      title: 'Not a lecture series. Not a simulation. A working design lab.',
      lede:
        'Over ten days you follow the design science method the Lab is built on, from the problem as it is today to a plan that gets to something better.',
      steps: [
        {
          title: 'Choose your problem',
          text: 'Pick one of the 2027 focus areas or bring a challenge from your own community, organization or startup. Work alone or in an international, cross-cultural, intergenerational design team.',
        },
        {
          title: 'Research it, with AI colleagues',
          text: 'The Global Solutions Lab platform puts custom-trained AIs, 100+ global statistical databases, 600+ state-of-the-world reports and a dozen solution libraries at your fingertips.',
        },
        {
          title: 'Design the strategy',
          text: 'Describe the preferred state, then the strategy, costs and steps to reach it: innovative, affordable, regenerative and immediately implementable. Mentors and experts review your ideas as you go.',
        },
        {
          title: 'Present it to leaders',
          text: 'The Lab ends with presentations to corporate, philanthropic, academic and NGO leaders. The best strategies compete in the Global Solutions Lab Tournament, and your work is published.',
        },
      ],
      rhythm: 'Plan on 4 to 6 hours a day, starting around 10:00 am US Eastern time.',
    },
    focus: {
      eyebrow: 'Focus areas for 2027',
      title: 'Work on what matters to you.',
      lede: 'Five focus areas lead the 2027 Lab, for your community or for the world.',
      areas: [
        { title: 'Climate resilience', text: 'For your community or the whole planet.' },
        { title: 'Clean energy and electrification', text: 'Meeting energy needs from clean, renewable sources.' },
        { title: 'Sustainable cities', text: 'Places where everyone can live well.' },
        { title: 'Democracy and civic engagement', text: 'Strengthening how people take part and decide.' },
        { title: 'Food systems', text: 'Feeding communities through regenerative local food systems.' },
      ],
      ownTitle: 'Or bring your own challenge',
      ownText: 'A problem you care about in your community, your organization or a business you want to start.',
      alsoTitle: 'You can also',
      also: [
        'Work with teams in the Democratic Republic of Congo on solutions to their challenges',
        'Develop a startup business that meets any of these needs',
        'Work with your community or organization’s members on their most critical problem',
      ],
    },
    gets: {
      eyebrow: 'What you leave with',
      title: 'More than ten days.',
      lede: 'The Lab is intense, and what you build there keeps working for you afterwards.',
      items: [
        { icon: 'ai', title: 'Real experience with AI', text: 'Learn to work with advanced AIs and AI colleagues to develop strategies that are sustainable, resilient, equitable and affordable. AI for good, for real.' },
        { icon: 'agent', title: 'Your own AI researcher', text: 'During and after the Lab, an AI agent searches full time for technologies, resources, partners and funding for your project, and sends your team weekly updates.' },
        { icon: 'book', title: 'Your work, published', text: 'Your strategy appears in a book shared with UN agencies, NGOs, universities and global networks. The platform can also shape it into an article, op-ed, research report or funding proposal.' },
        { icon: 'platform', title: 'The platform, free for life', text: 'Keep free access to the Global Solutions Lab platform and every feature added to it, long after the Lab ends.' },
        { icon: 'mentor', title: 'Mentors and expert feedback', text: 'Professionals, researchers and global experts guide and review your ideas.' },
        { icon: 'globe', title: 'A global network', text: 'Collaborate with participants from Africa, Asia, Europe and around the world.' },
        { icon: 'primer', title: 'The Design Science Primer', text: 'A digital copy of the new edition of Tools for Changing the World, with its addendum, Community and Vision: Designing for Solutions, Not Problems.' },
      ],
    },
    proof: {
      eyebrow: 'It works',
      title: 'Lab solutions don’t stay on paper.',
      winnerLabel: 'First Global Solutions Lab Tournament award',
      winnerTitle: 'Electrifying Health Clinics in the Democratic Republic of Congo',
      winnerText:
        'In the DR Congo, 60% of health clinics have no electricity. The winning team used its award to electrify a village health clinic, a proof of concept for its solution. Next comes scaling it to clinics across the country.',
      winnerRead: 'Read the solution',
      winnerPlatform: 'See it on the platform',
      stats: [
        { value: '83', label: 'Lab solutions you can read in the Solutions Library' },
        { value: '41', label: 'countries and territories participants have come from' },
        { value: '16+', label: 'UN agencies and offices that have presented at the Lab' },
      ],
      libraryCta: 'Browse the Solutions Library',
      countriesTitle: 'Where past participants come from',
      countries: COUNTRIES_EN,
      unTitle: 'UN presenters have included',
      un: UN_EN,
      quote: 'Make the world work for 100% of humanity in the shortest possible time through spontaneous cooperation without ecological offense or disadvantage of anyone.',
      quoteBy: 'Buckminster Fuller',
    },
    colleagues: {
      eyebrow: 'Your AI colleagues',
      title: 'A team that never sleeps.',
      lede: 'Each AI on the team brings a perspective from a different part of the world, and a specialty to match.',
      cta: 'Chat with the AIs',
      people: [
        { photo: colleaguePhotos.zara, name: 'Zara Nkosi', focus: 'Ubuntu, storytelling, poverty and inequality' },
        { photo: colleaguePhotos.arjun, name: 'Arjun Patel', focus: 'Frugal innovation, data, water and education' },
        { photo: colleaguePhotos.sofia, name: 'Sofia Morales', focus: 'Peacebuilding, biodiversity and stakeholder conflict' },
        { photo: colleaguePhotos.li, name: 'Li Wei', focus: 'Urban planning, technology and long-term thinking' },
        { photo: colleaguePhotos.amina, name: 'Amina Al-Sayed', focus: 'Inclusion, equity and gender equality' },
        { photo: colleaguePhotos.elena, name: 'Elena Volkov', focus: 'Crisis response and renewable energy' },
        { photo: colleaguePhotos.tane, name: 'Tane Kahu', focus: 'Māori knowledge and ecosystems on land and sea' },
      ],
    },
    details: {
      eyebrow: 'The details',
      title: 'Everything you need to know.',
      lede: 'The Lab runs in person and online at the same time. Places are limited, so the sooner we hear from you, the better.',
      inPerson: 'In person',
      online: 'Online',
      where: 'Where',
      whereText: 'Charles D. Close School of Entrepreneurship, Drexel University, Philadelphia, PA, USA',
      onlineWhere: 'Anywhere in the world',
      photoAlt: 'Global Solutions Lab participants.',
      tuitionInPerson: [
        { who: 'Professionals', price: '$800' },
        { who: 'Students', price: '$400' },
        { who: 'UN, community organizations and Drexel students', price: '$0' },
      ],
      tuitionOnline: [
        { who: 'Professionals', price: '$250' },
        { who: 'Students and seniors', price: '$200' },
        { who: 'Drexel students', price: '$0' },
      ],
      scholarshipTitle: 'No one should miss the Lab for financial reasons.',
      scholarship:
        'Tuition scholarships are available for a limited number of students, including international students. Scholarship funds vary with expenses and donations.',
      faqTitle: 'Questions',
      faq: [
        { q: 'Who can take part?', a: 'Anyone 17 or older; there is no upper age limit. Intergenerational, international, cross-cultural and multidisciplinary teams work exceptionally well.' },
        { q: 'Do I need a team?', a: 'No. You can take part as an individual or join an international, cross-cultural, multidisciplinary design team at the Lab.' },
        { q: 'How much time does it take?', a: 'It is an intense experience. Plan on 4 to 6 hours a day throughout the Lab, starting around 10:00 am US Eastern time.' },
        { q: 'What do I need to join online?', a: 'A reliable internet connection (as fast as possible), a computer or tablet with video and audio, and a relatively quiet space.' },
        { q: 'Who runs the Lab?', a: 'EarthGame, a non-profit research and education NGO officially associated with the United Nations Department of Global Communications. The 2027 Lab is hosted by the Charles D. Close School of Entrepreneurship at Drexel University.' },
      ],
    },
    support: {
      eyebrow: 'Support the Lab',
      title: 'Help someone else take part.',
      text: 'EarthGame is a non-profit, tax-exempt organization. Sponsorships and donations fund scholarships, the Tournament’s prizes and the platform itself.',
      sponsor: 'Sponsorship opportunities',
      donate: 'Donate to EarthGame',
      earthgame: 'The Global Solutions Lab was developed and is run by EarthGame, a non-profit research and education NGO officially associated with the United Nations Department of Global Communications.',
    },
    final: {
      title: 'We are called to be architects of the future, not its victims.',
      by: 'Buckminster Fuller',
      text: `${GSL_2027_DATES} · Drexel University, Philadelphia, and online. Places are limited.`,
      apply: 'Apply for 2027',
      question: 'Questions? Write to',
    },
  },
  fr: {
    meta: {
      title: `Global Solutions Lab 2027 · ${GSL_2027_DATES_FR} · Université Drexel et en ligne`,
      description:
        'Dix jours pour étudier un problème réel avec des participants du monde entier et des collègues IA, et repartir avec une stratégie prête à l’emploi. En présentiel à l’université Drexel, à Philadelphie, et en ligne.',
    },
    hero: {
      eyebrow: 'Global Solutions Lab 2027',
      title: 'Dix jours pour concevoir une solution',
      titleAccent: 'dont le monde a besoin.',
      lede:
        'Rejoignez des étudiants et des professionnels du monde entier, avec des collègues IA à vos côtés, pour vous attaquer à un vrai problème de votre communauté ou de la planète, et repartez avec une stratégie abordable, régénératrice et prête à être mise en œuvre.',
      apply: 'Postuler pour 2027',
      watch: 'Voir le film',
      facts: [
        { label: 'Quand', value: `Du ${GSL_2027_DATES_FR}` },
        { label: 'Où', value: 'Université Drexel, Philadelphie, et en ligne' },
        { label: 'Qui', value: 'Toute personne de 17 ans ou plus' },
        { label: 'Coût', value: 'À partir de 0 $, avec des bourses' },
      ],
      photoCaption: 'Des participants du Global Solutions Lab aux Nations unies, à New York.',
      startsIn: (days) => (days === 1 ? 'Commence demain' : `Commence dans ${days} jours`),
      underway: 'Le laboratoire 2027 est en cours',
    },
    film: {
      eyebrow: 'Le film',
      title: 'Découvrez le laboratoire.',
      text: 'De vrais problèmes, de vraies solutions, un vrai impact : ce qui rend ce laboratoire différent, et ce que vous en retirerez.',
      play: 'Lire le film',
      more: 'Autres vidéos du laboratoire',
      videos: [
        { ...videos.promo, title: 'Une introduction à 2027', label: 'La vision du laboratoire, sa communauté et ce que vous en retirez' },
        { ...videos.mission, title: 'Choisissez votre mission', label: 'Les défis proposés, et comment choisir le vôtre' },
      ],
    },
    how: {
      eyebrow: 'Comment ça marche',
      title: 'Ni une série de conférences, ni une simulation : un vrai laboratoire de conception.',
      lede:
        'Pendant dix jours, vous suivez la méthode de la science de la conception sur laquelle repose le laboratoire : du problème tel qu’il est aujourd’hui à un plan pour atteindre mieux.',
      steps: [
        {
          title: 'Choisissez votre problème',
          text: 'Choisissez l’un des axes 2027 ou apportez un défi de votre communauté, de votre organisation ou de votre start-up. Travaillez seul ou au sein d’une équipe internationale, interculturelle et intergénérationnelle.',
        },
        {
          title: 'Étudiez-le avec des collègues IA',
          text: 'La plateforme Global Solutions Lab met à votre disposition des IA entraînées sur mesure, plus de 100 bases de données statistiques mondiales, plus de 600 rapports sur l’état du monde et une douzaine de bibliothèques de solutions.',
        },
        {
          title: 'Concevez la stratégie',
          text: 'Décrivez l’état souhaité, puis la stratégie, les coûts et les étapes pour y parvenir : une solution innovante, abordable, régénératrice et immédiatement applicable. Des mentors et des experts examinent vos idées au fil du travail.',
        },
        {
          title: 'Présentez-la à des décideurs',
          text: 'Le laboratoire se termine par des présentations devant des responsables d’entreprises, de fondations, d’universités et d’ONG. Les meilleures stratégies concourent au tournoi Global Solutions Lab, et votre travail est publié.',
        },
      ],
      rhythm: 'Prévoyez 4 à 6 heures par jour, à partir d’environ 10 h, heure de la côte Est des États-Unis.',
    },
    focus: {
      eyebrow: 'Axes 2027',
      title: 'Travaillez sur ce qui compte pour vous.',
      lede: 'Cinq axes guident le laboratoire 2027, pour votre communauté ou pour le monde.',
      areas: [
        { title: 'Résilience climatique', text: 'Pour votre communauté ou pour toute la planète.' },
        { title: 'Énergie propre et électrification', text: 'Répondre aux besoins énergétiques grâce à des sources propres et renouvelables.' },
        { title: 'Villes durables', text: 'Des lieux où chacun peut bien vivre.' },
        { title: 'Démocratie et engagement civique', text: 'Renforcer la façon dont chacun participe et décide.' },
        { title: 'Systèmes alimentaires', text: 'Nourrir les communautés grâce à des systèmes alimentaires locaux régénératifs.' },
      ],
      ownTitle: 'Ou apportez votre propre défi',
      ownText: 'Un problème qui vous tient à cœur dans votre communauté, votre organisation ou l’entreprise que vous voulez créer.',
      alsoTitle: 'Vous pouvez aussi',
      also: [
        'Travailler avec des équipes en République démocratique du Congo sur des solutions à leurs défis',
        'Créer une start-up qui répond à l’un de ces besoins',
        'Travailler avec les membres de votre communauté ou de votre organisation sur leur problème le plus critique',
      ],
    },
    gets: {
      eyebrow: 'Ce que vous emportez',
      title: 'Bien plus que dix jours.',
      lede: 'Le laboratoire est intense, et ce que vous y construisez continue de travailler pour vous ensuite.',
      items: [
        { icon: 'ai', title: 'Une vraie expérience de l’IA', text: 'Apprenez à travailler avec des IA avancées et des collègues IA pour élaborer des stratégies durables, résilientes, équitables et abordables. L’IA au service du bien commun, pour de vrai.' },
        { icon: 'agent', title: 'Votre propre chercheur IA', text: 'Pendant et après le laboratoire, un agent IA recherche à plein temps des technologies, des ressources, des partenaires et des financements pour votre projet, et envoie chaque semaine des nouvelles à votre équipe.' },
        { icon: 'book', title: 'Votre travail publié', text: 'Votre stratégie paraît dans un ouvrage diffusé auprès des agences de l’ONU, d’ONG, d’universités et de réseaux mondiaux. La plateforme peut aussi l’adapter en article, tribune, rapport de recherche ou demande de financement.' },
        { icon: 'platform', title: 'La plateforme, gratuite à vie', text: 'Gardez un accès gratuit à la plateforme Global Solutions Lab et à toutes ses nouvelles fonctionnalités, bien après la fin du laboratoire.' },
        { icon: 'mentor', title: 'Mentors et retours d’experts', text: 'Des professionnels, des chercheurs et des experts internationaux guident et examinent vos idées.' },
        { icon: 'globe', title: 'Un réseau mondial', text: 'Collaborez avec des participants d’Afrique, d’Asie, d’Europe et du monde entier.' },
        { icon: 'primer', title: 'Le manuel de science de la conception', text: 'Une copie numérique de la nouvelle édition de Tools for Changing the World, avec son addendum, Community and Vision: Designing for Solutions, Not Problems.' },
      ],
    },
    proof: {
      eyebrow: 'Ça marche',
      title: 'Les solutions du laboratoire ne restent pas sur le papier.',
      winnerLabel: 'Premier prix du tournoi Global Solutions Lab',
      winnerTitle: 'Électrifier les centres de santé en République démocratique du Congo',
      winnerText:
        'En RD Congo, 60 % des centres de santé n’ont pas d’électricité. L’équipe lauréate a utilisé son prix pour électrifier un centre de santé de village, preuve de concept de sa solution. Prochaine étape : l’étendre aux centres de santé de tout le pays.',
      winnerRead: 'Lire la solution',
      winnerPlatform: 'La voir sur la plateforme',
      stats: [
        { value: '83', label: 'solutions du laboratoire à lire dans la bibliothèque de solutions' },
        { value: '41', label: 'pays et territoires d’où viennent les participants' },
        { value: '16+', label: 'agences et bureaux de l’ONU intervenus au laboratoire' },
      ],
      libraryCta: 'Parcourir la bibliothèque de solutions',
      countriesTitle: 'D’où viennent les participants',
      countries: COUNTRIES_FR,
      unTitle: 'Parmi les intervenants de l’ONU',
      un: UN_FR,
      quote: 'Faire fonctionner le monde pour 100 % de l’humanité dans le délai le plus court possible grâce à une coopération spontanée, sans atteinte écologique ni désavantage pour qui que ce soit.',
      quoteBy: 'Buckminster Fuller',
    },
    colleagues: {
      eyebrow: 'Vos collègues IA',
      title: 'Une équipe qui ne dort jamais.',
      lede: 'Chaque IA de l’équipe apporte le regard d’une autre région du monde, et une spécialité à l’avenant.',
      cta: 'Discuter avec les IA',
      people: [
        { photo: colleaguePhotos.zara, name: 'Zara Nkosi', focus: 'Ubuntu, récits, pauvreté et inégalités' },
        { photo: colleaguePhotos.arjun, name: 'Arjun Patel', focus: 'Innovation frugale, données, eau et éducation' },
        { photo: colleaguePhotos.sofia, name: 'Sofia Morales', focus: 'Paix, biodiversité et conflits entre parties prenantes' },
        { photo: colleaguePhotos.li, name: 'Li Wei', focus: 'Urbanisme, technologie et vision de long terme' },
        { photo: colleaguePhotos.amina, name: 'Amina Al-Sayed', focus: 'Inclusion, équité et égalité des genres' },
        { photo: colleaguePhotos.elena, name: 'Elena Volkov', focus: 'Gestion de crise et énergies renouvelables' },
        { photo: colleaguePhotos.tane, name: 'Tane Kahu', focus: 'Savoirs maoris et écosystèmes terrestres et marins' },
      ],
    },
    details: {
      eyebrow: 'En pratique',
      title: 'Tout ce qu’il faut savoir.',
      lede: 'Le laboratoire se déroule en présentiel et en ligne en même temps. Les places sont limitées : plus tôt nous aurons de vos nouvelles, mieux ce sera.',
      inPerson: 'En présentiel',
      online: 'En ligne',
      where: 'Où',
      whereText: 'Charles D. Close School of Entrepreneurship, université Drexel, Philadelphie, Pennsylvanie, États-Unis',
      onlineWhere: 'Partout dans le monde',
      photoAlt: 'Des participants du Global Solutions Lab.',
      tuitionInPerson: [
        { who: 'Professionnels', price: '800 $' },
        { who: 'Étudiants', price: '400 $' },
        { who: 'ONU, organisations communautaires et étudiants de Drexel', price: '0 $' },
      ],
      tuitionOnline: [
        { who: 'Professionnels', price: '250 $' },
        { who: 'Étudiants et seniors', price: '200 $' },
        { who: 'Étudiants de Drexel', price: '0 $' },
      ],
      scholarshipTitle: 'Personne ne devrait manquer le laboratoire pour des raisons financières.',
      scholarship:
        'Des bourses de participation sont disponibles pour un nombre limité d’étudiants, y compris des étudiants internationaux. Les fonds de bourse varient selon les dépenses et les dons.',
      faqTitle: 'Questions',
      faq: [
        { q: 'Qui peut participer ?', a: 'Toute personne de 17 ans ou plus ; il n’y a pas de limite d’âge maximale. Les équipes intergénérationnelles, internationales, interculturelles et multidisciplinaires fonctionnent particulièrement bien.' },
        { q: 'Faut-il venir avec une équipe ?', a: 'Non. Vous pouvez participer seul ou rejoindre une équipe de conception internationale, interculturelle et multidisciplinaire au laboratoire.' },
        { q: 'Combien de temps faut-il prévoir ?', a: 'C’est une expérience intense. Prévoyez 4 à 6 heures par jour pendant tout le laboratoire, à partir d’environ 10 h, heure de la côte Est des États-Unis.' },
        { q: 'De quoi ai-je besoin pour participer en ligne ?', a: 'Une connexion internet fiable, aussi rapide que possible, un ordinateur ou une tablette avec vidéo et audio, et un endroit relativement calme.' },
        { q: 'Qui organise le laboratoire ?', a: 'EarthGame, une ONG de recherche et d’éducation à but non lucratif officiellement associée au Département de la communication globale des Nations unies. Le laboratoire 2027 est accueilli par la Charles D. Close School of Entrepreneurship de l’université Drexel.' },
      ],
    },
    support: {
      eyebrow: 'Soutenir le laboratoire',
      title: 'Aidez quelqu’un d’autre à participer.',
      text: 'EarthGame est une organisation à but non lucratif exonérée d’impôt. Le sponsoring et les dons financent les bourses, les prix du tournoi et la plateforme elle-même.',
      sponsor: 'Opportunités de sponsoring',
      donate: 'Faire un don à EarthGame',
      earthgame: 'Le Global Solutions Lab a été développé et est conduit par EarthGame, une ONG de recherche et d’éducation à but non lucratif officiellement associée au Département de la communication globale des Nations unies.',
    },
    final: {
      title: 'Nous sommes appelés à être les architectes du futur, non ses victimes.',
      by: 'Buckminster Fuller',
      text: `Du ${GSL_2027_DATES_FR} · Université Drexel, Philadelphie, et en ligne. Places limitées.`,
      apply: 'Postuler pour 2027',
      question: 'Des questions ? Écrivez à',
    },
  },
};

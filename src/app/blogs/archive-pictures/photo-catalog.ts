// The storage listing remains the source of truth. This index adds captions and
// a curated order to known photos without assigning locations from filenames.
export const groups = ['all', 'workshop', 'stage', 'people', 'history'] as const;
export type Group = (typeof groups)[number];
type Entry = [id: string, group: Exclude<Group, 'all'>, en: string, fr: string];
const entries: Entry[] = [
  ['320248', 'people', 'Gathered around the golden sphere', 'Autour de la sphère dorée'],
  [
    'WorldGame 1969',
    'history',
    'Around the table at the World Game, 1969',
    'Autour de la table au World Game, 1969',
  ],
  ['10608186', 'workshop', 'A team meeting among the bookshelves', 'Réunion d’équipe à la bibliothèque'],
  ['Medard-940', 'people', 'A team beside the bronze sphere', 'Une équipe près de la sphère en bronze'],
  ['IMG_0505', 'stage', 'A team presents its slides', 'Une équipe présente ses diapositives'],
  ['10272664', 'people', 'Participants beneath a mural', 'Les participants devant une fresque'],
  ['10974682', 'people', 'A participant beside a model', 'Un participant à côté d’une maquette'],
  ['10560513', 'stage', 'A presentation in the auditorium', 'Présentation dans l’auditorium'],
  ['10636462', 'workshop', 'A team working around a low table', 'Une équipe autour d’une table basse'],
  ['10830891', 'stage', 'Two speakers at the microphone', 'Deux intervenants au micro'],
  ['10848838', 'workshop', 'Participants seated in the auditorium', 'Les participants dans l’auditorium'],
  ['10872798', 'stage', 'A panel in front of projected slides', 'Table ronde devant les diapositives'],
  ['10925487', 'stage', 'A speaker at the panel table', 'Un intervenant à la tribune'],
  ['10952474', 'stage', 'Presenting a proposal together', 'Présentation d’une proposition en équipe'],
  ['10957984', 'people', 'A team beside its exhibition display', 'Une équipe devant son stand'],
  [
    '10960361',
    'people',
    'Three participants beside the UN flag',
    'Trois participants près du drapeau de l’ONU',
  ],
  ['10974318', 'workshop', 'Taking notes during a discussion', 'Prise de notes pendant une discussion'],
  ['10974325', 'stage', 'A panel on the auditorium stage', 'Table ronde sur la scène de l’auditorium'],
  ['10983539', 'workshop', 'Watching a presentation together', 'Une présentation suivie en groupe'],
  [
    '10991668',
    'people',
    'An evening portrait at the LOVE sculpture',
    'Portrait du soir devant la sculpture LOVE',
  ],
  ['13', 'history', 'An early workshop in black and white', 'Un des premiers ateliers en noir et blanc'],
  ['1396993', 'workshop', 'A small group working with laptops', 'Un petit groupe au travail sur ordinateur'],
  ['1781743', 'stage', 'A presenter points to a slide', 'Un intervenant commente une diapositive'],
  ['1965485', 'people', 'A handshake at the front of the room', 'Une poignée de main devant la salle'],
  ['1965574', 'workshop', 'Books and materials on display', 'Livres et documents exposés'],
  ['1974416', 'people', 'Team members holding certificates', 'L’équipe présente ses certificats'],
  [
    '2014-06-30 11.28.31',
    'people',
    'A group beneath the mural in 2014',
    'Un groupe devant la fresque en 2014',
  ],
  ['293907', 'people', 'A conversation at the workshop', 'Conversation pendant l’atelier'],
  ['294774', 'people', 'A gathering around the table', 'Rencontre autour de la table'],
  ['307136', 'people', 'Four participants posing together', 'Quatre participants prennent la pose'],
  ['316307', 'workshop', 'Working together around a laptop', 'Travail en équipe autour d’un ordinateur'],
  ['317067', 'workshop', 'A discussion beside the whiteboard', 'Discussion devant le tableau blanc'],
  ['394171', 'workshop', 'A workshop on the floor of a large hall', 'Atelier au centre d’un grand hall'],
  ['395954', 'workshop', 'A view from above the workshop', 'Vue plongeante sur l’atelier'],
  ['DSC_0060 (1)', 'workshop', 'Participants at their desks', 'Les participants à leur bureau'],
  ['DSC_0060', 'workshop', 'Working in the conference hall', 'Séance de travail dans la salle de conférence'],
  ['DSC_0191 (3)', 'workshop', 'Reviewing notes together', 'Lecture des notes en groupe'],
  ['DSC_0296', 'people', 'Participants lined up on stage', 'Les participants réunis sur scène'],
  ['DSL3', 'workshop', 'A workshop around a long table', 'Un atelier autour d’une longue table'],
  [
    'edgroupe',
    'workshop',
    'Three participants at a conference table',
    'Trois participants en salle de conférence',
  ],
  ['global-lab-un', 'people', 'A group in the assembly hall', 'Un groupe dans la salle de l’assemblée'],
  ['gsl-2023-1', 'people', 'The Lab group in 2023', 'Le groupe du Lab en 2023'],
  ['IMG_0432', 'people', 'A portrait beside the bronze sphere', 'Portrait près de la sphère en bronze'],
  ['IMG_0489', 'people', 'A portrait in the assembly hall', 'Portrait dans la salle de l’assemblée'],
  ['IMG_0760', 'workshop', 'Listening across the conference table', 'À l’écoute autour de la table'],
  ['IMG_4859', 'people', 'A handshake in the gallery', 'Une poignée de main dans la galerie'],
  ['IMG_4991', 'people', 'Two participants on the steps', 'Deux participants sur les marches'],
  [
    'IMG-20170703-WA0000',
    'people',
    'A group portrait outdoors in 2017',
    'Portrait de groupe en plein air en 2017',
  ],
  ['IMG-20190624-WA0007', 'people', 'Participants together outdoors', 'Participants réunis en plein air'],
  ['IMG-20190628-WA0024', 'people', 'A portrait on the plaza', 'Portrait sur la place'],
  ['IMG-20190628-WA0027', 'people', 'A group among the trees', 'Un groupe au milieu des arbres'],
  ['UN02', 'people', 'Participants gathered indoors', 'Participants réunis en salle'],
  [
    'world_game_pic_2',
    'history',
    'Participants working on the World Game',
    'Les participants au travail pendant le World Game',
  ],
];

const catalog = new Map(entries.map(([id, group, en, fr], order) => [id, { group, en, fr, order }]));

export function archivePhoto(ref: { name: string; bucket: string; fullPath: string }) {
  const id = ref.name.replace(/\.[^.]+$/, '').replace(/^(\d+)_.+$/, '$1');
  return {
    id,
    info: catalog.get(id),
    url:
      'https://firebasestorage.googleapis.com/v0/b/' +
      ref.bucket +
      '/o/' +
      encodeURIComponent(ref.fullPath) +
      '?alt=media',
  };
}
export type Photo = ReturnType<typeof archivePhoto>;

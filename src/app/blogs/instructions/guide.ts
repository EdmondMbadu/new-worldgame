type Text = [english: string, french: string];
interface Entry {
  id: string;
  title: Text;
  body: Text;
  link?: string;
  action?: Text;
}
interface Chapter {
  id: string;
  time: number;
  name: Text;
  title: Text;
  intro?: Text;
  entries: Entry[];
  example?: Text;
}

export const chapters: Chapter[] = [
  {
    id: 'home-page',
    time: 0,
    name: ['Getting started', 'Premiers pas'],
    title: ['Start with one question', 'Commencez par une question'],
    intro: [
      'Think of a problem you’ve seen firsthand. In our example, students notice how much food goes into the bin after lunch. Their first task is to find out how much gets thrown away.',
      'Pensez à un problème que vous avez observé. Dans notre exemple, les élèves remarquent que beaucoup de nourriture finit à la poubelle après le déjeuner. Leur première tâche consiste à mesurer la quantité jetée.',
    ],
    entries: [
      {
        id: 'create-account',
        title: ['New to the Lab? Get Started', 'Créer un compte'],
        link: '/get-started',
        body: [
          'Follow Bucky’s prompts and verify your email. If you received a team invitation, use the address it was sent to.',
          'Suivez les indications de Bucky et confirmez votre adresse e-mail. Si vous avez reçu une invitation, utilisez l’adresse à laquelle elle a été envoyée.',
        ],
      },
      {
        id: 'login',
        title: ['Log in', 'Se connecter'],
        link: '/login',
        body: [
          'Sign in to create a team project. If you already have one, you can return to it from My Workspace.',
          'Connectez-vous pour créer un projet en équipe. Pour reprendre un projet en cours, ouvrez Mon espace.',
        ],
      },
    ],
  },
  {
    id: 'start-solution',
    time: 10,
    name: ['Create a challenge', 'Créer un défi'],
    title: ['Set up your challenge', 'Créez votre défi'],
    intro: [
      'Open the sidebar and choose Start a Custom Challenge. On a phone, tap the menu in the top left first.',
      'Dans le menu latéral, choisissez Créer un défi personnalisé. Sur téléphone, ouvrez d’abord le menu en haut à gauche.',
    ],
    entries: [
      {
        id: 'focus',
        title: ['Focus', 'Thème'],
        body: [
          'Choose Food for the lunch example. For a different project, pick another topic or type your own.',
          'Choisissez Alimentation pour cet exemple. Pour un autre projet, sélectionnez un thème ou saisissez le vôtre.',
        ],
      },
      {
        id: 'challenge',
        title: ['Challenge', 'Défi'],
        body: [
          'Name the project “Less waste at lunch”. Describe what students throw away today, then ask what they could change. Use your own measurements when you try this at your school.',
          'Appelez le projet « Moins de gaspillage à la cantine ». Décrivez ce que les élèves jettent et posez la question à résoudre. Pour un vrai projet, utilisez les mesures de votre école.',
        ],
      },
      {
        id: 'people',
        title: ['People', 'Équipe'],
        body: [
          'Search by name or email. Add the people who will write the plan as teammates. Keep or remove the suggested reviewers who will give feedback. You can also start alone.',
          'Recherchez une personne par nom ou e-mail. Ajoutez à l’équipe les personnes qui rédigeront le plan. Gardez ou retirez les évaluateurs proposés. Vous pouvez aussi commencer en solo.',
        ],
      },
      {
        id: 'goals',
        title: ['Goals', 'ODD'],
        body: [
          'Reducing food waste fits Goal 12, Responsible consumption and production. Select the UN goals that fit your project or choose No matching goal.',
          'Réduire le gaspillage relève de l’ODD 12, Consommation et production responsables. Cochez les objectifs qui vous concernent ou indiquez qu’aucun ne convient.',
        ],
      },
      {
        id: 'review',
        title: ['Review', 'Bilan'],
        body: [
          'Use Edit to correct any section. Check the invitation count and visibility. Create challenge makes the project visible to the Lab community and sends invitations to the teammates you added.',
          'Modifiez les rubriques si besoin. Vérifiez le nombre d’invitations et la visibilité. Créer le défi rend le projet visible à la communauté du Lab et envoie les invitations aux coéquipiers ajoutés.',
        ],
      },
    ],
    example: [
      '“For every 100 lunches, students throw away 10 kg of food. Can we cut that to 5 kg and still give everyone enough to eat?”',
      '« Pour 100 repas, les élèves jettent 10 kg de nourriture. Comment passer à 5 kg tout en permettant à chacun de manger à sa faim ? »',
    ],
  },
  {
    id: 'solution-dashboard',
    time: 48,
    name: ['Team workspace', 'Travail en équipe'],
    title: ['Decide who will do what', 'Répartissez les tâches'],
    entries: [
      {
        id: 'team-chat',
        title: ['Team discussion', 'Discussion d’équipe'],
        body: [
          'Ask who can weigh leftovers and who can count lunches. Agree on a start date with the kitchen staff. Use Video meeting for a call or Whiteboard to sketch out the collection points.',
          'Demandez qui peut peser les restes et qui peut compter les repas. Fixez une date avec le personnel de la cantine. Organisez une visioconférence ou dessinez les points de collecte au tableau blanc.',
        ],
      },
      {
        id: 'team-documents',
        title: ['Documents', 'Documents'],
        body: [
          'Choose Add document to share a simple log with the date, number of meals and weight of leftovers. Keep the same columns both weeks.',
          'Choisissez « Add document » pour partager un tableau indiquant la date, le nombre de repas et le poids des restes. Conservez les mêmes colonnes les deux semaines.',
        ],
      },
      {
        id: 'solution-details',
        title: ['Solution details', 'Détails de la solution'],
        body: [
          'Check the title, ReadMe, goals and roles. Designers work on the proposal. Evaluators review it. Admins manage access. Use Invite teammates on the dashboard to bring someone in by email.',
          'Consultez le titre, le ReadMe, les objectifs et les rôles. Les concepteurs rédigent, les évaluateurs relisent et les administrateurs gèrent les accès. Invitez vos coéquipiers par e-mail depuis le tableau de bord.',
        ],
      },
      {
        id: 'workspace',
        title: ['My Workspace', 'Mon espace'],
        link: '/problem-list-view',
        body: [
          'Filter by Pending or Submitted to find other projects. Open a project’s title to return to its dashboard.',
          'Filtrez les projets en cours ou soumis. Cliquez sur le titre d’un projet pour retrouver son tableau de bord.',
        ],
      },
    ],
    intro: [
      'Open the project dashboard. If you’ve left the page, find “Less waste at lunch” by title in My Workspace.',
      'Ouvrez le tableau de bord du projet. Si vous avez quitté la page, retrouvez « Moins de gaspillage à la cantine » par son titre dans Mon espace.',
    ],
  },
  {
    id: 'develop-solution',
    time: 55,
    name: ['Develop a solution', 'Élaborer la solution'],
    title: ['Write a plan you can test', 'Rédiger un plan à tester'],
    intro: [
      'On the dashboard, find Develop your solution and choose Open workspace. Use Next to move forward or select a stage to revisit it.',
      'Dans le tableau de bord, ouvrez l’espace de développement. Cliquez sur Suivant pour avancer ou choisissez une étape pour y revenir.',
    ],
    entries: [
      {
        id: 'd-define-problem',
        title: ['Defining the Problem State', 'Définir le problème'],
        body: [
          'Weigh the food left on trays for one week. Divide the total kilograms by the number of lunches served, then multiply by 100. In our example that gives 10 kg per 100 lunches.',
          'Pesez les restes des plateaux pendant une semaine. Divisez le poids total en kilos par le nombre de repas servis, puis multipliez par 100. Dans notre exemple, cela donne 10 kg pour 100 repas.',
        ],
      },
      {
        id: 'd-envision',
        title: ['Envisioning the Preferred State', 'Imaginer la situation souhaitée'],
        body: [
          'Set two conditions for success. Waste falls to 5 kg or less per 100 lunches, and students still get enough to eat.',
          'Fixez deux conditions de réussite. Les déchets passent à 5 kg ou moins pour 100 repas et les élèves mangent toujours à leur faim.',
        ],
      },
      {
        id: 'd-plan',
        title: ['Developing Our Solution', 'Élaborer la solution'],
        body: [
          'Consider a choice of serving sizes. Students can ask for a smaller first portion and come back for free seconds. Ask the kitchen team how this would affect the lunch line.',
          'Proposez plusieurs tailles de portions. Les élèves peuvent choisir une petite portion et se resservir gratuitement. Demandez à la cantine quel serait l’effet sur la file d’attente.',
        ],
      },
      {
        id: 'd-implementation',
        title: ['Implementation', 'Mise en œuvre'],
        body: [
          'Try it for a second week with a similar menu. Measure waste the same way both weeks and ask students, “Did you get enough to eat?” Compare both answers before deciding whether to continue.',
          'Faites un essai la semaine suivante avec un menu semblable. Mesurez les déchets de la même façon et demandez chaque semaine aux élèves « Avez-vous mangé à votre faim ? ». Comparez les résultats avant de poursuivre.',
        ],
      },
      {
        id: 'd-review',
        title: ['Strategy Outreach', 'Diffusion de la stratégie'],
        body: [
          'Write a short proposal for the cafeteria manager. Include the two-week schedule, who will take each measurement and what would make you change the plan.',
          'Rédigez une proposition pour la direction de la cantine. Indiquez le calendrier des deux semaines, les responsables des mesures et ce qui justifierait de revoir le plan.',
        ],
      },
      {
        id: 'save-solution',
        title: ['Save your work', 'Enregistrer'],
        body: [
          'Choose Save before leaving. Return through My Workspace and open the project by title.',
          'Cliquez sur Enregistrer avant de quitter. Retrouvez le projet par son titre dans votre espace.',
        ],
      },
    ],
    example: [
      '“If fewer students buy lunch in the second week, how can we make a fair comparison?” Check Bucky’s suggestions against your own numbers.',
      '« Si moins d’élèves mangent à la cantine la deuxième semaine, comment comparer les résultats ? » Vérifiez les suggestions de Bucky avec vos propres chiffres.',
    ],
  },
  {
    id: 'submit-solution',
    time: 75,
    name: ['Review and share', 'Évaluer et partager'],
    title: ['From a draft to a public link', 'Du brouillon au lien public'],
    entries: [
      {
        id: 'preview',
        title: ['Preview with your team', 'Relire ensemble'],
        body: [
          'In Strategy Outreach, choose Preview Solution and confirm. Read the saved draft together. To make changes, open Manage solution and choose Continue editing.',
          'À la dernière étape, choisissez Prévisualiser la solution et confirmez. Relisez le texte en équipe. Pour le modifier, ouvrez « Manage solution » puis « Continue editing ».',
        ],
      },
      {
        id: 'submit',
        title: ['Submit for evaluation', 'Soumettre pour évaluation'],
        body: [
          'When the team agrees, open Manage solution in the preview, choose Submit solution and confirm. Use Evaluations on your dashboard to see feedback on this project.',
          'Avec l’accord de l’équipe, ouvrez « Manage solution » dans l’aperçu, choisissez « Submit solution » et confirmez. Consultez les retours dans Évaluations sur le tableau de bord.',
        ],
      },
      {
        id: 'evaluate-solution',
        title: ['Evaluations', 'Évaluations'],
        link: '/problem-list-feedback',
        body: [
          'Invited to review someone else’s work? Open the project from Evaluations in the sidebar. Score all six criteria from 0 to 10, add a specific suggestion, then choose Review feedback and Send feedback.',
          'Vous évaluez un autre projet ? Ouvrez-le depuis Évaluations dans le menu. Notez les six critères de 0 à 10, ajoutez une suggestion précise, vérifiez votre avis et envoyez-le.',
        ],
      },
      {
        id: 'view-solution',
        title: ['Share a public solution', 'Partager une solution publique'],
        body: [
          'Check Community visibility on the dashboard. On the public solution, choose Share, then Copy link. Send that link to the cafeteria manager. They can read the plan without signing in, and the link gives them no editing access.',
          'Vérifiez la visibilité sur le tableau de bord. Sur la solution publique, cliquez sur Partager puis sur Copier le lien. Envoyez ce lien à la direction de la cantine. Il donne accès à la lecture sans connexion et ne permet pas de modifier le projet.',
        ],
      },
    ],
    intro: [
      'Before sending the plan to the cafeteria manager, ask a reviewer whether the trial will tell you if students ate enough. Use their feedback to improve the proposal.',
      'Avant d’envoyer le plan à la direction de la cantine, demandez à un évaluateur si le test permettra de savoir si les élèves ont mangé à leur faim. Améliorez la proposition avec ses remarques.',
    ],
  },
];

export const questions: Entry[] = [
  {
    id: 'starter',
    title: ['Can I start in private?', 'Puis-je commencer en privé ?'],
    link: '/start-a-solution',
    body: [
      'Write one sentence and choose Start my solution. You can begin as a guest. Keep a copy of your notes or use Save my progress to save a private workspace with your account.',
      'Écrivez une phrase et choisissez « Start my solution ». Vous pouvez commencer sans compte. Gardez une copie de vos notes ou cliquez sur « Save my progress » pour enregistrer un espace privé avec votre compte.',
    ],
    action: ['Start with a private draft', 'Commencer en privé'],
  },
  {
    id: 'library',
    title: ['Where can I see other teams’ ideas?', 'Où trouver des idées d’autres équipes ?'],
    link: '/solutions',
    body: [
      'Browse the Solutions Library by topic or search for “food”. You can read public proposals without an account.',
      'Parcourez les thèmes de la bibliothèque ou cherchez « food ». La lecture des propositions publiques ne nécessite pas de compte.',
    ],
    action: ['Explore the Solutions Library', 'Explorer la bibliothèque'],
  },
  {
    id: 'join',
    title: ['How do I join an existing team?', 'Comment rejoindre une équipe ?'],
    link: '/broadcasts',
    body: [
      'Find a team looking for help. Open its invitation, choose Request to Join this Team and explain what you can contribute. The team reviews your request.',
      'Ouvrez une invitation et choisissez « Request to Join this Team ». Expliquez ce que vous pouvez apporter. L’équipe examinera votre demande.',
    ],
    action: ['Join a Solution', 'Rejoindre une solution'],
  },
  {
    id: 'spaces',
    title: ['How do I find my class or group?', 'Où trouver ma classe ou mon groupe ?'],
    link: '/challenge-spaces',
    action: ['Challenge Spaces', 'Espaces de défis'],
    body: [
      'Search Challenge Spaces by name. Open a space you belong to, or choose Request to join when available. Explain why you want to join and send your request to the space admin.',
      'Recherchez votre espace de défis par nom. Ouvrez un espace dont vous faites partie ou demandez à le rejoindre. Précisez votre motivation et envoyez la demande à l’administrateur.',
    ],
  },
  {
    id: 'profile',
    title: ['Where can I introduce myself?', 'Où puis-je me présenter ?'],
    link: '/profile',
    action: ['My profile', 'Mon profil'],
    body: [
      'Open your account menu and choose Profile. Add a photo, a cover image and a short description of the work you want to do. Use the bell in the navigation bar to check messages and notifications.',
      'Dans le menu de votre compte, ouvrez Profil. Ajoutez une photo, une couverture et une courte présentation de vos projets. Cliquez sur la cloche pour consulter vos messages et notifications.',
    ],
  },
  {
    id: 'games',
    title: ['Where can I explore the games?', 'Où découvrir les jeux ?'],
    link: '/games',
    action: ['Explore games', 'Découvrir les jeux'],
    body: [
      'Open Games to play Let There Be Light or explore unmet needs on the Fuller Map.',
      'Ouvrez Jeux pour jouer à Let There Be Light ou explorer les besoins non satisfaits sur la carte de Fuller.',
    ],
  },
  {
    id: 'add-image',
    title: ['Can I bring in existing writing or images?', 'Puis-je importer un texte ou une image ?'],
    body: [
      'Open a question in the editor. Use Import text from a document to paste notes or import a PDF, Word or text file. Use the image tool in the editor toolbar for a picture. Check the result and save.',
      'Dans l’éditeur, ouvrez une question et utilisez l’outil d’importation pour coller du texte ou charger un fichier PDF, Word ou texte. Ajoutez une image avec la barre d’outils. Vérifiez le résultat et enregistrez.',
    ],
  },
  {
    id: 'edit-solution',
    title: ['Can I revise a submitted solution?', 'Puis-je modifier une solution soumise ?'],
    body: [
      'In the project preview, open Manage solution and choose Reopen for editing. Confirm only when the team is ready. This returns the project to draft status and resets current evaluations. Earlier reviews stay in the history.',
      'Dans l’aperçu, ouvrez « Manage solution » puis « Reopen for editing ». Confirmez avec l’accord de l’équipe. Le projet redevient un brouillon et les évaluations actuelles sont réinitialisées. Les précédentes restent dans l’historique.',
    ],
  },
  {
    id: 'join-tournament',
    title: ['How do tournaments work?', 'Comment participer à un tournoi ?'],
    link: '/join-tournament',
    action: ['Tournament', 'Tournois'],
    body: [
      'Open Tournament and check the active events. Read the event’s eligibility rules, deadline and entry instructions before choosing a solution. Submitting for evaluation alone does not enter it in a tournament.',
      'Ouvrez les tournois actifs. Consultez les conditions, la date limite et les modalités d’inscription avant de choisir une solution. La soumission pour évaluation ne vaut pas inscription.',
    ],
  },
  {
    id: 'delete-solution',
    title: ['How do I remove a project?', 'Comment supprimer un projet ?'],
    body: [
      'To stop sharing, check Community visibility first. To remove the project itself, the owner can open Workspace settings on its dashboard, select Delete solution and review the confirmation carefully.',
      'Pour limiter le partage, vérifiez d’abord la visibilité. Pour supprimer le projet, le propriétaire peut ouvrir les paramètres du tableau de bord, choisir « Delete solution » et lire attentivement la confirmation.',
    ],
  },
];

export const transcript = [
  {
    at: 0,
    text: [
      'Could our school cut lunch waste in half, and still give everyone enough to eat?',
      'Notre école pourrait-elle réduire de moitié le gaspillage à la cantine tout en nourrissant chacun à sa faim ?',
    ],
  },
  {
    at: 5,
    text: [
      "Let's turn that question into a project in Global Solutions Lab.",
      'Faisons de cette question un projet dans Global Solutions Lab.',
    ],
  },
  {
    at: 10,
    text: [
      'Sign in, then choose Start a Custom Challenge in the sidebar.',
      'Connectez-vous, puis choisissez Créer un défi personnalisé dans le menu latéral.',
    ],
  },
  {
    at: 14.5,
    text: [
      "Pick Food and continue. We'll call our project Less Waste at Lunch.",
      'Choisissez Alimentation et continuez. Appelons ce projet « Moins de gaspillage à la cantine ».',
    ],
  },
  {
    at: 19.25,
    text: [
      'Give your team a starting point. Imagine that for every hundred lunches, ten kilos of food end up in the bin.',
      'Donnez un repère à votre équipe. Imaginons que pour cent repas, dix kilos de nourriture finissent à la poubelle.',
    ],
  },
  {
    at: 26.75,
    text: [
      'Our target is five. Now we have a question we can test.',
      'Nous visons cinq kilos. Nous avons maintenant une question que nous pouvons tester.',
    ],
  },
  {
    at: 31,
    text: [
      'Under People, you can invite teammates or start on your own. Check the suggested reviewers, too.',
      'Dans Équipe, invitez des membres ou commencez en solo. Vérifiez aussi les évaluateurs proposés.',
    ],
  },
  {
    at: 37.25,
    text: [
      'Food waste fits goal twelve, responsible consumption and production.',
      'Le gaspillage alimentaire relève de l’objectif douze, consommation et production responsables.',
    ],
  },
  {
    at: 42.25,
    text: [
      'Check the details before you create the challenge. The Lab community will be able to see it.',
      'Vérifiez les détails avant de créer le défi. Il sera visible par la communauté du Lab.',
    ],
  },
  {
    at: 48,
    text: [
      'On the dashboard, open Team discussion. Who can weigh the leftovers? Who can count the meals?',
      'Dans la discussion d’équipe du tableau de bord, demandez qui peut peser les restes et qui peut compter les repas.',
    ],
  },
  {
    at: 55,
    text: [
      'Choose Open workspace to write up your plan.',
      'Ouvrez l’espace de travail pour rédiger votre plan.',
    ],
  },
  {
    at: 58.25,
    text: [
      "Here's one idea. Let students choose a smaller first serving and come back for free seconds.",
      'Une idée à tester ? Proposer une petite portion au choix et permettre de se resservir gratuitement.',
    ],
  },
  {
    at: 64.5,
    text: [
      'Compare a normal week with a week of smaller servings. Weigh the waste per hundred lunches both weeks.',
      'Comparez une semaine habituelle à une semaine d’essai. Pesez les restes pour cent repas chaque semaine.',
    ],
  },
  {
    at: 71.1,
    text: [
      'And ask students one more question. Did you get enough to eat?',
      'Posez aussi cette question aux élèves. Avez-vous mangé à votre faim ?',
    ],
  },
  {
    at: 75.25,
    text: [
      'Save your work and preview it with your team. Under Manage solution, choose Submit solution for feedback.',
      'Enregistrez et relisez l’aperçu en équipe. Dans « Manage solution », choisissez « Submit solution » pour demander un avis.',
    ],
  },
  {
    at: 82.25,
    text: [
      'Once your solution is public, use Share to copy the link. Now the cafeteria staff can read the plan, too.',
      'Une fois la solution publique, choisissez Partager et copiez le lien. Le personnel de la cantine pourra aussi lire le plan.',
    ],
  },
] as const;

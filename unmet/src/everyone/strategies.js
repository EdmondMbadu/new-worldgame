// Ways in: for each of the twelve needs, a handful of strategies that have
// worked somewhere, each with one real precedent. These are starting points
// for a solution, not recommendations for a particular place.
//
// EDITORIAL: every precedent below is a well-documented programme, phrased
// without figures on purpose. Have Medard (or a subject expert) review this
// file before launch, and add figures only with a source next to them.
//
//   what    one line: what the strategy does
//   worked  one line: where it has been done
//   lever   the kind of action it is (shown as a tag)

export const STRATEGIES = {
  electricity: [
    { id: 'payg-solar', title: 'Pay-as-you-go solar for homes', lever: 'Business', what: 'Solar kits with lights, phone charging and a radio or TV, paid off in small daily amounts by mobile money.', worked: 'Kenya and East Africa, where companies like M-KOPA have brought solar power to millions of people since the early 2010s.' },
    { id: 'mini-grid', title: 'Solar mini-grids for towns and markets', lever: 'Infrastructure', what: 'A local solar plant with batteries and its own wires, serving a town, a market or a cluster of villages the grid does not reach.', worked: 'Nigeria’s Electrification Project and Tanzania have used public funding to bring private mini-grids to rural communities.' },
    { id: 'power-clinics', title: 'Power the clinics and schools first', lever: 'Public service', what: 'Solar and storage for health centres and schools, so vaccines stay cold, births happen in light and classes go on after dark.', worked: 'India’s Chhattisgarh state solar-powered hundreds of rural health centres; similar programmes run across sub-Saharan Africa.' },
    { id: 'last-mile', title: 'Make grid connections affordable', lever: 'Policy', what: 'Subsidise or spread the cost of the last connection, so households living next to the grid can actually join it.', worked: 'Kenya’s Last Mile Connectivity Project and Rwanda’s Electricity Access Rollout expanded household connections quickly.' },
    { id: 'productive-use', title: 'Power that earns its keep', lever: 'Business', what: 'Pair new power with machines that make money (mills, irrigation pumps, cold storage) so people can pay for it.', worked: 'Solar irrigation and milling programmes in India, Kenya and Ethiopia tie electricity to farm income.' },
  ],
  cooking: [
    { id: 'lpg-access', title: 'Help families switch to LPG', lever: 'Policy', what: 'Cover the up-front cost of a gas connection and stove for low-income families, then keep refills within reach.', worked: 'India’s Ujjwala scheme, launched in 2016, gave LPG connections to tens of millions of low-income households.' },
    { id: 'e-cooking', title: 'Cook with electricity', lever: 'Technology', what: 'Efficient electric pressure cookers and induction plates, where homes have power or a mini-grid.', worked: 'The Modern Energy Cooking Services programme has piloted e-cooking in Kenya, Tanzania, Uganda and Zambia.' },
    { id: 'clean-stoves', title: 'Better stoves, made locally', lever: 'Business', what: 'Stoves that burn far less charcoal or wood and smoke less, built and sold by local makers.', worked: 'Kenya’s ceramic jiko stove has been made and sold locally for decades.' },
    { id: 'biogas', title: 'Biogas from farm waste', lever: 'Technology', what: 'Household digesters that turn animal dung into cooking gas and fertiliser.', worked: 'Nepal’s Biogas Support Programme built household digesters across the country from the 1990s.' },
  ],
  water: [
    { id: 'keep-working', title: 'Keep existing water points working', lever: 'Service', what: 'Paid maintenance services and spare parts, so handpumps and taps that already exist do not sit broken.', worked: 'Service models in Uganda and Kenya charge a small fee to keep rural water points repaired.' },
    { id: 'water-atm', title: 'Prepaid water kiosks', lever: 'Infrastructure', what: 'Taps with prepaid cards in dense neighbourhoods, selling clean water at the utility price, not the vendor price.', worked: 'Nairobi’s water utility installed prepaid “water ATMs” in informal settlements.' },
    { id: 'chlorine', title: 'Make the water safe at the source', lever: 'Public health', what: 'Free chlorine dispensers next to wells and springs, so water is treated where it is collected.', worked: 'Dispensers for Safe Water, run by Evidence Action, serve communities in Kenya, Uganda and Malawi.' },
    { id: 'utility-reform', title: 'Fix the city utility', lever: 'Policy', what: 'Cut leaks and illegal connections, bill properly and reinvest, so the network can reach poor districts.', worked: 'Phnom Penh’s water authority went from a failing service to near-universal piped water in the 1990s and 2000s.' },
    { id: 'rainwater', title: 'Harvest the rain', lever: 'Community', what: 'Roof gutters and tanks at homes, schools and clinics, for places with rainy seasons and no network.', worked: 'Rainwater tanks are widely used for schools and homes in Kenya, Uganda and Bangladesh.' },
  ],
  sanitation: [
    { id: 'cl-ts', title: 'Community-led total sanitation', lever: 'Community', what: 'A whole village decides together to end open defecation and builds its own toilets, without subsidies.', worked: 'Started in Bangladesh around 2000 and since adopted in dozens of countries.' },
    { id: 'container', title: 'Container-based toilets for crowded cities', lever: 'Business', what: 'Sealed toilets whose waste is collected weekly and treated, where pits and sewers are impossible.', worked: 'SOIL in Haiti and Sanergy (Fresh Life) in Nairobi run container-based services.' },
    { id: 'national-push', title: 'A national campaign with a deadline', lever: 'Policy', what: 'Public money, local targets and a public date for ending open defecation.', worked: 'India’s Swachh Bharat Mission built toilets for tens of millions of households between 2014 and 2019.' },
    { id: 'sludge', title: 'Empty and treat pits safely', lever: 'Service', what: 'Licensed emptying services and treatment plants, so full pits do not end up in rivers and streets.', worked: 'Dakar, Senegal reorganised its pit-emptying market with a call centre and licensed operators.' },
    { id: 'sanmark', title: 'Sell good toilets to households', lever: 'Business', what: 'Local masons sell an affordable, well-designed latrine as a product families want to buy.', worked: 'In Cambodia, iDE’s “Easy Latrine” was sold by local businesses to many rural households.' },
  ],
  food: [
    { id: 'school-meals', title: 'School meals bought from local farms', lever: 'Public service', what: 'Feed children at school with food bought from nearby family farms, so the money stays local.', worked: 'Brazil’s national school meals law requires part of the food to come from family farmers.' },
    { id: 'safety-net', title: 'A safety net for the lean season', lever: 'Policy', what: 'Regular cash or food for the poorest households, often in exchange for community work.', worked: 'Ethiopia’s Productive Safety Net Programme has supported millions of people since 2005.' },
    { id: 'post-harvest', title: 'Stop losing the harvest', lever: 'Technology', what: 'Airtight storage bags and silos so grain is not lost to pests after harvest.', worked: 'Hermetic PICS bags have been sold to farmers across West and East Africa.' },
    { id: 'better-seed', title: 'Better seed and soil for small farms', lever: 'Business', what: 'Get improved seed, fertiliser and advice to smallholders at planting time.', worked: 'Malawi’s input subsidy programme, begun in 2005, raised maize harvests.' },
    { id: 'biofortified', title: 'More nutritious crops', lever: 'Technology', what: 'Grow crop varieties bred to carry more vitamins and minerals.', worked: 'Orange-fleshed sweet potato was promoted to farmers in Mozambique and Uganda to fight vitamin A deficiency.' },
  ],
  poverty: [
    { id: 'cash', title: 'Give cash directly', lever: 'Policy', what: 'Regular cash transfers to the poorest households, by mobile money, with no conditions.', worked: 'GiveDirectly in Kenya and government programmes in many countries have been studied closely.' },
    { id: 'graduation', title: 'A graduation programme', lever: 'Community', what: 'An asset (like livestock), training, a small stipend and coaching for two years, for the very poorest.', worked: 'BRAC’s programme for the ultra-poor in Bangladesh has been replicated in many countries.' },
    { id: 'savings-groups', title: 'Savings and credit groups', lever: 'Community', what: 'Groups of 15 to 30 people who save together and lend to each other, especially women in markets.', worked: 'Village Savings and Loan Associations began in Niger in the early 1990s and spread across Africa.' },
    { id: 'conditional', title: 'Cash tied to school and health', lever: 'Policy', what: 'Pay families when children attend school and health check-ups.', worked: 'Mexico’s Progresa and Brazil’s Bolsa Família.' },
    { id: 'public-works', title: 'A right to work', lever: 'Policy', what: 'Guaranteed days of paid public work for rural households that ask for it.', worked: 'India’s rural employment guarantee (NREGA), law since 2005.' },
  ],
  survival: [
    { id: 'chw', title: 'Health workers in every village', lever: 'Public service', what: 'Trained, paid community health workers who treat malaria, diarrhoea and pneumonia at home.', worked: 'Ethiopia’s Health Extension Programme and Rwanda’s community health workers.' },
    { id: 'ors-zinc', title: 'Oral rehydration and zinc', lever: 'Public health', what: 'Teach every household to treat diarrhoea with oral rehydration salts and zinc.', worked: 'BRAC taught oral rehydration door to door across Bangladesh.' },
    { id: 'bednets', title: 'A bed net for every sleeping space', lever: 'Public health', what: 'Free insecticide-treated nets, distributed in mass campaigns and replaced on schedule.', worked: 'Mass net campaigns across sub-Saharan Africa have been central to falls in malaria deaths.' },
    { id: 'kmc', title: 'Kangaroo mother care', lever: 'Public health', what: 'Skin-to-skin care for small and premature babies, with or without incubators.', worked: 'Developed in Bogotá, Colombia, and now recommended by the WHO.' },
  ],
  birth: [
    { id: 'village-midwives', title: 'A midwife in every village', lever: 'Public service', what: 'Train and post midwives where families live, not only in towns.', worked: 'Indonesia placed tens of thousands of village midwives from 1989.' },
    { id: 'cash-for-facility', title: 'Pay families to give birth in a facility', lever: 'Policy', what: 'A cash incentive for births with a skilled attendant, plus transport.', worked: 'India’s Janani Suraksha Yojana, from 2005.' },
    { id: 'transport', title: 'Emergency transport', lever: 'Service', what: 'An ambulance or motorbike system a family can call when labour starts.', worked: 'India’s 108 ambulance service, and motorbike ambulances in rural Africa.' },
    { id: 'waiting-homes', title: 'Maternity waiting homes', lever: 'Community', what: 'Places to stay near a hospital in the last weeks of pregnancy, for women who live far away.', worked: 'Used in Cuba, Ethiopia and many other countries.' },
  ],
  vaccines: [
    { id: 'outreach', title: 'Take vaccines to the families', lever: 'Public health', what: 'Mobile teams and outreach days for the communities that never reach a clinic.', worked: 'Outreach and house-to-house teams helped Nigeria end wild polio, certified in 2020.' },
    { id: 'cold-chain', title: 'Solar fridges for the cold chain', lever: 'Technology', what: 'Solar-powered vaccine refrigerators at clinics with no reliable power.', worked: 'Gavi’s cold chain programme has equipped thousands of health facilities.' },
    { id: 'drones', title: 'Deliver by drone', lever: 'Technology', what: 'Drones carry vaccines and medicine to remote clinics on demand.', worked: 'Zipline began delivering in Rwanda in 2016.' },
    { id: 'trust', title: 'Build trust locally', lever: 'Community', what: 'Local mobilisers, religious and community leaders who answer parents’ questions.', worked: 'India’s polio social mobilisation network worked through community volunteers.' },
    { id: 'reminders', title: 'Reminders by text message', lever: 'Technology', what: 'Text parents when the next dose is due.', worked: 'Trials in Kenya found text reminders improved on-time vaccination.' },
  ],
  school: [
    { id: 'no-fees', title: 'Abolish school fees', lever: 'Policy', what: 'Make primary school free, including the hidden costs of uniforms and exams.', worked: 'Uganda (1997) and Kenya (2003) saw enrolment rise sharply after ending fees.' },
    { id: 'meals', title: 'Meals at school', lever: 'Public service', what: 'A daily meal that brings children to school and helps them learn.', worked: 'India’s Mid-Day Meal Scheme reaches children in government schools.' },
    { id: 'catch-up', title: 'Catch-up classes', lever: 'Community', what: 'Teach children at the level they are at, so those who fell behind come back.', worked: 'Pratham’s Teaching at the Right Level in India; BRAC’s non-formal schools in Bangladesh.' },
    { id: 'closer-schools', title: 'Build schools closer to home', lever: 'Infrastructure', what: 'Shorter walks keep younger children, and girls, in school.', worked: 'Indonesia’s school construction programme in the 1970s.' },
    { id: 'girls', title: 'Support for girls', lever: 'Policy', what: 'Stipends, safe toilets and transport aimed at keeping girls enrolled.', worked: 'Bangladesh’s stipends for girls in school.' },
  ],
  internet: [
    { id: 'community-network', title: 'A community network', lever: 'Community', what: 'Local people build and run their own wireless network and sell access cheaply.', worked: 'Zenzeleni in rural South Africa.' },
    { id: 'access-points', title: 'Public access points', lever: 'Public service', what: 'Digital service centres and free Wi-Fi in libraries, markets and schools.', worked: 'India’s Common Service Centres.' },
    { id: 'phone-finance', title: 'Phones paid in instalments', lever: 'Business', what: 'Smartphones financed in small payments, the way solar kits are.', worked: 'Pay-as-you-go phone financing by M-KOPA and others in East Africa.' },
    { id: 'skills', title: 'Skills to use it', lever: 'Community', what: 'Teach people to use the internet for work, school, health and money.', worked: 'Digital literacy drives in Rwanda and India.' },
  ],
  account: [
    { id: 'mobile-money', title: 'Mobile money', lever: 'Business', what: 'An account on any phone, with cash in and out at local shops.', worked: 'M-Pesa in Kenya, from 2007.' },
    { id: 'basic-accounts', title: 'Free basic bank accounts', lever: 'Policy', what: 'No-fee, no-minimum accounts that anyone with an ID can open.', worked: 'India’s Jan Dhan Yojana, from 2014.' },
    { id: 'agents', title: 'Bank agents in local shops', lever: 'Business', what: 'Shops act as bank branches for deposits, withdrawals and payments.', worked: 'Brazil’s correspondent banking network.' },
    { id: 'pay-into-accounts', title: 'Pay wages and benefits into accounts', lever: 'Policy', what: 'When salaries and transfers arrive in an account, people keep and use it.', worked: 'Benefit payments by card in Brazil’s Bolsa Família.' },
    { id: 'groups-to-banks', title: 'Link savings groups to banks', lever: 'Community', what: 'Give market women’s savings groups a group account and a path to credit.', worked: 'Savings group linkage programmes in Kenya, Uganda and Ghana.' },
  ],
};

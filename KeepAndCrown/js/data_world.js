(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var RULER_NAMES = [
    'Corwin', 'Edward', 'Robert', 'Aldric', 'Geoffrey', 'Hugh',
    'Stephen', 'Godfrey', 'Baldwin', 'Richard', 'Cedric', 'Alaric',
    'Wulfric', 'Osric', 'Oswin', 'Edric', 'Gareth', 'Rowan',
    'Tristan', 'Percival', 'Leofric', 'Edmund', 'William', 'Henry',
    'Walter', 'Simon', 'Roger', 'Raymond', 'Ranulf', 'Theobald',
    'Malcolm', 'Duncan', 'Alistair', 'Fulk', 'Giles', 'Bramwell'
  ];

  var HOUSES = {
    stone: {
      id: 'stone',
      name: 'House of Stone',
      motto: 'Endure the Siege',
      sigil: 'tower',
      color: '#7a8494',
      accent: '#d8b45c',
      perkText: '+15% masonry speed, starts with +80 Stone.',
      mods: { masonrySpeed: 1.15, startStone: 80 }
    },
    cross: {
      id: 'cross',
      name: 'House of the Cross',
      motto: 'By Heaven’s Warrant',
      sigil: 'cross',
      color: '#8f2c2f',
      accent: '#e5c570',
      perkText: '+12 starting Papal Favor, -25% tithe & monastery costs.',
      mods: { startFavor: 12, churchCostMult: 0.75 }
    },
    lion: {
      id: 'lion',
      name: 'House of the Lion',
      motto: 'Iron and Banner',
      sigil: 'lion',
      color: '#2e4e85',
      accent: '#e5c570',
      perkText: '+12 starting Troops, +10% battle morale.',
      mods: { startTroops: 12, battleMorale: 1.10 }
    },
    ledger: {
      id: 'ledger',
      name: 'House of the Ledger',
      motto: 'Coin Moves Crowns',
      sigil: 'ledger',
      color: '#4f6d3c',
      accent: '#e5c570',
      perkText: '+150 starting Gold, -40% loan interest.',
      mods: { startGold: 150, loanInterestMult: 0.60 }
    }
  };

  var DIFFICULTIES = {
    steward: {
      id: 'steward',
      name: 'Steward',
      desc: 'Forgiving economy, gentler winters, full choice amounts & chain tags shown.',
      startMult: 1.18,
      winterFoodMult: 1.22,
      aiAggression: 0.72,
      papalStrictness: 0.80,
      harvestBonus: 1.12,
      scoreMult: 0.85
    },
    lord: {
      id: 'lord',
      name: 'Lord',
      desc: 'Balanced classic struggle. Choices show +/- direction only; chain tags hidden.',
      startMult: 1.0,
      winterFoodMult: 1.40,
      aiAggression: 1.0,
      papalStrictness: 1.0,
      harvestBonus: 1.0,
      scoreMult: 1.0
    },
    iron: {
      id: 'iron',
      name: 'Iron Crown',
      desc: 'Brutal winters & ruthless rivals. All choice reward hints & chain tags hidden.',
      startMult: 0.86,
      winterFoodMult: 1.62,
      aiAggression: 1.32,
      papalStrictness: 1.28,
      harvestBonus: 0.90,
      scoreMult: 1.35
    }
  };

  var SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

  var SPECIALIZATIONS = {
    march: {
      id: 'march',
      name: 'Borderland March',
      icon: 'crown',
      badge: 'Keep Seat',
      desc: 'Balanced river valley crownlands: modest tax, grain, stone, and timber.',
      yields: { gold: 48, food: 40, stone: 14, timber: 14, favor: 0 },
      autumnFoodBonus: 74
    },
    farmland: {
      id: 'farmland',
      name: 'Farmland',
      icon: 'wheat',
      badge: 'Farmland',
      desc: 'Rich ploughland & windmills: heavy grain output, huge autumn harvests.',
      yields: { gold: 18, food: 28, stone: 4, timber: 4, favor: 0 },
      autumnFoodBonus: 82
    },
    quarry: {
      id: 'quarry',
      name: 'Quarry',
      icon: 'stone',
      badge: 'Quarry',
      desc: 'Limestone cliffs & masons’ pits: abundant dressed Stone every season.',
      yields: { gold: 22, food: 8, stone: 30, timber: 4, favor: 0 },
      autumnFoodBonus: 16
    },
    forest: {
      id: 'forest',
      name: 'Forest',
      icon: 'timber',
      badge: 'Forest',
      desc: 'Deep royal woodland: steady Timber and venison.',
      yields: { gold: 18, food: 14, stone: 4, timber: 30, favor: 0 },
      autumnFoodBonus: 22
    },
    port: {
      id: 'port',
      name: 'Trade Port',
      icon: 'gold',
      badge: 'Trade Port',
      desc: 'Bustling coastal wharves: rich customs tolls and sea grain.',
      yields: { gold: 76, food: 16, stone: 4, timber: 8, favor: 0 },
      autumnFoodBonus: 22
    },
    abbey: {
      id: 'abbey',
      name: 'Abbey Land',
      icon: 'cross',
      badge: 'Abbey Land',
      desc: 'Church-chartered vales: grants Gold & Papal Favor, but angers the Pope if seized without a Claim.',
      yields: { gold: 34, food: 18, stone: 4, timber: 6, favor: 3 },
      autumnFoodBonus: 30,
      churchProtected: true
    },
    iron: {
      id: 'iron',
      name: 'Iron Hills',
      icon: 'sword',
      badge: 'Iron Hills',
      desc: 'Forges & highland iron: cheaper levy training (-25%) and +8% army steel.',
      yields: { gold: 26, food: 8, stone: 14, timber: 8, favor: 0 },
      autumnFoodBonus: 14,
      troopDiscount: 0.25,
      armyBonus: 0.08
    }
  };

  // Coordinates match assets/realm_map.png (640x480 / 4:3)
  var PROVINCE_SLOTS = [
    { id: 0, key: 'capital',   defaultName: 'Crown March',     x: 50, y: 49, neighbors: [1, 2, 5, 6] },
    { id: 1, key: 'west',      defaultName: 'Westvale',        x: 20, y: 44, neighbors: [0, 2, 5] },
    { id: 2, key: 'north',     defaultName: 'Cragmoor',        x: 39, y: 20, neighbors: [0, 1, 3] },
    { id: 3, key: 'northeast', defaultName: 'Thornwold',       x: 69, y: 22, neighbors: [2, 4] },
    { id: 4, key: 'east',      defaultName: 'Ironfell',        x: 80, y: 49, neighbors: [3, 6] },
    { id: 5, key: 'southwest', defaultName: 'Saltport',        x: 25, y: 69, neighbors: [0, 1, 6] },
    { id: 6, key: 'southeast', defaultName: 'St. Bede Downs',  x: 67, y: 74, neighbors: [0, 4, 5] }
  ];

  var PROVINCE_NAME_POOLS = [
    ['Westvale', 'Oakhaven', 'Barleyshire', 'Alderford'],
    ['Cragmoor', 'Highstone', 'Greydale', 'Cairnwatch'],
    ['Thornwold', 'Deepwood', 'Hartswood', 'Briarholt'],
    ['Ironfell', 'Redridge', 'Anvilreach', 'Blackscar'],
    ['Saltport', 'Weymouth', 'Havenbay', 'Galehaven'],
    ['St. Bede Downs', 'Vespervale', 'Minsterbrook', 'Cloisterfield']
  ];

  var RIVAL_LORDS = [
    { name: 'Baron Gilbert de Lacy',    short: 'de Lacy' },
    { name: 'Countess Sybil Mortain',   short: 'Mortain' },
    { name: 'Lord Ranulf FitzAlan',     short: 'FitzAlan' },
    { name: 'Duke Arnulf of Breck',     short: 'Breck' },
    { name: 'Lady Blanche de Clare',    short: 'de Clare' },
    { name: 'Earl Roger Bigod',         short: 'Bigod' },
    { name: 'Sir Geoffrey de Bohun',    short: 'de Bohun' },
    { name: 'Baroness Maud Braose',     short: 'Braose' },
    { name: 'Lord Walter Clifford',     short: 'Clifford' },
    { name: 'Count Thibaut Warenne',    short: 'Warenne' },
    { name: 'Lady Joan de Valence',     short: 'Valence' },
    { name: 'Baron Eustace Vesci',      short: 'Vesci' }
  ];

  var PERSONALITIES = {
    Aggressive: { raidBias: 1.45, truceBias: 0.7, denounceBias: 0.85, desc: 'Hungers for border plunder and quick sieges.' },
    Pious:      { raidBias: 0.75, truceBias: 1.1, denounceBias: 1.5,  desc: 'Close to the Papal State; swift to denounce sinners.' },
    Cautious:   { raidBias: 0.65, truceBias: 1.35, denounceBias: 0.9, desc: 'Fortifies first; strikes only at clear weakness.' },
    Deceitful:  { raidBias: 1.1,  truceBias: 1.0, denounceBias: 1.25, desc: 'Smiles at parley while bribing your sentries.' },
    Ambitious:  { raidBias: 1.25, truceBias: 0.85, denounceBias: 1.15, desc: 'Targets rivals and crownlands alike to unite the realm.' }
  };

  var HERALDRY = [
    { bg: '#8a2a2b', fg: '#e6c366', emblem: 'lion' },
    { bg: '#2c4f82', fg: '#ece0be', emblem: 'eagle' },
    { bg: '#3e6338', fg: '#e6c366', emblem: 'stag' },
    { bg: '#6a442a', fg: '#e6c366', emblem: 'boar' },
    { bg: '#5a3a66', fg: '#e6c366', emblem: 'chevron' },
    { bg: '#2f5d62', fg: '#ece0be', emblem: 'tower' }
  ];

  var COURTIER_NAMES = {
    peasant:  ['Reeve Wat', 'Miller Hob', 'Goodman Piers', 'Bailiff Giles', 'Cottar Jude'],
    noble:    ['Lord Edmund', 'Baroness Agnes', 'Sir Thomas', 'Lord Hugh', 'Lady Constance'],
    bishop:   ['Bishop Anselm', 'Archdeacon Odo', 'Legate Bernardo', 'Abbot Dunstan', 'Bishop Gervase'],
    merchant: ['Master Gervase', 'Factor Matteo', 'Guildmaster Ivo', 'Alderman Simon', 'Master Luca'],
    mason:    ['Master Hugh', 'Master Willem', 'Foreman Cedric', 'Master Alain', 'Mason Oswin'],
    captain:  ['Captain Baldwin', 'Sergeant Rolf', 'Marshal Guy', 'Captain Miles', 'Warden Piers'],
    stranger: ['Sister Hildegard', 'The Grey Palmer', 'Old Mother Morwen', 'Brother Silvanus', 'The Lantern-Bearer'],
    hag:      ['Old Gammer Veyra', 'Old Mother Sybil', 'Crone Margery', 'Goody Maren'],
    vixen:    ['Lady Mireille', 'Mistress Vespera', 'Lady Isolde', 'Mistress Carmilla'],
    bastard:  ['Rowan FitzRoy', 'Alden of the Mill', 'Gareth FitzRoy', 'Hal of Briarwood'],
    diplomat: ['Herald Reynard', 'Envoy Guillaume', 'Lord Envoy Amaury', 'Herald Thibaut']
  };

  var COURTIER_ROLES = {
    peasant:  'Village Reeve',
    noble:    'Crown Baron',
    bishop:   'Diocesan Prelate',
    merchant: 'Merchant Guildmaster',
    mason:    'Master Mason',
    captain:  'Captain of the Guard',
    stranger: 'Mysterious Petitioner',
    hag:      'The Hag of the Causeway',
    vixen:    'Lady of Whispers',
    bastard:  'Young Sellsword',
    diplomat: 'Royal Diplomat'
  };

  var PORTRAIT_PATHS = {
    peasant:  './assets/portrait_peasant.png',
    noble:    './assets/portrait_noble.png',
    noble_f:  './assets/portrait_noble_f.png',
    bishop:   './assets/portrait_bishop.png',
    merchant: './assets/portrait_merchant.png',
    mason:    './assets/portrait_mason.png',
    captain:  './assets/portrait_captain.png',
    stranger: './assets/portrait_stranger.png',
    hag:      './assets/portrait_hag.png',
    vixen:    './assets/portrait_vixen.png',
    bastard:  './assets/portrait_bastard.png',
    diplomat: './assets/portrait_diplomat.png'
  };

  function isFemaleNobleName(name) {
    return /^(Baroness|Lady|Countess|Duchess)\b/i.test(String(name || '').trim());
  }

  function generateWorld(rng, difficultyId) {
    var diff = DIFFICULTIES[difficultyId] || DIFFICULTIES.lord;
    var outerSpecs = rng.shuffle(['farmland', 'quarry', 'forest', 'port', 'abbey', 'iron']);
    var lords = rng.shuffle(RIVAL_LORDS);
    var heraldry = rng.shuffle(HERALDRY);
    var personalityKeys = Object.keys(PERSONALITIES);

    var provinces = PROVINCE_SLOTS.map(function (slot, idx) {
      if (idx === 0) {
        return {
          id: 0,
          key: slot.key,
          name: slot.defaultName,
          x: slot.x,
          y: slot.y,
          neighbors: slot.neighbors.slice(),
          spec: 'march',
          owner: 'player',
          lordName: null,
          lordShort: 'Crown',
          personality: null,
          heraldry: null,
          garrison: 0,
          relation: 100,
          papalFavor: 50,
          truceUntil: 0,
          claim: false,
          pacifyTurns: 0,
          tension: 0
        };
      }
      var specId = outerSpecs[idx - 1];
      var lord = lords[idx - 1];
      var pers = rng.pick(personalityKeys);
      var pname = rng.pick(PROVINCE_NAME_POOLS[idx - 1]);
      var baseGar = rng.int(34, 62);
      if (specId === 'iron') baseGar += 10;
      if (specId === 'abbey') baseGar -= 6;
      if (difficultyId === 'iron') baseGar = Math.round(baseGar * 1.15);
      if (difficultyId === 'steward') baseGar = Math.round(baseGar * 0.85);

      var baseRel = rng.int(-15, 25);
      if (pers === 'Aggressive') baseRel -= 12;
      if (pers === 'Cautious') baseRel += 8;

      return {
        id: slot.id,
        key: slot.key,
        name: pname,
        x: slot.x,
        y: slot.y,
        neighbors: slot.neighbors.slice(),
        spec: specId,
        owner: 'rival_' + slot.id,
        originalOwner: 'rival_' + slot.id,
        lordName: lord.name,
        lordShort: lord.short,
        personality: pers,
        heraldry: heraldry[idx - 1],
        garrison: baseGar,
        relation: Math.max(-60, Math.min(60, baseRel)),
        papalFavor: pers === 'Pious' ? rng.int(65, 85) : rng.int(38, 68),
        truceUntil: 0,
        claim: false,
        pacifyTurns: 0,
        tension: pers === 'Aggressive' ? 35 : 15
      };
    });

    var courtiers = {};
    Object.keys(COURTIER_NAMES).forEach(function (role) {
      var pickedName = rng.pick(COURTIER_NAMES[role]);
      var isFemNoble = role === 'noble' && isFemaleNobleName(pickedName);
      courtiers[role] = {
        role: role,
        title: isFemNoble ? 'Crown Baroness' : COURTIER_ROLES[role],
        name: pickedName,
        portrait: isFemNoble ? PORTRAIT_PATHS.noble_f : PORTRAIT_PATHS[role],
        memory: {}
      };
    });

    return {
      provinces: provinces,
      courtiers: courtiers
    };
  }

  KC.WorldData = {
    RULER_NAMES: RULER_NAMES,
    HOUSES: HOUSES,
    DIFFICULTIES: DIFFICULTIES,
    SEASONS: SEASONS,
    SPECIALIZATIONS: SPECIALIZATIONS,
    PROVINCE_SLOTS: PROVINCE_SLOTS,
    PERSONALITIES: PERSONALITIES,
    PORTRAIT_PATHS: PORTRAIT_PATHS,
    isFemaleNobleName: isFemaleNobleName,
    generateWorld: generateWorld
  };
})(window);

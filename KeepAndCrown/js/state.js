(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var SCHEMA_VERSION = 1;
  var SAVE_KEY = 'kc_save_v1';
  var HOF_KEY = 'kc_hall_of_fame_v1';

  function clamp(v, lo, hi) {
    if (typeof v !== 'number' || !isFinite(v)) return lo;
    return Math.max(lo, Math.min(hi, v));
  }

  function safeInt(v, fallback) {
    var n = Math.round(Number(v));
    return isFinite(n) ? n : (fallback || 0);
  }

  function createNewReign(opts) {
    var WD = KC.WorldData;
    var rulerName = (opts && opts.rulerName ? String(opts.rulerName).trim() : '') || 'Edward';
    var houseId = (opts && WD.HOUSES[opts.houseId]) ? opts.houseId : 'stone';
    var diffId = (opts && WD.DIFFICULTIES[opts.difficultyId]) ? opts.difficultyId : 'lord';
    var folkloreMode = true;
    var seedStr = (opts && opts.seed ? String(opts.seed).trim() : '') || KC.RNG.randomSeedCode();

    var house = WD.HOUSES[houseId];
    var diff = WD.DIFFICULTIES[diffId];
    var rng = KC.RNG.create(seedStr);

    // Seeded +/- 20% stockpile variance
    function vary(base) {
      return Math.round(base * diff.startMult * rng.float(0.80, 1.20));
    }

    var startGold = vary(220) + (house.mods.startGold || 0);
    var startFood = vary(270);
    var startStone = vary(115) + (house.mods.startStone || 0);
    var startTimber = vary(98);
    var startManpower = Math.round(46 * (diffId === 'steward' ? 1.12 : (diffId === 'iron' ? 0.92 : 1.0))) + (house.mods.startTroops || 0);
    var startBuilders = Math.min(18, Math.floor(startManpower * 0.36));
    var startGarrison = startManpower - startBuilders;

    var startFavor = clamp(50 + (house.mods.startFavor || 0) + (diffId === 'steward' ? 6 : (diffId === 'iron' ? -6 : 0)), 25, 85);
    var startMorale = diffId === 'steward' ? 70 : (diffId === 'iron' ? 58 : 64);
    var startLoyalty = diffId === 'steward' ? 68 : (diffId === 'iron' ? 56 : 62);

    var world = WD.generateWorld(rng, diffId);
    var grid = KC.Castle.createInitialGrid();

    var state = {
      schemaVersion: SCHEMA_VERSION,
      config: {
        rulerName: rulerName,
        houseId: houseId,
        difficultyId: diffId,
        folkloreMode: folkloreMode,
        seed: seedStr
      },
      rngState: rng.getState(),
      turn: 1,
      year: 1283,
      seasonIndex: 0, // 0=Spring, 1=Summer, 2=Autumn, 3=Winter
      resources: {
        gold: startGold,
        food: startFood,
        stone: startStone,
        timber: startTimber
      },
      manpower: {
        total: startManpower,
        builders: startBuilders,
        garrison: startGarrison
      },
      meters: {
        morale: startMorale,
        loyalty: startLoyalty,
        favor: startFavor
      },
      policy: {
        taxRate: 'normal', // 'light' | 'normal' | 'heavy'
        winterBraziers: false
      },
      debt: {
        principal: 0,
        rate: 0.10,
        missedPayments: 0,
        lender: null
      },
      papal: {
        warned: false,
        excommunicated: false,
        everExcommunicated: false,
        crusadeEta: 0,
        crusadeDefeated: false,
        crusadeStrength: 0
      },
      castle: {
        grid: grid
      },
      provinces: world.provinces,
      courtiers: world.courtiers,
      petitions: [],
      activePetitionIndex: 0,
      delayedQueue: [],
      recentEventIds: [],
      flags: {},
      turnActions: {
        mapUsed: false,
        papalUsed: false,
        lastUndo: null,
        campaignedTroops: 0
      },
      activeSiege: null,
      lastBattleReport: null,
      lastSummary: null,
      chronicle: [
        {
          turn: 1,
          year: 1283,
          season: 'Spring',
          type: 'milestone',
          text: rulerName + ' of the ' + house.name + ' raised banner over Crown March (Seed: ' + seedStr + ').'
        }
      ],
      stats: {
        battlesWon: 0,
        battlesLost: 0,
        provincesConquered: 0,
        tilesBuilt: 0,
        loansTaken: 0,
        maxDebt: 0,
        seasonsExcommunicated: 0,
        starvationSeasons: 0
      },
      cheatUsed: false,
      godMode: false,
      revealIntents: false,
      revealHints: false,
      status: 'playing', // 'playing' | 'victory_anointed' | 'victory_diplomatic' | 'victory_usurper' | 'defeat'
      endResult: null
    };

    // Draw initial Spring 1283 petitions
    state.petitions = KC.Scenarios.drawSeasonPetitions(state, rng);
    state.rngState = rng.getState();

    return state;
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.schemaVersion !== SCHEMA_VERSION) return null;
    if (!raw.config || !raw.resources || !raw.castle || !Array.isArray(raw.castle.grid) || !Array.isArray(raw.provinces)) {
      return null;
    }
    if (raw.castle.grid.length !== KC.Castle.GRID_SIZE) return null;
    if (raw.provinces.length !== 7) return null;

    raw.config.folkloreMode = true;
    raw.revealHints = !!raw.revealHints;

    raw.resources.gold = safeInt(raw.resources.gold, 0);
    raw.resources.food = Math.max(0, safeInt(raw.resources.food, 0));
    raw.resources.stone = Math.max(0, safeInt(raw.resources.stone, 0));
    raw.resources.timber = Math.max(0, safeInt(raw.resources.timber, 0));

    raw.manpower.total = Math.max(0, safeInt(raw.manpower.total, 0));
    raw.manpower.builders = clamp(safeInt(raw.manpower.builders, 0), 0, raw.manpower.total);
    raw.manpower.garrison = raw.manpower.total - raw.manpower.builders;

    if (!raw.turnActions || typeof raw.turnActions !== 'object') {
      raw.turnActions = { mapUsed: false, papalUsed: false, lastUndo: null, campaignedTroops: 0 };
    } else {
      raw.turnActions.campaignedTroops = clamp(safeInt(raw.turnActions.campaignedTroops, 0), 0, raw.manpower.garrison);
    }

    raw.meters.morale = clamp(safeInt(raw.meters.morale, 50), 0, 100);
    raw.meters.loyalty = clamp(safeInt(raw.meters.loyalty, 50), 0, 100);
    raw.meters.favor = clamp(safeInt(raw.meters.favor, 50), 0, 100);

    if (raw.courtiers && typeof raw.courtiers === 'object') {
      if (raw.courtiers.noble && KC.WorldData && KC.WorldData.isFemaleNobleName && KC.WorldData.isFemaleNobleName(raw.courtiers.noble.name)) {
        raw.courtiers.noble.portrait = './assets/portrait_noble_f.png';
        if (raw.courtiers.noble.title === 'Crown Baron') raw.courtiers.noble.title = 'Crown Baroness';
      }
      if (!raw.courtiers.hag) {
        raw.courtiers.hag = {
          role: 'hag',
          title: 'The Hag of the Causeway',
          name: 'Old Gammer Veyra',
          portrait: './assets/portrait_hag.png',
          memory: {}
        };
      }
      if (!raw.courtiers.vixen) {
        raw.courtiers.vixen = {
          role: 'vixen',
          title: 'Lady of Whispers',
          name: 'Lady Mireille',
          portrait: './assets/portrait_vixen.png',
          memory: {}
        };
      }
      if (!raw.courtiers.bastard) {
        raw.courtiers.bastard = {
          role: 'bastard',
          title: 'Young Sellsword',
          name: 'Rowan FitzRoy',
          portrait: './assets/portrait_bastard.png',
          memory: {}
        };
      }
      if (!raw.courtiers.diplomat) {
        raw.courtiers.diplomat = {
          role: 'diplomat',
          title: 'Royal Diplomat',
          name: 'Herald Reynard',
          portrait: './assets/portrait_diplomat.png',
          memory: {}
        };
      } else if (raw.courtiers.diplomat.title === 'Foreign Envoy') {
        raw.courtiers.diplomat.title = 'Royal Diplomat';
      }
    }
    return raw;
  }

  function saveGame(state) {
    if (!state) return false;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadGame() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return sanitizeState(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function hasValidSave() {
    return loadGame() !== null;
  }

  function clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) {}
  }

  function exportSaveString(state) {
    return JSON.stringify(state);
  }

  function importSaveString(jsonStr) {
    try {
      var parsed = JSON.parse(jsonStr);
      return sanitizeState(parsed);
    } catch (e) {
      return null;
    }
  }

  function loadHallOfFame() {
    try {
      var raw = localStorage.getItem(HOF_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function recordHallOfFame(entry) {
    var list = loadHallOfFame();
    list.push(entry);
    list.sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    if (list.length > 20) list = list.slice(0, 20);
    try {
      localStorage.setItem(HOF_KEY, JSON.stringify(list));
    } catch (e) {}
    return list;
  }

  function computeEpithetAndScore(state, outcomeType, defeatReason) {
    var analysis = KC.Castle.analyze(state.castle.grid);
    var playerProvs = state.provinces.filter(function (p) { return p.owner === 'player'; }).length;
    var diff = KC.WorldData.DIFFICULTIES[state.config.difficultyId] || KC.WorldData.DIFFICULTIES.lord;

    var epithet = 'the Steadfast';
    if (outcomeType === 'victory_usurper') {
      epithet = 'Defier of the Papal State';
    } else if (outcomeType === 'victory_diplomatic') {
      epithet = state.meters.favor >= 85 ? 'the Blessed Peacemaker' : 'the Peacemaker';
    } else if (outcomeType === 'victory_anointed') {
      if (state.meters.favor >= 85) epithet = 'the Anointed';
      else if (state.stats.tilesBuilt >= 16) epithet = 'the Master Builder';
      else if (state.stats.battlesWon >= 5) epithet = 'the Conqueror';
      else epithet = 'the Pious Sovereign';
    } else {
      if (defeatReason === 'debt') epithet = 'the Debt-Bound';
      else if (state.stats.starvationSeasons >= 2) epithet = 'the Starver';
      else if (defeatReason === 'morale') epithet = 'the Reviled';
      else if (defeatReason === 'loyalty') epithet = 'the Betrayed';
      else if (state.papal.excommunicated) epithet = 'the Excommunicated';
      else epithet = 'the Fallen';
    }

    if (state.cheatUsed) {
      epithet = epithet + ' — the Sorcerer (Cheated)';
    }

    var baseScore = 0;
    baseScore += playerProvs * 220;
    baseScore += analysis.keepTier * 260;
    baseScore += analysis.totalDefense * 3;
    baseScore += state.stats.battlesWon * 110;
    baseScore += Math.max(0, state.resources.gold) * 0.4;
    baseScore += (state.meters.morale + state.meters.loyalty + state.meters.favor) * 4;
    if (outcomeType === 'victory_anointed') baseScore += 1200 + Math.max(0, (44 - state.turn) * 20);
    if (outcomeType === 'victory_diplomatic') baseScore += 1300 + Math.max(0, (44 - state.turn) * 20);
    if (outcomeType === 'victory_usurper') baseScore += 1500 + Math.max(0, (44 - state.turn) * 22);
    if (state.papal.crusadeDefeated) baseScore += 450;

    var finalScore = Math.max(50, Math.round(baseScore * diff.scoreMult));
    if (state.cheatUsed) {
      finalScore = Math.round(finalScore * 0.1);
    }

    return {
      epithet: epithet,
      score: finalScore,
      provinces: playerProvs,
      keepTier: analysis.keepTier,
      defense: analysis.totalDefense
    };
  }

  function addChronicle(state, type, text) {
    state.chronicle.unshift({
      turn: state.turn,
      year: state.year,
      season: KC.WorldData.SEASONS[state.seasonIndex],
      type: type || 'event',
      text: text
    });
    if (state.chronicle.length > 160) {
      state.chronicle.length = 160;
    }
  }

  KC.State = {
    SCHEMA_VERSION: SCHEMA_VERSION,
    clamp: clamp,
    createNewReign: createNewReign,
    sanitizeState: sanitizeState,
    saveGame: saveGame,
    loadGame: loadGame,
    hasValidSave: hasValidSave,
    clearSave: clearSave,
    exportSaveString: exportSaveString,
    importSaveString: importSaveString,
    loadHallOfFame: loadHallOfFame,
    recordHallOfFame: recordHallOfFame,
    computeEpithetAndScore: computeEpithetAndScore,
    addChronicle: addChronicle
  };
})(window);

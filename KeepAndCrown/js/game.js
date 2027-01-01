(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var currentState = null;
  var listeners = [];

  function subscribe(fn) {
    listeners.push(fn);
  }

  function emit(eventType, payload) {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](eventType, payload, currentState); } catch (e) {}
    }
  }

  function getRng(state) {
    return KC.RNG.create(state.config.seed, state.rngState);
  }

  function saveRng(state, rng) {
    state.rngState = rng.getState();
  }

  function getHouse(state) {
    return KC.WorldData.HOUSES[state.config.houseId] || KC.WorldData.HOUSES.stone;
  }

  function getDiff(state) {
    return KC.WorldData.DIFFICULTIES[state.config.difficultyId] || KC.WorldData.DIFFICULTIES.lord;
  }

  function getPlayerProvinces(state) {
    return state.provinces.filter(function (p) { return p.owner === 'player'; });
  }

  function isBorderingPlayer(state, provinceId) {
    var target = state.provinces[provinceId];
    if (!target || target.owner === 'player') return false;
    for (var i = 0; i < target.neighbors.length; i++) {
      var nb = state.provinces[target.neighbors[i]];
      if (nb && nb.owner === 'player') return true;
    }
    return false;
  }

  function getIronHillsCount(state) {
    return getPlayerProvinces(state).filter(function (p) { return p.spec === 'iron'; }).length;
  }

  function getRecruitCost(state) {
    var iron = getIronHillsCount(state);
    var base = 42;
    return Math.max(24, Math.round(base * (1 - Math.min(0.4, iron * 0.25))));
  }

  function getChurchCost(state, baseCost) {
    var house = getHouse(state);
    var mult = house.mods.churchCostMult || 1.0;
    return Math.max(10, Math.round(baseCost * mult));
  }

  function applyDeltas(state, deltas) {
    var applied = {};
    if (!deltas) return applied;
    var clamp = KC.State.clamp;

    if (deltas.gold) {
      state.resources.gold = Math.round(state.resources.gold + deltas.gold);
      applied.gold = Math.round(deltas.gold);
    }
    if (deltas.food) {
      var prevF = state.resources.food;
      state.resources.food = Math.max(0, Math.round(state.resources.food + deltas.food));
      applied.food = state.resources.food - prevF;
    }
    if (deltas.stone) {
      var prevS = state.resources.stone;
      state.resources.stone = Math.max(0, Math.round(state.resources.stone + deltas.stone));
      applied.stone = state.resources.stone - prevS;
    }
    if (deltas.timber) {
      var prevT = state.resources.timber;
      state.resources.timber = Math.max(0, Math.round(state.resources.timber + deltas.timber));
      applied.timber = state.resources.timber - prevT;
    }
    if (deltas.manpower) {
      var analysis = KC.Castle.analyze(state.castle.grid);
      var cap = state.cheatUsed ? Math.max(analysis.manpowerCap, state.manpower.total + deltas.manpower) : analysis.manpowerCap;
      var prevM = state.manpower.total;
      var nextM = clamp(Math.round(prevM + deltas.manpower), 0, Math.max(cap, prevM));
      var diffM = nextM - prevM;
      state.manpower.total = nextM;
      if (diffM >= 0) {
        state.manpower.garrison += diffM;
      } else {
        var lose = -diffM;
        var fromGar = Math.min(state.manpower.garrison, lose);
        state.manpower.garrison -= fromGar;
        state.manpower.builders = Math.max(0, state.manpower.builders - (lose - fromGar));
        state.manpower.total = state.manpower.garrison + state.manpower.builders;
      }
      applied.manpower = state.manpower.total - prevM;
    }
    if (deltas.morale) {
      var prevMo = state.meters.morale;
      state.meters.morale = clamp(Math.round(prevMo + deltas.morale), 0, 100);
      applied.morale = state.meters.morale - prevMo;
    }
    if (deltas.loyalty) {
      var prevLo = state.meters.loyalty;
      state.meters.loyalty = clamp(Math.round(prevLo + deltas.loyalty), 0, 100);
      applied.loyalty = state.meters.loyalty - prevLo;
    }
    if (deltas.favor) {
      var prevFa = state.meters.favor;
      var deltaF = deltas.favor;
      if (deltaF < 0) {
        deltaF = Math.round(deltaF * getDiff(state).papalStrictness);
      }
      state.meters.favor = clamp(Math.round(prevFa + deltaF), 0, 100);
      applied.favor = state.meters.favor - prevFa;
    }
    if (deltas.masonryBoost && deltas.masonryBoost > 0) {
      var res = KC.Castle.advanceConstruction(state, deltas.masonryBoost);
      if (res.completed.length) {
        KC.State.addChronicle(state, 'castle', 'Masonry completed: ' + res.completed.join(', ') + '.');
      }
      applied.masonryBoost = deltas.masonryBoost;
    }
    if (deltas.weakenRival && deltas.weakenRival > 0) {
      var targets = state.provinces.filter(function (p) { return p.owner !== 'player' && isBorderingPlayer(state, p.id); });
      if (!targets.length) targets = state.provinces.filter(function (p) { return p.owner !== 'player'; });
      if (targets.length) {
        targets.sort(function (a, b) { return b.garrison - a.garrison; });
        var t = targets[0];
        var drop = Math.min(Math.max(0, t.garrison - 8), Math.round(deltas.weakenRival));
        if (drop > 0) {
          t.garrison -= drop;
          applied.rivalWeakened = t.name + ' (-' + drop + ' Gar)';
          KC.State.addChronicle(state, 'intrigue', t.lordName + '’s garrison in ' + t.name + ' fell by ' + drop + ' men.');
        }
      }
    }

    if (Object.keys(applied).length) {
      emit('deltas', applied);
    }
    return applied;
  }

  function finishGame(state, status, title, summary, defeatReason) {
    if (state.status !== 'playing') return;
    state.status = status;
    var calc = KC.State.computeEpithetAndScore(state, status, defeatReason);
    state.endResult = {
      status: status,
      title: title,
      summary: summary,
      epithet: calc.epithet,
      score: calc.score,
      provinces: calc.provinces,
      keepTier: calc.keepTier,
      defense: calc.defense,
      defeatReason: defeatReason || null
    };
    KC.State.addChronicle(state, status.indexOf('victory') === 0 ? 'victory' : 'defeat', title + ' — ' + state.config.rulerName + ' ' + calc.epithet + '.');
    KC.State.recordHallOfFame({
      rulerName: state.config.rulerName,
      houseName: getHouse(state).name,
      difficulty: getDiff(state).name,
      seed: state.config.seed,
      outcome: status === 'victory_anointed' ? 'Anointed Sovereign' : (status === 'victory_usurper' ? 'Iron Usurper' : 'Fallen'),
      epithet: calc.epithet,
      years: state.year - 1283 + 1,
      turns: state.turn,
      provinces: calc.provinces,
      score: calc.score,
      cheated: !!state.cheatUsed,
      date: new Date().toISOString().slice(0, 10)
    });
    KC.State.saveGame(state);
    KC.Audio.play(status.indexOf('victory') === 0 ? 'fanfare' : 'defeat');
    emit('gameover', state.endResult);
  }

  function checkEndConditions(state) {
    if (state.status !== 'playing') return true;
    var analysis = KC.Castle.analyze(state.castle.grid);
    var playerProvs = getPlayerProvinces(state).length;

    if (!state.endlessMode) {
      // Victory 1: The Anointed Sovereign
      if (playerProvs >= 5 && analysis.keepTier >= 3 && state.meters.favor >= 70 && !state.papal.excommunicated) {
        finishGame(
          state,
          'victory_anointed',
          'The Anointed Sovereign',
          'Commanding ' + playerProvs + ' provinces from your Royal Citadel Keep with the Pope’s blessing, the Papal Legate places the blessed diadem upon your brow.',
          null
        );
        return true;
      }

      // Victory 2: The Concord of Crowns (Diplomatic Victory)
      var livingRivals = state.provinces.filter(function (p) { return p.owner !== 'player'; });
      var allRivalsFriendly = livingRivals.length >= 1 && livingRivals.every(function (p) { return p.relation > 50; });
      if (allRivalsFriendly && state.meters.favor >= 70 && !state.papal.excommunicated && analysis.keepTier >= 2) {
        finishGame(
          state,
          'victory_diplomatic',
          'The Concord of Crowns',
          'Every remaining border lord has sworn friendship above all grievance, the Papal State blesses your just stewardship, and your stone stronghold secures a lasting peace across the realm.',
          null
        );
        return true;
      }

      // Victory 3: The Iron Usurper
      if (playerProvs >= 5 && analysis.keepTier >= 3 && state.papal.everExcommunicated && state.papal.crusadeDefeated) {
        finishGame(
          state,
          'victory_usurper',
          'The Iron Usurper',
          'You weathered Papal Excommunication, shattered the Crusade at your gates, and united ' + playerProvs + ' provinces under your Tier III Citadel. The Papal State reluctantly concedes your independent crown.',
          null
        );
        return true;
      }
    }

    if (state.godMode) return false;

    // Loss Conditions
    if (state.meters.morale <= 0) {
      finishGame(
        state,
        'defeat',
        'The Peasant Uprising',
        'Driven past endurance, pitchforks and firebrands stormed the bailey at dusk. Your reign ended in ash.',
        'morale'
      );
      return true;
    }
    if (state.meters.loyalty <= 0) {
      finishGame(
        state,
        'defeat',
        'The Baronial Coup',
        'Your own bannerets unbarred the postern gate in the dead of night and placed a rival claimant upon your oak throne.',
        'loyalty'
      );
      return true;
    }
    if (state.debt.missedPayments >= 4) {
      finishGame(
        state,
        'defeat',
        'Mutiny of the Unpaid Garrison',
        'With foreign bankers seizing your customs and wages unpaid for four seasons, your watchmen handed the keys to your creditors.',
        'debt'
      );
      return true;
    }

    return false;
  }

  function startNewReign(config) {
    currentState = KC.State.createNewReign(config);
    KC.State.saveGame(currentState);
    emit('state', currentState);
    return currentState;
  }

  function resumeReign() {
    var loaded = KC.State.loadGame();
    if (!loaded) return null;
    currentState = loaded;
    emit('state', currentState);
    return currentState;
  }

  function loadImportedState(st) {
    currentState = st;
    KC.State.saveGame(currentState);
    emit('state', currentState);
    return currentState;
  }

  // --- THRONE ROOM PETITIONS ---
  function choosePetition(petitionIndex, choiceIndex) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return null;
    var pet = state.petitions[petitionIndex];
    if (!pet || pet.resolved) return null;
    var choice = pet.choices[choiceIndex];
    if (!choice) return null;

    var rng = getRng(state);
    pet.resolved = true;
    pet.chosenIndex = choiceIndex;
    pet.chosenLabel = choice.label;
    pet.reaction = choice.reaction || 'neutral';

    var applied = applyDeltas(state, choice.effects);
    pet.appliedDeltas = applied;
    pet.outcomeText = (typeof choice.outcome === 'function' ? choice.outcome(state) : choice.outcome) || choice.log || 'Your royal decree is sealed and carried out immediately.';
    pet.hasImmediateNext = false;

    if (choice.memory && state.courtiers[choice.memory.role]) {
      state.courtiers[choice.memory.role].memory[choice.memory.key] = choice.memory.val;
    }
    if (choice.setFlag) {
      state.flags[choice.setFlag.key] = choice.setFlag.val;
    }
    if (choice.setFlags && typeof choice.setFlags === 'object') {
      Object.keys(choice.setFlags).forEach(function (fk) {
        state.flags[fk] = choice.setFlags[fk];
      });
    }
    if (choice.incFlag && choice.incFlag.key) {
      var prevFVal = Number(state.flags[choice.incFlag.key]) || 0;
      state.flags[choice.incFlag.key] = Math.max(0, prevFVal + (choice.incFlag.delta || 1));
    }

    // Continuity: angering the Hag/Vixen repeatedly causes her to leave permanently
    if ((pet.role === 'hag' || pet.role === 'vixen') && !state.flags.vixenDeparted && (Number(state.flags.hagAnger) || 0) >= 3 &&
        pet.id !== 'chain_hag_1c' && pet.id !== 'chain_hag_2_vixen_ally' && pet.id !== 'chain_hag_2_vixen_rival') {
      state.flags.vixenDeparted = true;
      pet.outcomeText += ' Driven past her patience by your hostility, she quits your court for good and will trouble your hall no more.';
      KC.State.addChronicle(state, 'court', 'Having been scorned once too often, the Hag / Lady of Whispers abandoned your realm permanently.');
    }

    // Dynamic Rival / Diplomat / Bastard Claimant effects
    if (choice.rivalEffect) {
      var re = choice.rivalEffect;
      var rivals = state.provinces.filter(function (p) { return p.owner !== 'player'; });
      var targetRiv = null;
      if (re.targetKey && state.flags[re.targetKey] != null) {
        var cand = state.provinces[state.flags[re.targetKey]];
        if (cand && cand.owner !== 'player') targetRiv = cand;
      }
      if (!targetRiv && rivals.length) targetRiv = rivals[0];

      if (re.mode === 'claimant_siege') {
        var sonName = (state.courtiers.bastard && state.courtiers.bastard.name) || 'The Bastard Claimant';
        var hostLabel = targetRiv ? (sonName + ' & ' + targetRiv.lordName) : (sonName + ' & Exiled Barons');
        var baseStr = targetRiv ? targetRiv.garrison : 55;
        if (targetRiv) {
          targetRiv.garrison = Math.min(95, targetRiv.garrison + 10);
          targetRiv.relation = KC.State.clamp(targetRiv.relation - 30, -100, 100);
        }
        var siegeStr = Math.round(baseStr * 1.15 + 16);
        applied.rivalNote = '⚔ Claimant Siege (' + siegeStr + ' str)';
        triggerCapitalSiege(state, hostLabel, siegeStr, false, targetRiv ? targetRiv.id : null);
      } else if (targetRiv) {
        if (re.mode === 'truce') {
          var turns = re.turns || 3;
          targetRiv.truceUntil = Math.max(targetRiv.truceUntil || 0, state.turn + turns);
          if (re.relationDelta) {
            targetRiv.relation = KC.State.clamp(targetRiv.relation + re.relationDelta, -100, 100);
          }
          applied.rivalNote = 'Truce: ' + targetRiv.name + ' (' + turns + 's)';
        } else if (re.mode === 'relation') {
          var rd = re.delta || 0;
          targetRiv.relation = KC.State.clamp(targetRiv.relation + rd, -100, 100);
          applied.rivalNote = targetRiv.name + ' Rel ' + (rd > 0 ? '+' : '') + rd;
        } else if (re.mode === 'garrison') {
          var gd = re.delta || 0;
          targetRiv.garrison = Math.max(10, targetRiv.garrison + gd);
          applied.rivalNote = targetRiv.name + ' Gar ' + (gd > 0 ? '+' : '') + gd;
        }
      }
    }

    if (choice.immediateQueue && KC.Scenarios.buildPetitionById) {
      var nextPet = KC.Scenarios.buildPetitionById(state, choice.immediateQueue);
      if (nextPet) {
        state.petitions.splice(petitionIndex + 1, 0, nextPet);
        pet.hasImmediateNext = true;
      }
    } else if (choice.queue && choice.queue.id) {
      var delay = rng.int(choice.queue.delayMin || 2, choice.queue.delayMax || 4);
      state.delayedQueue.push({
        id: choice.queue.id,
        dueTurn: state.turn + delay,
        source: pet.id
      });
    }

    // Secondary cross-petitioner reactive follow-up (deduplicated)
    if (choice.queueSecondary && choice.queueSecondary.id) {
      var secId = choice.queueSecondary.id;
      var alreadyQueued = state.delayedQueue.some(function (q) { return q.id === secId; });
      if (!alreadyQueued && state.recentEventIds.indexOf(secId) === -1) {
        var secDelay = rng.int(choice.queueSecondary.delayMin || 1, choice.queueSecondary.delayMax || 2);
        state.delayedQueue.push({
          id: secId,
          dueTurn: state.turn + secDelay,
          source: pet.id
        });
      }
    }

    if (choice.log) {
      KC.State.addChronicle(state, pet.folklore ? 'folklore' : 'court', choice.log);
    }

    // Advance activePetitionIndex to next unresolved (immediate follow-up takes priority right after current)
    var nextIdx = -1;
    if (pet.hasImmediateNext && state.petitions[petitionIndex + 1] && !state.petitions[petitionIndex + 1].resolved) {
      nextIdx = petitionIndex + 1;
    } else {
      for (var i = 0; i < state.petitions.length; i++) {
        if (!state.petitions[i].resolved) {
          nextIdx = i;
          break;
        }
      }
    }
    state.activePetitionIndex = nextIdx === -1 ? state.petitions.length - 1 : nextIdx;

    saveRng(state, rng);
    KC.Audio.play('seal');
    if (applied.gold && applied.gold > 0) KC.Audio.play('coin');
    checkEndConditions(state);
    KC.State.saveGame(state);
    emit('petition_resolved', { petitionIndex: petitionIndex, choiceIndex: choiceIndex, reaction: choice.reaction || 'neutral', applied: applied });
    emit('state', state);
    return applied;
  }

  function allPetitionsResolved(state) {
    state = state || currentState;
    if (!state) return false;
    return state.petitions.every(function (p) { return p.resolved; });
  }

  // --- POLICIES & MANPOWER ---
  function setTaxRate(rate) {
    var state = currentState;
    if (!state || state.status !== 'playing') return;
    if (rate !== 'light' && rate !== 'normal' && rate !== 'heavy') return;
    state.policy.taxRate = rate;
    KC.Audio.play('click');
    KC.State.saveGame(state);
    emit('state', state);
  }

  function toggleWinterBraziers() {
    var state = currentState;
    if (!state || state.status !== 'playing') return;
    state.policy.winterBraziers = !state.policy.winterBraziers;
    KC.Audio.play('click');
    KC.State.saveGame(state);
    emit('state', state);
  }

  function getLockedCampaignTroops(state) {
    if (!state || !state.turnActions) return 0;
    return KC.State.clamp(Math.round(state.turnActions.campaignedTroops || 0), 0, state.manpower.total);
  }

  function getMaxBuilders(state) {
    if (!state) return 0;
    return Math.max(0, state.manpower.total - getLockedCampaignTroops(state));
  }

  function setBuilderCount(val) {
    var state = currentState;
    if (!state || state.status !== 'playing') return;
    var maxB = getMaxBuilders(state);
    var b = KC.State.clamp(Math.round(val), 0, maxB);
    state.manpower.builders = b;
    state.manpower.garrison = state.manpower.total - b;
    KC.State.saveGame(state);
    emit('state', state);
  }

  function recruitLevy() {
    var state = currentState;
    if (!state || state.status !== 'playing') return { ok: false, msg: 'Reign ended.' };
    var analysis = KC.Castle.analyze(state.castle.grid);
    if (state.manpower.total >= analysis.manpowerCap) {
      return { ok: false, msg: 'Manpower is at maximum cap (' + analysis.manpowerCap + '). Build Barracks to expand.' };
    }
    var cost = getRecruitCost(state);
    if (state.resources.gold < cost) {
      return { ok: false, msg: 'Need ' + cost + ' Gold to recruit 10 levy men.' };
    }
    var gain = Math.min(10, analysis.manpowerCap - state.manpower.total);
    applyDeltas(state, { gold: -cost, manpower: gain });
    KC.Audio.play('horn');
    KC.State.addChronicle(state, 'military', 'Recruited ' + gain + ' fresh levy men for ' + cost + ' Gold.');
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: 'Recruited +' + gain + ' Manpower.' };
  }

  // --- CASTLE YARD ---
  function actOnTile(tool, r, c) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Cannot build during active siege.' };
    var preview = KC.Castle.getPlacementPreview(state, tool, r, c);
    if (!preview.valid) return { ok: false, msg: preview.reason };

    // Snapshot for single-step undo
    state.turnActions.lastUndo = {
      grid: KC.Castle.cloneGrid(state.castle.grid),
      resources: Object.assign({}, state.resources),
      tilesBuilt: state.stats.tilesBuilt
    };

    var grid = state.castle.grid;
    if (preview.action === 'clear') {
      state.resources.gold -= preview.cost.gold;
      grid[r][c] = { type: 'grass', underConstruction: false, workDone: 0, workRequired: 0, keepAnchor: false, keepTier: 0, targetTier: 0 };
      KC.Audio.play('stone');
      emit('deltas', { gold: -preview.cost.gold });
    } else if (preview.action === 'demolish') {
      grid[r][c] = { type: 'grass', underConstruction: false, workDone: 0, workRequired: 0, keepAnchor: false, keepTier: 0, targetTier: 0 };
      if (preview.refund) {
        applyDeltas(state, { stone: preview.refund.stone, timber: preview.refund.timber });
      }
      KC.Audio.play('wood');
    } else if (preview.action === 'build') {
      var st = KC.Castle.STRUCTURES[tool];
      state.resources.gold -= st.cost.gold;
      state.resources.stone -= st.cost.stone;
      state.resources.timber -= st.cost.timber;
      grid[r][c] = {
        type: tool,
        underConstruction: true,
        workDone: 0,
        workRequired: st.work,
        keepAnchor: false,
        keepTier: 0,
        targetTier: 0
      };
      state.stats.tilesBuilt++;
      KC.Audio.play(st.sound || 'stone');
      emit('deltas', { gold: -st.cost.gold, stone: -st.cost.stone, timber: -st.cost.timber });
    }

    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: preview.label + ' placed.' };
  }

  function startKeepUpgrade() {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Unavailable.' };
    var preview = KC.Castle.getPlacementPreview(state, 'upgrade_keep', 4, 4);
    if (!preview.valid) return { ok: false, msg: preview.reason };

    state.turnActions.lastUndo = {
      grid: KC.Castle.cloneGrid(state.castle.grid),
      resources: Object.assign({}, state.resources),
      tilesBuilt: state.stats.tilesBuilt
    };

    var kc = KC.Castle.getKeepCell(state.castle.grid);
    var nextUp = KC.Castle.KEEP_UPGRADES[kc.keepTier + 1];
    state.resources.gold -= nextUp.cost.gold;
    state.resources.stone -= nextUp.cost.stone;
    state.resources.timber -= nextUp.cost.timber;
    for (var kr = 4; kr <= 5; kr++) {
      for (var kcol = 4; kcol <= 5; kcol++) {
        state.castle.grid[kr][kcol].underConstruction = true;
        state.castle.grid[kr][kcol].workDone = 0;
        state.castle.grid[kr][kcol].workRequired = nextUp.work;
        state.castle.grid[kr][kcol].targetTier = nextUp.tier;
      }
    }
    KC.Audio.play('stone');
    KC.State.addChronicle(state, 'castle', 'Laid scaffolding to raise the ' + nextUp.name + '.');
    emit('deltas', { gold: -nextUp.cost.gold, stone: -nextUp.cost.stone, timber: -nextUp.cost.timber });
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: 'Began ' + nextUp.name + '!' };
  }

  function undoLastCastleAction() {
    var state = currentState;
    if (!state || !state.turnActions.lastUndo) return { ok: false, msg: 'Nothing to undo this season.' };
    var snap = state.turnActions.lastUndo;
    state.castle.grid = snap.grid;
    state.resources = snap.resources;
    state.stats.tilesBuilt = snap.tilesBuilt;
    state.turnActions.lastUndo = null;
    KC.Audio.play('parchment');
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: 'Last castle placement undone.' };
  }

  // --- REALM MAP: DIPLOMACY, INTRIGUE & WARFARE ---
  function computeBattleOdds(state, provinceId, committedTroops) {
    var prov = state.provinces[provinceId];
    if (!prov) return null;
    var house = getHouse(state);
    var analysis = KC.Castle.analyze(state.castle.grid);
    var ironBonus = 1 + getIronHillsCount(state) * 0.08;
    var houseBonus = house.mods.battleMorale || 1.0;
    var moraleBonus = 0.85 + (state.meters.morale / 100) * 0.25 + analysis.barracksMoraleBonus;
    var winterPenalty = state.seasonIndex === 3 ? 0.78 : 1.0;

    var playerPower = committedTroops * houseBonus * ironBonus * moraleBonus * winterPenalty;
    var defenderPower = Math.max(8, prov.garrison * (prov.spec === 'iron' ? 1.12 : 1.0));
    var ratio = playerPower / defenderPower;

    var label = 'Grim';
    var cls = 'grim';
    if (ratio >= 1.55) { label = 'Overwhelming'; cls = 'overwhelming'; }
    else if (ratio >= 1.12) { label = 'Favorable'; cls = 'favorable'; }
    else if (ratio >= 0.82) { label = 'Contested'; cls = 'contested'; }

    return {
      playerPower: Math.round(playerPower),
      defenderPower: Math.round(defenderPower),
      ratio: ratio,
      label: label,
      cls: cls,
      winterAttrition: state.seasonIndex === 3
    };
  }

  function mapDiplomacy(provinceId, actionType) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Unavailable.' };
    if (state.turnActions.mapUsed) return { ok: false, msg: 'You have already taken a Realm Map action this season.' };
    var prov = state.provinces[provinceId];
    if (!prov || prov.owner === 'player') return { ok: false, msg: 'Select a rival province.' };

    var rng = getRng(state);
    var msg = '';

    if (actionType === 'envoy') {
      if (state.resources.gold < 35) return { ok: false, msg: 'Need 35 Gold to dispatch an Envoy.' };
      applyDeltas(state, { gold: -35 });
      prov.relation = KC.State.clamp(prov.relation + 18, -100, 100);
      prov.tension = Math.max(0, prov.tension - 14);
      msg = 'Envoy warmed relations with ' + prov.lordName + ' (+18 Relations).';
      KC.Audio.play('parchment');
    } else if (actionType === 'truce') {
      if (state.resources.gold < 65) return { ok: false, msg: 'Need 65 Gold for a Marriage Pact / Truce.' };
      applyDeltas(state, { gold: -65, loyalty: 4 });
      prov.truceUntil = state.turn + 6;
      prov.relation = KC.State.clamp(prov.relation + 16, -100, 100);
      prov.tension = 0;
      msg = 'Sealed a 6-season Truce & Marriage Pact with ' + prov.lordName + '.';
      KC.Audio.play('seal');
    } else if (actionType === 'vassal') {
      if (!isBorderingPlayer(state, provinceId)) return { ok: false, msg: 'You must border ' + prov.name + ' to demand vassalage.' };
      var ratio = state.manpower.garrison / Math.max(10, prov.garrison);
      if (ratio < 1.55 || prov.relation < 15) {
        return { ok: false, msg: 'Requires Garrison >= 1.55x theirs and Relations >= +15 (currently ' + prov.relation + ').' };
      }
      prov.owner = 'player';
      prov.pacifyTurns = 1;
      prov.garrison = 0;
      state.stats.provincesConquered++;
      applyDeltas(state, { loyalty: 8, favor: 4 });
      msg = prov.lordName + ' knelt and swore fealty! ' + prov.name + ' joins your crown peacefully!';
      KC.Audio.play('fanfare');
    } else if (actionType === 'denounce') {
      if (state.resources.gold < 40) return { ok: false, msg: 'Need 40 Gold to dispatch envoys to the Papal State.' };
      applyDeltas(state, { gold: -40 });
      prov.papalFavor = KC.State.clamp(prov.papalFavor - 20, 0, 100);
      prov.relation = KC.State.clamp(prov.relation - 14, -100, 100);
      if (prov.papalFavor <= 30 && !prov.claim) {
        prov.claim = true;
        msg = 'The Pope rebuked ' + prov.lordName + ' and granted you a Papal Claim on ' + prov.name + '!';
      } else {
        msg = 'Denounced ' + prov.lordName + ' before the Pope (their Favor fell to ' + prov.papalFavor + ').';
      }
      KC.Audio.play('bell');
    } else {
      return { ok: false, msg: 'Unknown diplomacy action.' };
    }

    state.turnActions.mapUsed = true;
    saveRng(state, rng);
    KC.State.addChronicle(state, 'diplomacy', msg);
    checkEndConditions(state);
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: msg };
  }

  function mapIntrigue(provinceId, actionType) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Unavailable.' };
    if (state.turnActions.mapUsed) return { ok: false, msg: 'You have already taken a Realm Map action this season.' };
    var prov = state.provinces[provinceId];
    if (!prov || prov.owner === 'player') return { ok: false, msg: 'Select a rival province.' };

    var rng = getRng(state);
    var cost = actionType === 'bribe' ? 55 : (actionType === 'burn' ? 40 : 45);
    if (state.resources.gold < cost) return { ok: false, msg: 'Need ' + cost + ' Gold for this scheme.' };

    applyDeltas(state, { gold: -cost });
    var caughtChance = actionType === 'burn' ? 0.34 : 0.28;
    var caught = rng.chance(caughtChance);
    var lossPct = actionType === 'bribe' ? rng.float(0.22, 0.34) : rng.float(0.16, 0.26);
    var reduced = Math.max(4, Math.round(prov.garrison * lossPct));
    prov.garrison = Math.max(8, prov.garrison - reduced);

    var msg = '';
    if (actionType === 'bribe') {
      msg = 'Bribed watchmen in ' + prov.name + '; their garrison fell by ' + reduced + '.';
    } else if (actionType === 'burn') {
      msg = 'Arsonists torched ' + prov.name + '’s granaries (-' + reduced + ' enemy garrison).';
      prov.tension = Math.min(100, prov.tension + 18);
    } else {
      msg = 'Sowed baronial unrest in ' + prov.name + ' (-' + reduced + ' garrison, rival stunned).';
      prov.truceUntil = Math.max(prov.truceUntil, state.turn + 2);
    }

    if (caught) {
      prov.relation = KC.State.clamp(prov.relation - 22, -100, 100);
      applyDeltas(state, { favor: -7 });
      msg += ' Our agent was caught! (-7 Papal Favor, -22 Relations)';
      KC.Audio.play('bell');
    } else {
      KC.Audio.play('parchment');
    }

    state.turnActions.mapUsed = true;
    saveRng(state, rng);
    KC.State.addChronicle(state, 'intrigue', msg);
    checkEndConditions(state);
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: msg, caught: caught };
  }

  function invadeProvince(provinceId, committedTroops) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Unavailable.' };
    if (state.turnActions.mapUsed) return { ok: false, msg: 'You have already taken a Realm Map action this season.' };
    var prov = state.provinces[provinceId];
    if (!prov || prov.owner === 'player') return { ok: false, msg: 'Select a rival province.' };
    if (!isBorderingPlayer(state, provinceId)) return { ok: false, msg: 'Your army can only march on bordering provinces.' };

    var troops = Math.round(committedTroops);
    if (troops < 5 || troops > state.manpower.garrison) {
      return { ok: false, msg: 'Commit between 5 and ' + state.manpower.garrison + ' garrison troops.' };
    }

    var rng = getRng(state);
    var odds = computeBattleOdds(state, provinceId, troops);
    var spec = KC.WorldData.SPECIALIZATIONS[prov.spec];

    // Papal Favor penalty if attacking without claim
    var favorLoss = 0;
    if (!prov.claim) {
      favorLoss = spec.churchProtected ? -22 : -10;
      if (spec.churchProtected && state.courtiers.bishop) {
        state.courtiers.bishop.memory.seizedAbbey = true;
      }
    }
    if (prov.truceUntil > state.turn) {
      favorLoss -= 8;
      applyDeltas(state, { loyalty: -6 });
    }
    if (favorLoss !== 0) {
      applyDeltas(state, { favor: favorLoss });
    }

    // Resolve multi-beat combat
    var roll = rng.float(0.86, 1.15);
    var effectiveRatio = odds.ratio * roll;
    var won = effectiveRatio >= 1.0;

    var winterExtraLoss = state.seasonIndex === 3 ? Math.max(2, Math.round(troops * 0.12)) : 0;
    var playerLossRate = won
      ? KC.State.clamp(0.42 / Math.max(0.75, effectiveRatio), 0.10, 0.52)
      : KC.State.clamp(0.38 + (1 - effectiveRatio) * 0.35, 0.32, 0.72);
    var playerLosses = Math.min(troops, Math.max(1, Math.round(troops * playerLossRate) + winterExtraLoss));

    var enemyGarrisonStart = prov.garrison;
    var rivalGrid = KC.Castle.buildRivalCastleGrid(enemyGarrisonStart, prov.spec);
    var rivalPlan = KC.Castle.computeSiegePlan(rivalGrid, troops >= 55);
    var rivalKeepTier = (rivalGrid[4] && rivalGrid[4][4] && rivalGrid[4][4].keepTier) ? rivalGrid[4][4].keepTier : 1;

    var enemyLosses = won
      ? prov.garrison
      : Math.min(prov.garrison - 4, Math.max(3, Math.round(prov.garrison * KC.State.clamp(effectiveRatio * 0.58, 0.18, 0.62))));

    applyDeltas(state, { manpower: -playerLosses });

    // Soldiers who marched to fight this season cannot be reassigned as builders until next turn
    var survivingSoldiers = Math.max(0, troops - playerLosses);
    if (!state.turnActions) state.turnActions = { mapUsed: false, papalUsed: false, lastUndo: null, campaignedTroops: 0 };
    state.turnActions.campaignedTroops = Math.min(
      state.manpower.garrison,
      (state.turnActions.campaignedTroops || 0) + survivingSoldiers
    );

    var spoils = { gold: 0, food: 0, stone: 0 };
    if (won) {
      spoils.gold = rng.int(45, 95);
      spoils.food = rng.int(25, 55);
      spoils.stone = rng.int(12, 26);
      applyDeltas(state, { gold: spoils.gold, food: spoils.food, stone: spoils.stone, loyalty: 6, morale: 4 });
      prov.owner = 'player';
      prov.garrison = 0;
      prov.pacifyTurns = 2;
      prov.claim = false;
      state.stats.battlesWon++;
      state.stats.provincesConquered++;
    } else {
      prov.garrison = Math.max(6, prov.garrison - enemyLosses);
      prov.relation = KC.State.clamp(prov.relation - 35, -100, 100);
      prov.tension = 90;
      applyDeltas(state, { morale: -6, loyalty: -5 });
      state.stats.battlesLost++;
    }

    var beats = [
      {
        phase: 'Volley & Approach',
        text: (state.seasonIndex === 3 ? 'Frost bites your column on the march! ' : '') +
              'Your ' + troops + ' men-at-arms advance on ' + prov.name + ' beneath a hail of bodkin arrows from ' + prov.lordName + '’s battlements.'
      },
      {
        phase: 'Rams at the Gate',
        text: effectiveRatio >= 1.25
          ? 'Your iron-shod ram splinters the outer oak gate on the second heave, throwing the defenders into disarray.'
          : 'Timber rams thunder against the portcullis while boiling water and stones rain from the machicolations.'
      },
      {
        phase: 'Steel in the Bailey',
        text: won
          ? 'Your banners surge over the breach! ' + prov.lordShort + '’s garrison breaks and throws down its pikes.'
          : 'Enemy cavalry countercharges through the smoke; your battered vanguard sounds the horn to withdraw.'
      },
      {
        phase: won ? 'Province Captured!' : 'Assault Repulsed',
        text: won
          ? prov.name + ' flies your banner! Losses: ' + playerLosses + ' men. Spoils: +' + spoils.gold + ' Gold, +' + spoils.food + ' Food, +' + spoils.stone + ' Stone. (2 seasons to pacify.)'
          : 'Your army fell back from ' + prov.name + '. Losses: ' + playerLosses + ' men (enemy lost ' + enemyLosses + ').'
      }
    ];

    state.lastBattleReport = {
      targetName: prov.name,
      lordName: prov.lordName,
      provId: prov.id,
      provSpec: prov.spec,
      enemyGarrisonStart: enemyGarrisonStart,
      rivalKeepTier: rivalKeepTier,
      rivalGrid: rivalGrid,
      rivalPlan: rivalPlan,
      won: won,
      committed: troops,
      playerLosses: playerLosses,
      enemyLosses: enemyLosses,
      spoils: spoils,
      favorLoss: favorLoss,
      oddsLabel: odds.label,
      beats: beats
    };

    state.turnActions.mapUsed = true;
    saveRng(state, rng);
    KC.Audio.play('horn');
    KC.State.addChronicle(
      state,
      'battle',
      won
        ? 'Conquered ' + prov.name + ' from ' + prov.lordName + ' (' + playerLosses + ' lost).'
        : 'Repulsed at ' + prov.name + ' (' + playerLosses + ' lost).'
    );
    emit('battle_report', state.lastBattleReport);
    checkEndConditions(state);
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, report: state.lastBattleReport };
  }

  // --- PAPAL ENVOY PANEL ---
  function papalAction(actionType, targetProvinceId) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Unavailable.' };
    if (state.turnActions.papalUsed) return { ok: false, msg: 'You have already sent a Papal Envoy this season.' };

    var msg = '';
    if (actionType === 'tithe') {
      var cTithe = getChurchCost(state, 60);
      if (state.resources.gold < cTithe) return { ok: false, msg: 'Need ' + cTithe + ' Gold for a Papal Tithe.' };
      applyDeltas(state, { gold: -cTithe, favor: 11 });
      msg = 'Sent ' + cTithe + ' Gold tithe to the Papal State (+11 Papal Favor).';
      KC.Audio.play('coin');
    } else if (actionType === 'monastery') {
      var cMon = getChurchCost(state, 95);
      var cStone = 18;
      if (state.resources.gold < cMon || state.resources.stone < cStone) {
        return { ok: false, msg: 'Need ' + cMon + ' Gold and ' + cStone + ' Stone to fund a monastery.' };
      }
      applyDeltas(state, { gold: -cMon, stone: -cStone, favor: 18, morale: 5 });
      msg = 'Endowed a new priory (+18 Papal Favor, +5 Morale).';
      KC.Audio.play('bell');
    } else if (actionType === 'absolution') {
      if (!state.papal.excommunicated) return { ok: false, msg: 'You are not excommunicated.' };
      var cAbs = getChurchCost(state, 180);
      if (state.resources.gold < cAbs || state.resources.stone < 20) {
        return { ok: false, msg: 'Absolution demands ' + cAbs + ' Gold and 20 Stone in penance.' };
      }
      applyDeltas(state, { gold: -cAbs, stone: -20 });
      state.papal.excommunicated = false;
      state.papal.crusadeEta = 0;
      state.meters.favor = Math.max(state.meters.favor, 34);
      msg = 'Walked barefoot in penitent wool! The Pope lifted your Excommunication and recalled the Crusade.';
      KC.Audio.play('bell');
    } else if (actionType === 'claim') {
      if (state.papal.excommunicated || state.meters.favor < 45) {
        return { ok: false, msg: 'Requires Papal Favor >= 45 and good standing with the Pope.' };
      }
      var prov = state.provinces[targetProvinceId];
      if (!prov || prov.owner === 'player') return { ok: false, msg: 'Choose a rival province for the Claim.' };
      if (prov.claim) return { ok: false, msg: 'You already hold a Papal Claim on ' + prov.name + '.' };
      var cClaim = getChurchCost(state, 75);
      if (state.resources.gold < cClaim) return { ok: false, msg: 'Need ' + cClaim + ' Gold for Papal chancery fees.' };
      applyDeltas(state, { gold: -cClaim });
      prov.claim = true;
      msg = 'The Pope sealed a Papal Claim on ' + prov.name + '—conquest now carries no Papal penalty!';
      KC.Audio.play('seal');
    } else if (actionType === 'defy') {
      applyDeltas(state, { gold: 90, loyalty: 7, favor: -18 });
      msg = 'Defied the Papal Legate and seized diocesan rents (+90 Gold, +7 Loyalty, -18 Favor).';
      KC.Audio.play('bell');
    } else {
      return { ok: false, msg: 'Unknown Papal action.' };
    }

    state.turnActions.papalUsed = true;
    KC.State.addChronicle(state, 'church', msg);
    checkEndConditions(state);
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: msg };
  }

  // --- MERCHANT BANK / CROWN DEBT ---
  function takeLoan(lenderType) {
    var state = currentState;
    if (!state || state.status !== 'playing') return { ok: false, msg: 'Unavailable.' };
    var house = getHouse(state);
    var rateMult = house.mods.loanInterestMult || 1.0;

    var amount = lenderType === 'bankers' ? 300 : 150;
    var baseRate = lenderType === 'bankers' ? 0.14 : 0.10;
    var finalRate = Math.max(0.04, Number((baseRate * rateMult).toFixed(3)));

    state.debt.principal += amount;
    state.debt.rate = Math.max(state.debt.rate, finalRate);
    state.debt.lender = lenderType === 'bankers' ? 'Florentine Bankers' : 'Merchant Guild';
    state.stats.loansTaken++;
    state.stats.maxDebt = Math.max(state.stats.maxDebt, state.debt.principal);

    applyDeltas(state, { gold: amount });
    KC.Audio.play('coin');
    var msg = 'Borrowed ' + amount + ' Gold from the ' + state.debt.lender + ' (' + Math.round(finalRate * 100) + '% seasonal interest).';
    KC.State.addChronicle(state, 'economy', msg);
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: msg };
  }

  function repayLoan(amount) {
    var state = currentState;
    if (!state || state.status !== 'playing') return { ok: false, msg: 'Unavailable.' };
    if (state.debt.principal <= 0) return { ok: false, msg: 'You owe no crown debt.' };
    var pay = Math.min(state.debt.principal, Math.min(state.resources.gold, Math.round(amount || state.debt.principal)));
    if (pay <= 0) return { ok: false, msg: 'Not enough Gold to repay.' };
    state.debt.principal -= pay;
    if (state.debt.principal <= 0) {
      state.debt.principal = 0;
      state.debt.missedPayments = 0;
      state.debt.lender = null;
    }
    applyDeltas(state, { gold: -pay, loyalty: state.debt.principal === 0 ? 4 : 0 });
    KC.Audio.play('coin');
    KC.State.addChronicle(state, 'economy', 'Repaid ' + pay + ' Gold toward crown debt (Remaining: ' + state.debt.principal + ').');
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: 'Repaid ' + pay + ' Gold.' };
  }

  function marketBuy(item) {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Market closed.' };
    var offers = {
      food:   { cost: 45, gain: { food: 60 },   label: '60 Food' },
      stone:  { cost: 40, gain: { stone: 30 },  label: '30 Stone' },
      timber: { cost: 35, gain: { timber: 30 }, label: '30 Timber' }
    };
    var offer = offers[item];
    if (!offer) return { ok: false, msg: 'Unknown ware.' };
    if (state.resources.gold < offer.cost) {
      return { ok: false, msg: 'Need ' + offer.cost + ' Gold to buy ' + offer.label + '.' };
    }
    var deltas = Object.assign({ gold: -offer.cost }, offer.gain);
    applyDeltas(state, deltas);
    KC.Audio.play('coin');
    KC.State.saveGame(state);
    emit('state', state);
    return { ok: true, msg: 'Bought ' + offer.label + ' for ' + offer.cost + ' Gold.' };
  }

  // --- INTERACTIVE 3-BEAT LIVE-GRID SIEGE COUNCIL ---
  function triggerCapitalSiege(state, attackerName, strength, isCrusade, sourceProvId, isDrill) {
    var plan = KC.Castle.computeSiegePlan(state.castle.grid, !!isCrusade);
    var layoutNote = plan.exposedColumns > 0
      ? 'WARNING: ' + plan.exposedColumns + ' enemy column(s) found an OPEN GAP straight to your Keep!'
      : 'Your enclosed walls halt all enemy rams at the outer ramparts (' + plan.activeTowers.length + ' tower(s), ' + plan.activeMoats.length + ' moat tile(s) engaged).';
    state.activeSiege = {
      attackerName: attackerName,
      initialStrength: strength,
      strength: strength,
      isCrusade: !!isCrusade,
      isDrill: !!isDrill,
      sourceProvId: sourceProvId != null ? sourceProvId : null,
      beat: 1,
      maxBeats: 3,
      breachProgress: 0,
      tributeCost: (isCrusade || isDrill) ? 0 : Math.round(90 + strength * 1.4),
      plan: plan,
      lastOrder: null,
      log: [
        isDrill
          ? 'MOCK SIEGE DRILL: Testing your 10×10 Castle layout against a simulated host (Strength ' + strength + '). No real troops or walls will be lost!'
          : (isCrusade
              ? 'Red crosses fill the horizon! ' + attackerName + ' (Strength ' + strength + ') lays siege to Crown March!'
              : attackerName + ' (Strength ' + strength + ') marches beneath your walls and deploys siege rams!'),
        layoutNote
      ],
      resolved: false,
      outcome: null
    };
    KC.Audio.play(isCrusade ? 'bell' : 'horn');
    if (!isDrill) {
      KC.State.addChronicle(state, 'battle', state.activeSiege.log[0]);
    }
    emit('siege_started', state.activeSiege);
  }

  function startPracticeSiege() {
    var state = currentState;
    if (!state || state.status !== 'playing' || state.activeSiege) return { ok: false, msg: 'Unavailable.' };
    triggerCapitalSiege(state, 'Simulated Rival Host', 65, false, null, true);
    emit('state', state);
    return { ok: true };
  }

  function resolveSiegeOrder(order) {
    var state = currentState;
    if (!state || !state.activeSiege || state.activeSiege.resolved) return null;
    var siege = state.activeSiege;
    var rng = getRng(state);
    var analysis = KC.Castle.analyze(state.castle.grid);
    var plan = siege.plan || KC.Castle.computeSiegePlan(state.castle.grid, siege.isCrusade);
    siege.plan = plan;
    var house = getHouse(state);
    var defPower = analysis.totalDefense * 0.60 + state.manpower.garrison * (house.mods.battleMorale || 1.0) * 1.25;
    var gapPenalty = plan.exposedColumns * 14;
    var moatSlow = plan.columns.filter(function (c) { return c.crossedMoat; }).length * 7;

    if (order === 'parley') {
      if (siege.isCrusade || siege.isDrill) {
        return { ok: false, msg: siege.isDrill ? 'Finish the drill or close it.' : 'A Papal Crusade refuses gold tribute! Fight or hold the walls.' };
      }
      if (state.resources.gold < siege.tributeCost) {
        return { ok: false, msg: 'Need ' + siege.tributeCost + ' Gold to buy off the besiegers.' };
      }
      applyDeltas(state, { gold: -siege.tributeCost, loyalty: -6 });
      siege.log.push('You sent ' + siege.tributeCost + ' Gold in silver chests. ' + siege.attackerName + ' struck camp and withdrew.');
      siege.resolved = true;
      siege.outcome = 'parley';
      KC.Audio.play('coin');
      KC.State.addChronicle(state, 'diplomacy', 'Paid ' + siege.tributeCost + ' Gold tribute to lift ' + siege.attackerName + '’s siege.');
      saveRng(state, rng);
      KC.State.saveGame(state);
      emit('state', state);
      return { ok: true };
    }

    var atkDmg = 0;
    var garLoss = 0;
    var breachAdd = 0;
    var line = '';
    siege.lastOrder = order;

    if (order === 'sally') {
      var sallyBonus = analysis.gateSallyReady ? 1.42 : 0.85;
      atkDmg = Math.round((15 + state.manpower.garrison * 0.48) * sallyBonus * rng.float(0.85, 1.2));
      garLoss = Math.max(1, Math.round(siege.strength * (analysis.gateSallyReady ? 0.07 : 0.16)));
      breachAdd = Math.max(3, Math.round((siege.strength * 0.38 + gapPenalty - defPower * 0.22 - moatSlow) * (analysis.gateSallyReady ? 0.78 : 1.22)));
      line = analysis.gateSallyReady
        ? 'Beat ' + siege.beat + ' (Sally Out via Gatehouse): Riders burst from your Gatehouse, smashing enemy rams (-' + atkDmg + ' enemy' + (siege.isDrill ? ' [drill]' : ', -' + garLoss + ' garrison') + ')!'
        : 'Beat ' + siege.beat + ' (Risky Sally — No Gatehouse): Defenders scramble out awkwardly (-' + atkDmg + ' enemy' + (siege.isDrill ? ' [drill]' : ', -' + garLoss + ' garrison') + ').';
    } else if (order === 'pitch') {
      if (!siege.isDrill && state.resources.timber < 10) {
        return { ok: false, msg: 'Need 10 Timber to heat boiling pitch cauldrons.' };
      }
      if (!siege.isDrill) applyDeltas(state, { timber: -10 });
      atkDmg = Math.round((18 + analysis.flankingBonus * 0.65 + plan.activeTowers.length * 7) * rng.float(0.9, 1.25));
      garLoss = Math.max(1, Math.round(siege.strength * 0.05));
      breachAdd = Math.max(2, Math.round(siege.strength * 0.30 + gapPenalty - defPower * 0.30 - moatSlow));
      line = 'Beat ' + siege.beat + ' (Tower Volley & Pitch): ' + (plan.activeTowers.length ? plan.activeTowers.length + ' tower(s) rain fire and arrows' : 'Keep archers loose flaming pitch') + ' onto advancing rams (-' + atkDmg + ' enemy' + (siege.isDrill ? ' [drill]' : ', -' + garLoss + ' garrison') + ')!';
    } else {
      atkDmg = Math.round((11 + defPower * 0.25 + plan.activeTowers.length * 3) * rng.float(0.9, 1.15));
      garLoss = Math.max(1, Math.round(siege.strength * (analysis.keepEnclosed ? 0.04 : 0.11)));
      breachAdd = Math.max(2, Math.round(siege.strength * 0.28 + gapPenalty - defPower * 0.38 - (analysis.keepEnclosed ? 14 : 0) - moatSlow));
      line = 'Beat ' + siege.beat + ' (Hold the Walls): ' +
             (analysis.keepEnclosed
               ? 'Sealed curtain walls & ' + (moatSlow > 0 ? 'flooded moats ' : '') + 'blunt the assault'
               : 'Attackers surge through open wall gaps toward your Keep!') +
             ' (-' + atkDmg + ' enemy' + (siege.isDrill ? ' [drill]' : ', -' + garLoss + ' garrison') + ').';
    }

    siege.strength = Math.max(0, siege.strength - atkDmg);
    siege.breachProgress = KC.State.clamp(siege.breachProgress + Math.max(0, breachAdd), 0, 100);
    if (!siege.isDrill) {
      applyDeltas(state, { manpower: -garLoss });
    }
    siege.log.push(line);
    KC.Audio.play('clash');

    if (siege.breachProgress >= 100 && !state.godMode) {
      siege.resolved = true;
      siege.outcome = 'lost';
      if (siege.isDrill) {
        siege.log.push('DRILL RESULT: Your Keep would have FALLEN! Close your Curtain Wall loop, add Corner Towers, or dig exterior Moats.');
        KC.Audio.play('defeat');
        saveRng(state, rng);
        emit('state', state);
        return { ok: true };
      }
      siege.log.push('The inner keep gate shatters! Enemy banners rise above your citadel.');
      saveRng(state, rng);
      finishGame(
        state,
        'defeat',
        'The Keep Has Fallen',
        siege.attackerName + ' breached your defenses and stormed the Central Keep.',
        'siege'
      );
      emit('state', state);
      return { ok: true };
    }

    if (siege.strength <= Math.round(siege.initialStrength * 0.22) || siege.beat >= siege.maxBeats) {
      if (siege.isDrill) {
        siege.log.push('DRILL PASSED! Your castle layout repulsed the mock siege with ' + (100 - siege.breachProgress) + '% Keep integrity remaining.');
        siege.resolved = true;
        siege.outcome = 'won';
        KC.Audio.play('fanfare');
        saveRng(state, rng);
        emit('state', state);
        return { ok: true };
      }
      var dmgTiles = siege.breachProgress >= 65 ? 3 : (siege.breachProgress >= 35 ? 2 : (siege.breachProgress >= 15 ? 1 : 0));
      if (analysis.moatBonus >= 16 && dmgTiles > 0) dmgTiles = Math.max(0, dmgTiles - 1);
      var rubbleMade = KC.Castle.applySiegeDamage(state.castle.grid, dmgTiles, rng, plan.contactTiles);

      var spoilGold = siege.isCrusade ? 140 : 70;
      applyDeltas(state, { gold: spoilGold, loyalty: 10, morale: 8 });
      state.stats.battlesWon++;

      if (siege.isCrusade) {
        state.papal.crusadeDefeated = true;
        state.papal.crusadeEta = 0;
        siege.log.push('VICTORY! The Papal Crusade breaks upon your stone walls! (+' + spoilGold + ' Gold spoils' + (rubbleMade ? ', ' + rubbleMade + ' wall tile(s) damaged to rubble' : '') + '.)');
        KC.State.addChronicle(state, 'victory', 'Shattered the Papal Crusade at the walls of Crown March!');
      } else {
        siege.log.push('VICTORY! ' + siege.attackerName + ' retreats in disorder! (+' + spoilGold + ' Gold spoils' + (rubbleMade ? ', ' + rubbleMade + ' wall tile(s) damaged to rubble' : '') + '.)');
        KC.State.addChronicle(state, 'battle', 'Repulsed siege by ' + siege.attackerName + (rubbleMade ? ' (' + rubbleMade + ' tiles damaged).' : '.'));
      }
      siege.resolved = true;
      siege.outcome = 'won';
      KC.Audio.play('fanfare');
      saveRng(state, rng);
      checkEndConditions(state);
      KC.State.saveGame(state);
      emit('state', state);
      return { ok: true };
    }

    siege.beat++;
    saveRng(state, rng);
    if (!siege.isDrill) KC.State.saveGame(state);
    emit('state', state);
    return { ok: true };
  }

  function dismissSiege() {
    if (currentState && currentState.activeSiege && (currentState.activeSiege.resolved || currentState.activeSiege.isDrill)) {
      currentState.activeSiege = null;
      KC.State.saveGame(currentState);
      emit('state', currentState);
    }
  }

  // --- END OF SEASON TURN LOOP ---
  function endSeason() {
    var state = currentState;
    if (!state || state.status !== 'playing') return { ok: false, msg: 'Reign has concluded.' };
    if (state.activeSiege) return { ok: false, msg: 'Resolve the active siege first!' };
    if (!allPetitionsResolved(state)) {
      return { ok: false, msg: 'Answer all Throne Room petitions before ending the season.' };
    }

    var rng = getRng(state);
    var house = getHouse(state);
    var diff = getDiff(state);
    var analysis = KC.Castle.analyze(state.castle.grid);
    var seasonName = KC.WorldData.SEASONS[state.seasonIndex];
    var isAutumn = state.seasonIndex === 2;
    var isWinter = state.seasonIndex === 3;

    var summary = {
      year: state.year,
      season: seasonName,
      goldIn: 0,
      foodIn: 0,
      stoneIn: 0,
      timberIn: 0,
      favorIn: 0,
      foodEaten: 0,
      foodSpoiled: 0,
      harvestWeather: null,
      masonryCompleted: [],
      masonryNote: '',
      loanInterest: 0,
      levyGrowth: 0,
      aiNotes: [],
      warnings: []
    };

    // 1. Province yields & Tax Rate
    var taxMult = state.policy.taxRate === 'light' ? 0.78 : (state.policy.taxRate === 'heavy' ? 1.32 : 1.0);
    var harvestWeather = null;
    var harvestMult = 1.0;
    if (isAutumn) {
      var hRoll = rng.next();
      if (hRoll < 0.24) { harvestWeather = 'Bumper Harvest'; harvestMult = 1.32 * diff.harvestBonus; }
      else if (hRoll < 0.72) { harvestWeather = 'Fair Harvest'; harvestMult = 1.0 * diff.harvestBonus; }
      else if (hRoll < 0.90) { harvestWeather = 'Poor Harvest'; harvestMult = 0.74 * diff.harvestBonus; }
      else { harvestWeather = 'Autumn Blight'; harvestMult = 0.54 * diff.harvestBonus; }
      summary.harvestWeather = harvestWeather;
    }

    var playerProvs = getPlayerProvinces(state);
    playerProvs.forEach(function (p) {
      var sp = KC.WorldData.SPECIALIZATIONS[p.spec];
      var pacMult = p.pacifyTurns > 0 ? 0.5 : 1.0;
      if (p.pacifyTurns > 0) p.pacifyTurns--;

      summary.goldIn += Math.round(sp.yields.gold * taxMult * pacMult);
      summary.foodIn += Math.round(sp.yields.food * pacMult * (isWinter ? 0.45 : 1.0));
      if (isAutumn) {
        summary.foodIn += Math.round(sp.autumnFoodBonus * harvestMult * pacMult);
      }
      summary.stoneIn += Math.round(sp.yields.stone * pacMult);
      summary.timberIn += Math.round(sp.yields.timber * pacMult);
      summary.favorIn += Math.round((sp.yields.favor || 0) * pacMult);
    });
    if (isAutumn) {
      summary.foodIn += analysis.granaryCount * 16;
    }

    // Tax rate morale effect
    if (state.policy.taxRate === 'light') {
      state.meters.morale = KC.State.clamp(state.meters.morale + 3, 0, 100);
    } else if (state.policy.taxRate === 'heavy') {
      state.meters.morale = KC.State.clamp(state.meters.morale - 5, 0, 100);
    }

    // 2. Food Consumption & Spoilage ("The Winter Pinch")
    var baseFoodNeed = 16 + playerProvs.length * 7 + Math.round(state.manpower.total * 0.42);
    var foodEaten = Math.round(baseFoodNeed * (isWinter ? diff.winterFoodMult : 1.0));
    summary.foodEaten = foodEaten;

    // Apply seasonal resource gains first
    state.resources.gold += summary.goldIn;
    state.resources.food += summary.foodIn;
    state.resources.stone += summary.stoneIn;
    state.resources.timber += summary.timberIn;
    if (summary.favorIn) {
      state.meters.favor = KC.State.clamp(state.meters.favor + summary.favorIn, 0, 100);
    }

    // Spoilage (reduced up to 72% by Granaries)
    var baseSpoilRate = isWinter ? 0.06 : 0.08;
    var effectiveSpoil = baseSpoilRate * (1 - analysis.spoilageReduction);
    var spoiled = Math.round(state.resources.food * effectiveSpoil);
    summary.foodSpoiled = spoiled;
    state.resources.food = state.resources.food - foodEaten - spoiled;

    if (state.resources.food < 0) {
      var deficit = -state.resources.food;
      state.resources.food = 0;
      state.stats.starvationSeasons++;
      var moraleHit = Math.min(18, 7 + Math.round(deficit / 15));
      var menLost = Math.min(state.manpower.total, Math.max(2, Math.round(deficit / 14)));
      applyDeltas(state, { morale: -moraleHit, manpower: -menLost });
      summary.warnings.push('FAMINE! Granaries emptied (-' + moraleHit + ' Morale, -' + menLost + ' Manpower).');
      KC.State.addChronicle(state, 'crisis', 'Hunger struck the keep in ' + seasonName + ' ' + state.year + '!');
    }

    // 3. Masonry Progress (Winter freezes mortar unless Braziers heated)
    if (analysis.constructionCount > 0) {
      if (isWinter && !state.policy.winterBraziers) {
        summary.masonryNote = 'Frost froze the mortar—masonry paused for Winter.';
      } else {
        var winterSpeed = 1.0;
        if (isWinter && state.policy.winterBraziers) {
          if (state.resources.gold >= 35 && state.resources.timber >= 15) {
            state.resources.gold -= 35;
            state.resources.timber -= 15;
            winterSpeed = 0.72;
            summary.masonryNote = 'Coal braziers kept mortar warm (-35 Gold, -15 Timber, 72% build speed).';
          } else {
            winterSpeed = 0;
            summary.masonryNote = 'Not enough Gold/Timber to fuel Winter braziers; masonry paused.';
          }
        }
        if (winterSpeed > 0) {
          var builderRate = 2.2;
          var power = state.manpower.builders * builderRate * (house.mods.masonrySpeed || 1.0) * winterSpeed;
          var buildRes = KC.Castle.advanceConstruction(state, power);
          summary.masonryCompleted = buildRes.completed;
          if (buildRes.completed.length) {
            summary.masonryNote = 'Completed: ' + buildRes.completed.join(', ') + '.';
            KC.State.addChronicle(state, 'castle', 'Completed ' + buildRes.completed.join(', ') + '.');
          } else if (!summary.masonryNote) {
            summary.masonryNote = 'Builders laid ' + buildRes.workApplied + ' masonry work across scaffolding.';
          }
        }
      }
    }

    // 4. Passive Manpower Levy Growth
    var refreshedAnalysis = KC.Castle.analyze(state.castle.grid);
    if (state.manpower.total < refreshedAnalysis.manpowerCap && state.resources.food > 20) {
      var moraleFactor = state.meters.morale >= 60 ? 1.25 : (state.meters.morale <= 35 ? 0.5 : 1.0);
      var rawGrowth = Math.round((3 + playerProvs.length + refreshedAnalysis.barracksCount * 3) * moraleFactor);
      var gainM = Math.min(rawGrowth, refreshedAnalysis.manpowerCap - state.manpower.total);
      if (gainM > 0) {
        state.manpower.total += gainM;
        state.manpower.garrison += gainM;
        summary.levyGrowth = gainM;
      }
    }

    // 5. Crown Debt Interest & Pressure
    if (state.debt.principal > 0) {
      var interest = Math.max(8, Math.round(state.debt.principal * state.debt.rate));
      summary.loanInterest = interest;
      if (state.resources.gold >= interest) {
        state.resources.gold -= interest;
        if (state.debt.missedPayments > 0) state.debt.missedPayments--;
      } else {
        state.debt.principal += interest;
        state.debt.missedPayments++;
        applyDeltas(state, { loyalty: -6, morale: -4 });
        summary.warnings.push('UNPAID DEBT INTEREST! (' + state.debt.missedPayments + '/4 before Garrison Mutiny!)');
        KC.State.addChronicle(state, 'crisis', 'Failed to pay ' + interest + ' Gold loan interest; creditors seized royal customs.');
      }
    }
    if (state.resources.gold < 0) {
      // Auto-convert negative gold into emergency Guild overdraft if below 0
      var shortfall = -state.resources.gold;
      state.resources.gold = 0;
      state.debt.principal += shortfall;
      state.debt.lender = state.debt.lender || 'Merchant Guild';
      summary.warnings.push('Treasury ran dry; ' + shortfall + ' Gold added to Crown Debt.');
    }

    // 6. Papal Escalation & Crusade Countdown
    if (state.meters.favor < 15 && !state.papal.excommunicated) {
      state.papal.excommunicated = true;
      state.papal.everExcommunicated = true;
      state.papal.crusadeEta = rng.int(3, 5);
      state.papal.crusadeStrength = Math.round((85 + playerProvs.length * 14) * diff.aiAggression);
      summary.warnings.push('EXCOMMUNICATED BY THE POPE! Each season: -4 Loyalty, -3 Morale, hostile rivals, and a Papal Crusade arrives in ' + state.papal.crusadeEta + ' seasons! Lift it via Beg Absolution (Realm Map → Papal Envoy) or fortify your walls to defeat the Crusade.');
      KC.State.addChronicle(state, 'church', 'BULL OF EXCOMMUNICATION! The Pope summoned a Crusade against your throne!');
      KC.Audio.play('bell');
    } else if (state.meters.favor < 30 && !state.papal.warned && !state.papal.excommunicated) {
      state.papal.warned = true;
      summary.warnings.push('PAPAL WARNING: Your standing with the Pope is dangerously low (' + state.meters.favor + ').');
      KC.State.addChronicle(state, 'church', 'Papal Legate delivered a formal warning from the Papal State.');
      KC.Audio.play('bell');
    } else if (state.meters.favor >= 36) {
      state.papal.warned = false;
    }

    var launchedSiege = false;
    if (state.papal.excommunicated) {
      state.stats.seasonsExcommunicated++;
      applyDeltas(state, { loyalty: -4, morale: -3 });
      if (state.papal.crusadeEta > 0) {
        state.papal.crusadeEta--;
        if (state.papal.crusadeEta === 0 && !state.papal.crusadeDefeated) {
          triggerCapitalSiege(state, 'The Papal Crusade', state.papal.crusadeStrength, true, null);
          launchedSiege = true;
        } else if (state.papal.crusadeEta > 0) {
          summary.warnings.push('CRUSADE APPROACHING: ' + state.papal.crusadeEta + ' season(s) until Papal armies reach your walls!');
        }
      }
    }

    // 7. Dynamic AI Rival Lords
    var rivalProvs = state.provinces.filter(function (p) { return p.owner !== 'player'; });
    rivalProvs.forEach(function (rp) {
      // Passive garrison recovery
      var maxGar = rp.spec === 'iron' ? 78 : 66;
      if (rp.garrison < maxGar) {
        rp.garrison += rng.int(1, 3);
      }
      if (state.papal.excommunicated) {
        rp.relation = KC.State.clamp(rp.relation - 5, -100, 100);
      }
    });

    // Rival-vs-Rival border skirmish or occasional annexation (every ~3 turns)
    if (rivalProvs.length >= 2 && rng.chance(0.32)) {
      var att = rng.pick(rivalProvs);
      var enemyNbs = att.neighbors
        .map(function (id) { return state.provinces[id]; })
        .filter(function (nb) { return nb && nb.owner !== 'player' && nb.owner !== att.owner; });
      if (enemyNbs.length) {
        var def = rng.pick(enemyNbs);
        if (att.garrison > def.garrison * 1.25 && rng.chance(0.35)) {
          // Annex neighbor!
          def.owner = att.owner;
          def.lordName = att.lordName;
          def.lordShort = att.lordShort;
          def.heraldry = att.heraldry;
          def.personality = att.personality;
          def.garrison = Math.max(22, Math.round(att.garrison * 0.65));
          att.garrison = Math.max(18, Math.round(att.garrison * 0.72));
          var annexMsg = att.lordName + ' seized ' + def.name + ' from a rival lord!';
          summary.aiNotes.push(annexMsg);
          KC.State.addChronicle(state, 'world', annexMsg);
        } else {
          att.garrison = Math.max(14, att.garrison - rng.int(3, 7));
          def.garrison = Math.max(14, def.garrison - rng.int(3, 7));
          summary.aiNotes.push(att.lordShort + ' and ' + def.lordShort + ' clashed along their border.');
        }
      }
    }

    // Rival Raid or Siege against Player (skip Turn 1-3 grace period & if Crusade just launched)
    if (!launchedSiege && state.turn >= 4 && !isWinter) {
      var hostileBorderRivals = rivalProvs.filter(function (rp) {
        return isBorderingPlayer(state, rp.id) && rp.truceUntil <= state.turn;
      });
      if (hostileBorderRivals.length) {
        var raider = rng.pick(hostileBorderRivals);
        var pers = KC.WorldData.PERSONALITIES[raider.personality] || KC.WorldData.PERSONALITIES.Cautious;
        var raidProb = 0.16 * pers.raidBias * diff.aiAggression;
        if (raider.relation < -15) raidProb += 0.12;
        if (state.papal.excommunicated) raidProb += 0.14;
        if (state.manpower.garrison < 22) raidProb += 0.10;

        if (rng.chance(Math.min(0.55, raidProb))) {
          // Decide between minor border raid vs full Capital Siege
          var siegeThreshold = raider.garrison >= 44 && (raider.relation <= -10 || state.papal.excommunicated || state.turn >= 8);
          if (siegeThreshold && rng.chance(0.52)) {
            var sStr = Math.round(raider.garrison * rng.float(0.95, 1.25));
            triggerCapitalSiege(state, raider.lordName, sStr, false, raider.id);
            launchedSiege = true;
          } else {
            // Border raid mitigated strongly by Castle Enclosure!
            var raidScale = refreshedAnalysis.keepEnclosed ? 0.42 : 1.0;
            var lostGold = Math.round(rng.int(18, 38) * raidScale);
            var lostFood = Math.round(rng.int(16, 34) * raidScale);
            state.resources.gold = Math.max(0, state.resources.gold - lostGold);
            state.resources.food = Math.max(0, state.resources.food - lostFood);
            var rMsg = raider.lordName + ' raided your outer hamlets (-' + lostGold + ' Gold, -' + lostFood + ' Food' +
                       (refreshedAnalysis.keepEnclosed ? '; enclosure cut losses by more than half!' : '; unenclosed walls left farms exposed!') + ')';
            summary.aiNotes.push(rMsg);
            KC.State.addChronicle(state, 'battle', rMsg);
          }
        }
      }
    }

    // 8. Upcoming Warnings
    if (state.resources.food < Math.round(baseFoodNeed * 1.4)) {
      summary.warnings.push('Low grain stores (' + state.resources.food + ' Food). Stockpile before Winter!');
    }
    if (state.seasonIndex === 2) {
      summary.warnings.push('Winter arrives next turn: mortar freezes and food burn spikes.');
    }
    if (state.meters.morale <= 22) {
      summary.warnings.push('Peasant Morale is perilous (' + state.meters.morale + ')!');
    }
    if (state.meters.loyalty <= 22) {
      summary.warnings.push('Noble Loyalty is perilous (' + state.meters.loyalty + ')!');
    }

    // 9. Advance calendar
    state.turn++;
    state.seasonIndex = (state.seasonIndex + 1) % 4;
    if (state.seasonIndex === 0) {
      state.year++;
    }
    state.turnActions = { mapUsed: false, papalUsed: false, lastUndo: null, campaignedTroops: 0 };
    state.lastSummary = summary;

    // 10. Check Win/Loss before drawing next season's petitions
    if (!checkEndConditions(state)) {
      state.petitions = KC.Scenarios.drawSeasonPetitions(state, rng);
      state.activePetitionIndex = 0;
    }

    saveRng(state, rng);
    KC.State.saveGame(state);
    emit('season_ended', summary);
    emit('state', state);
    return { ok: true, summary: summary };
  }

  // --- SECRET LEDGER ACTIONS ---
  function markCheated(state) {
    if (!state.cheatUsed) {
      state.cheatUsed = true;
      KC.State.addChronicle(state, 'folklore', 'By foul sorcery, the royal ledgers shifted against all earthly law...');
    }
  }

  function applySecretCheat(action) {
    var state = currentState;
    if (!state) return null;
    markCheated(state);
    KC.Audio.play('arcane');
    var msg = '';

    switch (action) {
      case 'gold':
        applyDeltas(state, { gold: 5000 });
        msg = '+5000 Gold conjured.';
        break;
      case 'food':
        applyDeltas(state, { food: 5000 });
        msg = '+5000 Food conjured.';
        break;
      case 'materials':
        applyDeltas(state, { stone: 1000, timber: 1000 });
        msg = '+1000 Stone & Timber conjured.';
        break;
      case 'finish_build':
        var n = KC.Castle.instantFinishAll(state);
        msg = 'Instantly finished ' + n + ' structure(s).';
        break;
      case 'favor_100':
        state.meters.favor = 100;
        state.papal.excommunicated = false;
        state.papal.crusadeEta = 0;
        msg = 'Papal Favor set to 100.';
        break;
      case 'favor_0':
        state.meters.favor = 0;
        state.papal.excommunicated = true;
        state.papal.everExcommunicated = true;
        state.papal.crusadeEta = 0;
        state.papal.crusadeDefeated = false;
        state.papal.crusadeStrength = 110;
        triggerCapitalSiege(state, 'The Papal Crusade', 110, true, null);
        msg = 'Papal Favor set to 0 & Crusade summoned immediately!';
        break;
      case 'knights':
        state.manpower.total += 1000;
        state.manpower.garrison += 1000;
        msg = '1000 spectral Knights summoned to garrison.';
        break;
      case 'smite_siege':
        if (state.activeSiege) {
          if (state.activeSiege.isCrusade) state.papal.crusadeDefeated = true;
          state.activeSiege.resolved = true;
          state.activeSiege.outcome = 'won';
          state.activeSiege.log.push('A pillar of pale fire consumed the besieging host!');
          state.activeSiege = null;
          msg = 'Active Siege/Crusade smitten from the field!';
        } else {
          state.papal.crusadeEta = 0;
          msg = 'Cleared impending Crusade countdown.';
        }
        break;
      case 'keep_3':
        KC.Castle.setKeepTier(state, 3);
        msg = 'Central Keep raised instantaneously to Tier III Royal Citadel.';
        break;
      case 'reveal':
        state.revealIntents = !state.revealIntents;
        msg = 'Hidden Event Flags, Relationships & Rival Intents ' + (state.revealIntents ? 'REVEALED' : 'hidden') + '.';
        break;
      case 'reveal_hints':
        state.revealHints = !state.revealHints;
        msg = 'Choice Reward Amounts & Chain Tags ' + (state.revealHints ? 'REVEALED (overrides difficulty)' : 'set to difficulty default') + '.';
        break;
      case 'godmode':
        state.godMode = !state.godMode;
        msg = 'God Mode ' + (state.godMode ? 'ENABLED' : 'DISABLED') + '.';
        break;
      case 'toggle_vixen_departed':
        state.flags.vixenDeparted = !state.flags.vixenDeparted;
        if (!state.flags.vixenDeparted) state.flags.hagAnger = 0;
        msg = 'Hag/Vixen Departed set to ' + (state.flags.vixenDeparted ? 'YES (gone)' : 'NO (active, anger reset)') + '.';
        break;
      case 'toggle_vixen_unmasked':
        state.flags.vixen_unmasked = !state.flags.vixen_unmasked;
        msg = 'Vixen Unmasked set to ' + (state.flags.vixen_unmasked ? 'YES' : 'NO') + '.';
        break;
      case 'inc_hag_anger':
        state.flags.hagAnger = (Number(state.flags.hagAnger) || 0) + 1;
        if (state.flags.hagAnger >= 3) state.flags.vixenDeparted = true;
        msg = 'Hag/Vixen Anger raised to ' + state.flags.hagAnger + (state.flags.vixenDeparted ? ' (Departed!)' : '') + '.';
        break;
      case 'reset_hag_anger':
        state.flags.hagAnger = 0;
        state.flags.vixenDeparted = false;
        msg = 'Hag/Vixen Anger reset to 0 & Departed cleared.';
        break;
      case 'set_bastard_loyal':
        state.flags.bastard_loyal = true;
        state.flags.bastardDefected = false;
        state.flags.bastard_status = 'acknowledged';
        state.flags.bastardAnger = 0;
        msg = 'Bastard Son set to Acknowledged & Loyal (Anger 0).';
        break;
      case 'toggle_bastard_defected':
        state.flags.bastardDefected = !state.flags.bastardDefected;
        if (state.flags.bastardDefected) {
          state.flags.bastard_loyal = false;
          state.flags.bastard_status = 'defected';
        } else {
          state.flags.bastardAnger = 0;
          state.flags.bastard_status = state.flags.bastard_loyal ? 'acknowledged' : 'unknown';
        }
        msg = 'Bastard Son Defected set to ' + (state.flags.bastardDefected ? 'YES (enemy)' : 'NO (active)') + '.';
        break;
      case 'summon_vixen_reveal':
        state.flags.vixenDeparted = false;
        var vPet = KC.Scenarios.buildPetitionById(state, 'chain_hag_2_vixen_ally');
        if (vPet) {
          state.petitions.push(vPet);
          state.activePetitionIndex = state.petitions.length - 1;
          msg = 'Summoned Stage IV Hag -> Vixen Reveal petition to Throne Room!';
        }
        break;
      case 'summon_bastard':
        state.flags.bastardDefected = false;
        var bId = state.flags.bastard_loyal ? 'bastard_border_ambush' : (state.flags.chain_started_bastard_son ? 'chain_bastard_2' : 'chain_bastard_1');
        var bPet = KC.Scenarios.buildPetitionById(state, bId);
        if (bPet) {
          state.petitions.push(bPet);
          state.activePetitionIndex = state.petitions.length - 1;
          msg = 'Summoned Bastard Son petition (' + bId + ') to Throne Room!';
        }
        break;
      case 'summon_diplomat':
        var dId = state.provinces.some(function (p) { return p.owner !== 'player'; }) ? 'diplomat_border_ultimatum' : 'diplomat_papal_nuncio';
        var dPet = KC.Scenarios.buildPetitionById(state, dId);
        if (dPet) {
          state.petitions.push(dPet);
          state.activePetitionIndex = state.petitions.length - 1;
          msg = 'Summoned Diplomat petition to Throne Room!';
        }
        break;
    }

    checkEndConditions(state);
    KC.State.saveGame(state);
    emit('state', state);
    return msg;
  }

  function continueEndless() {
    var state = currentState;
    if (!state || String(state.status || '').indexOf('victory') !== 0) return false;
    state.status = 'playing';
    state.endlessMode = true;
    KC.State.addChronicle(state, 'milestone', 'Having claimed the crown, ' + state.config.rulerName + ' chose to rule on in Endless Chronicle mode.');
    KC.State.saveGame(state);
    emit('state', state);
    return true;
  }

  KC.Game = {
    getState: function () { return currentState; },
    subscribe: subscribe,
    startNewReign: startNewReign,
    resumeReign: resumeReign,
    loadImportedState: loadImportedState,
    continueEndless: continueEndless,
    getHouse: getHouse,
    getDiff: getDiff,
    getPlayerProvinces: getPlayerProvinces,
    isBorderingPlayer: isBorderingPlayer,
    getRecruitCost: getRecruitCost,
    getChurchCost: getChurchCost,
    choosePetition: choosePetition,
    allPetitionsResolved: allPetitionsResolved,
    setTaxRate: setTaxRate,
    toggleWinterBraziers: toggleWinterBraziers,
    getLockedCampaignTroops: getLockedCampaignTroops,
    getMaxBuilders: getMaxBuilders,
    setBuilderCount: setBuilderCount,
    recruitLevy: recruitLevy,
    actOnTile: actOnTile,
    startKeepUpgrade: startKeepUpgrade,
    undoLastCastleAction: undoLastCastleAction,
    computeBattleOdds: computeBattleOdds,
    mapDiplomacy: mapDiplomacy,
    mapIntrigue: mapIntrigue,
    invadeProvince: invadeProvince,
    papalAction: papalAction,
    takeLoan: takeLoan,
    repayLoan: repayLoan,
    marketBuy: marketBuy,
    startPracticeSiege: startPracticeSiege,
    resolveSiegeOrder: resolveSiegeOrder,
    dismissSiege: dismissSiege,
    endSeason: endSeason,
    applySecretCheat: applySecretCheat
  };
})(window);

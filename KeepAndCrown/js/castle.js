(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var GRID_SIZE = 10;

  var STRUCTURES = {
    wall: {
      id: 'wall',
      name: 'Curtain Wall',
      short: 'Wall',
      cost: { gold: 12, stone: 14, timber: 4 },
      work: 8,
      defense: 6,
      barrier: true,
      sound: 'stone',
      desc: 'Interlocking stone rampart (+6 Def).',
      tip: 'Form a closed loop around your Keep to earn a huge Enclosure Bonus (+45–110 Def), cut border raid losses by over half, and stop enemy rams from reaching your Keep during sieges!'
    },
    tower: {
      id: 'tower',
      name: 'Corner Tower',
      short: 'Tower',
      cost: { gold: 28, stone: 24, timber: 8 },
      work: 14,
      defense: 14,
      barrier: true,
      sound: 'stone',
      desc: 'Fortified archer bastion (+14 Def).',
      tip: 'Grants +6 flanking bonus for every adjacent Wall or Gatehouse. During sieges, Towers rain arrow volleys and boiling pitch onto nearby enemy columns!'
    },
    gatehouse: {
      id: 'gatehouse',
      name: 'Gatehouse',
      short: 'Gate',
      cost: { gold: 32, stone: 22, timber: 14 },
      work: 16,
      defense: 12,
      barrier: true,
      sound: 'stone',
      desc: 'Portcullis fortress gate (+12 Def).',
      tip: 'Counts as a sealed wall section AND unlocks bonus-damage "Sally Out" cavalry charges during a Siege without risking your ramparts.'
    },
    moat: {
      id: 'moat',
      name: 'Water Moat',
      short: 'Moat',
      cost: { gold: 18, stone: 4, timber: 6 },
      work: 10,
      defense: 2,
      barrier: false,
      sound: 'water',
      desc: 'Flooded defensive trench (+2 Def).',
      tip: 'Place directly OUTSIDE your walls or towers (+8 anti-sapper Def each). Slows enemy battering rams during sieges and reduces rubble damage.'
    },
    granary: {
      id: 'granary',
      name: 'Granary',
      short: 'Granary',
      cost: { gold: 24, stone: 8, timber: 18 },
      work: 12,
      defense: 1,
      barrier: false,
      sound: 'wood',
      desc: 'Dry grain storehouse (+16 Autumn Food).',
      tip: 'Cuts seasonal food spoilage by 18% each (up to 72%) and preserves extra harvest grain so your people survive harsh Winters.'
    },
    barracks: {
      id: 'barracks',
      name: 'Barracks',
      short: 'Barracks',
      cost: { gold: 30, stone: 14, timber: 18 },
      work: 14,
      defense: 4,
      barrier: false,
      sound: 'wood',
      desc: 'Garrison hall (+28 Manpower Cap).',
      tip: 'Raises your maximum Builders/Garrison cap by +28, adds +3 free levy growth per season, and boosts army battle morale by +5%.'
    }
  };

  var KEEP_UPGRADES = {
    2: {
      tier: 2,
      name: 'Fortified Donjon (Tier II)',
      cost: { gold: 130, stone: 85, timber: 45 },
      work: 36,
      defense: 55
    },
    3: {
      tier: 3,
      name: 'Royal Citadel Keep (Tier III)',
      cost: { gold: 250, stone: 145, timber: 80 },
      work: 58,
      defense: 95
    }
  };

  var CLEAR_RUBBLE_COST = { gold: 6, stone: 0, timber: 0 };

  function makeCell(type) {
    return {
      type: type || 'grass',
      underConstruction: false,
      workDone: 0,
      workRequired: 0,
      keepAnchor: false,
      keepTier: 0,
      targetTier: 0
    };
  }

  function createInitialGrid() {
    var grid = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      var row = [];
      for (var c = 0; c < GRID_SIZE; c++) {
        row.push(makeCell('grass'));
      }
      grid.push(row);
    }
    // 2x2 Central Keep at rows 4..5, cols 4..5
    for (var kr = 4; kr <= 5; kr++) {
      for (var kc = 4; kc <= 5; kc++) {
        grid[kr][kc] = {
          type: 'keep',
          underConstruction: false,
          workDone: 0,
          workRequired: 0,
          keepAnchor: (kr === 4 && kc === 4),
          keepTier: 1,
          targetTier: 1
        };
      }
    }
    // Starter Granary next to Keep at (6, 4)
    grid[6][4] = makeCell('granary');
    return grid;
  }

  function cloneGrid(grid) {
    return grid.map(function (row) {
      return row.map(function (cell) {
        return Object.assign({}, cell);
      });
    });
  }

  function inBounds(r, c) {
    return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
  }

  function isBarrier(cell) {
    if (!cell) return false;
    if (cell.type === 'keep') return true;
    if (cell.underConstruction) return false;
    return cell.type === 'wall' || cell.type === 'tower' || cell.type === 'gatehouse';
  }

  function isWallConnectable(cell) {
    if (!cell) return false;
    return cell.type === 'wall' || cell.type === 'tower' || cell.type === 'gatehouse' || cell.type === 'keep';
  }

  function getWallMask(grid, r, c) {
    var mask = 0;
    if (inBounds(r - 1, c) && isWallConnectable(grid[r - 1][c])) mask |= 1; // N
    if (inBounds(r, c + 1) && isWallConnectable(grid[r][c + 1])) mask |= 2; // E
    if (inBounds(r + 1, c) && isWallConnectable(grid[r + 1][c])) mask |= 4; // S
    if (inBounds(r, c - 1) && isWallConnectable(grid[r][c - 1])) mask |= 8; // W
    return mask;
  }

  function getKeepCell(grid) {
    return grid[4][4];
  }

  function analyze(grid) {
    var visited = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      visited.push(new Array(GRID_SIZE).fill(false));
    }

    // BFS flood-fill from all non-barrier border tiles
    var queue = [];
    for (var i = 0; i < GRID_SIZE; i++) {
      var edges = [
        [0, i], [GRID_SIZE - 1, i], [i, 0], [i, GRID_SIZE - 1]
      ];
      for (var e = 0; e < edges.length; e++) {
        var er = edges[e][0];
        var ec = edges[e][1];
        if (!visited[er][ec] && !isBarrier(grid[er][ec])) {
          visited[er][ec] = true;
          queue.push([er, ec]);
        }
      }
    }

    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var head = 0;
    while (head < queue.length) {
      var cur = queue[head++];
      for (var d = 0; d < 4; d++) {
        var nr = cur[0] + dirs[d][0];
        var nc = cur[1] + dirs[d][1];
        if (inBounds(nr, nc) && !visited[nr][nc] && !isBarrier(grid[nr][nc])) {
          visited[nr][nc] = true;
          queue.push([nr, nc]);
        }
      }
    }

    // Keep is enclosed if NO keep cell is orthogonally adjacent to an exterior-reachable tile
    var keepExposed = false;
    var keepCells = [[4, 4], [4, 5], [5, 4], [5, 5]];
    for (var k = 0; k < keepCells.length; k++) {
      var kr = keepCells[k][0];
      var kc = keepCells[k][1];
      for (var kd = 0; kd < 4; kd++) {
        var anr = kr + dirs[kd][0];
        var anc = kc + dirs[kd][1];
        if (inBounds(anr, anc) && visited[anr][anc]) {
          keepExposed = true;
        }
      }
    }
    var keepEnclosed = !keepExposed;

    var enclosedKeys = {};
    var breachKeys = {};
    var wallCount = 0;
    var towerCount = 0;
    var gateCount = 0;
    var moatCount = 0;
    var granaryCount = 0;
    var barracksCount = 0;
    var rubbleCount = 0;
    var constructionCount = 0;
    var baseDefense = 0;
    var flankingBonus = 0;
    var moatBonus = 0;

    var keepCell = getKeepCell(grid);
    var keepTier = keepCell ? keepCell.keepTier : 1;
    var keepBaseDef = keepTier === 3 ? 95 : (keepTier === 2 ? 55 : 28);
    baseDefense += keepBaseDef;

    if (keepCell && keepCell.underConstruction) {
      constructionCount++;
    }

    for (var r2 = 0; r2 < GRID_SIZE; r2++) {
      for (var c2 = 0; c2 < GRID_SIZE; c2++) {
        var cell = grid[r2][c2];
        var key = r2 + ',' + c2;
        if (!visited[r2][c2] && !isBarrier(cell)) {
          enclosedKeys[key] = true;
        }
        if (cell.type === 'keep') continue;

        if (cell.underConstruction) {
          constructionCount++;
          // Scaffolding beside a wall leaks exterior -> mark breach if exterior reached it
          if (visited[r2][c2]) {
            for (var sd = 0; sd < 4; sd++) {
              var sr = r2 + dirs[sd][0];
              var sc = c2 + dirs[sd][1];
              if (inBounds(sr, sc) && isBarrier(grid[sr][sc])) {
                breachKeys[key] = true;
                break;
              }
            }
          }
          continue;
        }

        if (cell.type === 'wall') {
          wallCount++;
          baseDefense += STRUCTURES.wall.defense;
        } else if (cell.type === 'tower') {
          towerCount++;
          baseDefense += STRUCTURES.tower.defense;
          // Overlapping missile fire for orthogonally adjacent walls or gates
          for (var td = 0; td < 4; td++) {
            var tr = r2 + dirs[td][0];
            var tc = c2 + dirs[td][1];
            if (inBounds(tr, tc) && !grid[tr][tc].underConstruction &&
                (grid[tr][tc].type === 'wall' || grid[tr][tc].type === 'gatehouse')) {
              flankingBonus += 6;
            }
          }
        } else if (cell.type === 'gatehouse') {
          gateCount++;
          baseDefense += STRUCTURES.gatehouse.defense;
        } else if (cell.type === 'moat') {
          moatCount++;
          baseDefense += STRUCTURES.moat.defense;
          // Exterior moat directly adjacent to wall/tower/gatehouse penalizes sappers & rams
          var adjFort = false;
          for (var md = 0; md < 4; md++) {
            var mr = r2 + dirs[md][0];
            var mc = c2 + dirs[md][1];
            if (inBounds(mr, mc) && isBarrier(grid[mr][mc]) && grid[mr][mc].type !== 'keep') {
              adjFort = true;
              break;
            }
          }
          if (adjFort && visited[r2][c2]) {
            moatBonus += 8;
          }
        } else if (cell.type === 'granary') {
          granaryCount++;
          baseDefense += STRUCTURES.granary.defense;
        } else if (cell.type === 'barracks') {
          barracksCount++;
          baseDefense += STRUCTURES.barracks.defense;
        } else if (cell.type === 'rubble') {
          rubbleCount++;
        }

        // Highlight potential wall gap leaks when keep is NOT enclosed yet and player has >= 3 walls
        if (!keepEnclosed && visited[r2][c2] && !isBarrier(cell)) {
          var adjWalls = 0;
          for (var gd = 0; gd < 4; gd++) {
            var gr = r2 + dirs[gd][0];
            var gc = c2 + dirs[gd][1];
            if (inBounds(gr, gc) && isBarrier(grid[gr][gc]) && grid[gr][gc].type !== 'keep') {
              adjWalls++;
            }
          }
          if (adjWalls >= 2) {
            breachKeys[key] = true;
          }
        }
      }
    }

    // Enclosure bonus scales with completed perimeter + keep tier
    var enclosedTileCount = Object.keys(enclosedKeys).length;
    var enclosureBonus = keepEnclosed
      ? Math.round(45 + Math.min(55, (wallCount + towerCount + gateCount) * 2.2) + keepTier * 10)
      : 0;

    // Gatehouse bonus when part of fortifications
    var hasGatehouse = gateCount > 0;
    var gateSallyReady = hasGatehouse && (wallCount + towerCount >= 4);

    // Penalty if Keep is NOT enclosed and rubble sits near keep
    var totalDefense = baseDefense + enclosureBonus + flankingBonus + moatBonus;
    var spoilageReduction = Math.min(0.72, granaryCount * 0.18);
    var manpowerCap = 70 + keepTier * 20 + barracksCount * 28;
    var barracksMoraleBonus = Math.min(0.25, barracksCount * 0.05);

    return {
      keepTier: keepTier,
      keepUpgrading: !!(keepCell && keepCell.underConstruction),
      keepEnclosed: keepEnclosed,
      enclosedTileCount: enclosedTileCount,
      enclosedKeys: enclosedKeys,
      breachKeys: breachKeys,
      wallCount: wallCount,
      towerCount: towerCount,
      gateCount: gateCount,
      moatCount: moatCount,
      granaryCount: granaryCount,
      barracksCount: barracksCount,
      rubbleCount: rubbleCount,
      constructionCount: constructionCount,
      baseDefense: baseDefense,
      enclosureBonus: enclosureBonus,
      flankingBonus: flankingBonus,
      moatBonus: moatBonus,
      hasGatehouse: hasGatehouse,
      gateSallyReady: gateSallyReady,
      totalDefense: totalDefense,
      spoilageReduction: spoilageReduction,
      manpowerCap: manpowerCap,
      barracksMoraleBonus: barracksMoraleBonus,
      visited: visited
    };
  }

  function canAfford(resources, cost) {
    return (resources.gold >= (cost.gold || 0)) &&
           (resources.stone >= (cost.stone || 0)) &&
           (resources.timber >= (cost.timber || 0));
  }

  function getPlacementPreview(state, tool, r, c) {
    if (!inBounds(r, c)) {
      return { valid: false, reason: 'Out of bounds.' };
    }
    var cell = state.castle.grid[r][c];
    var currentAnalysis = analyze(state.castle.grid);

    if (tool === 'demolish') {
      if (cell.type === 'keep') return { valid: false, reason: 'The Central Keep cannot be demolished.' };
      if (cell.type === 'grass') return { valid: false, reason: 'Nothing to clear here.' };
      if (cell.type === 'rubble') {
        var affordableClear = canAfford(state.resources, CLEAR_RUBBLE_COST);
        return {
          valid: affordableClear,
          action: 'clear',
          label: 'Clear Rubble',
          cost: CLEAR_RUBBLE_COST,
          refund: null,
          reason: affordableClear ? 'Clear siege rubble to build here again.' : 'Need 6 Gold to clear rubble.',
          deltaDefense: 0,
          wouldEnclose: currentAnalysis.keepEnclosed
        };
      }
      var def = STRUCTURES[cell.type];
      var refund = def ? {
        gold: 0,
        stone: Math.floor((def.cost.stone || 0) * 0.5),
        timber: Math.floor((def.cost.timber || 0) * 0.5)
      } : { gold: 0, stone: 0, timber: 0 };
      var simDem = cloneGrid(state.castle.grid);
      simDem[r][c] = makeCell('grass');
      var afterDem = analyze(simDem);
      return {
        valid: true,
        action: 'demolish',
        label: 'Salvage ' + (def ? def.name : cell.type),
        cost: { gold: 0, stone: 0, timber: 0 },
        refund: refund,
        reason: 'Recover 50% Stone & Timber.',
        deltaDefense: afterDem.totalDefense - currentAnalysis.totalDefense,
        wouldEnclose: afterDem.keepEnclosed
      };
    }

    if (tool === 'upgrade_keep') {
      var kc = getKeepCell(state.castle.grid);
      if (kc.underConstruction) return { valid: false, reason: 'Keep upgrade is already underway.' };
      if (kc.keepTier >= 3) return { valid: false, reason: 'Keep is already a Tier III Royal Citadel.' };
      var nextUp = KEEP_UPGRADES[kc.keepTier + 1];
      var okUp = canAfford(state.resources, nextUp.cost);
      var simUp = cloneGrid(state.castle.grid);
      for (var ur = 4; ur <= 5; ur++) {
        for (var uc = 4; uc <= 5; uc++) {
          simUp[ur][uc].keepTier = nextUp.tier;
        }
      }
      var afterUp = analyze(simUp);
      return {
        valid: okUp,
        action: 'upgrade_keep',
        label: nextUp.name,
        cost: nextUp.cost,
        work: nextUp.work,
        reason: okUp ? 'Begin masonry upgrade on Central Keep.' : 'Insufficient Gold, Stone, or Timber.',
        deltaDefense: afterUp.totalDefense - currentAnalysis.totalDefense,
        wouldEnclose: afterUp.keepEnclosed
      };
    }

    var spec = STRUCTURES[tool];
    if (!spec) return { valid: false, reason: 'Select a build tool.' };
    if (cell.type !== 'grass') {
      return { valid: false, reason: cell.type === 'rubble' ? 'Clear rubble first using Salvage/Clear.' : 'Tile is already occupied.' };
    }

    var affordable = canAfford(state.resources, spec.cost);
    // Simulate completed structure to show projected defense impact
    var sim = cloneGrid(state.castle.grid);
    sim[r][c] = makeCell(tool);
    var projected = analyze(sim);
    return {
      valid: affordable,
      action: 'build',
      label: spec.name,
      cost: spec.cost,
      work: spec.work,
      reason: affordable
        ? (projected.keepEnclosed && !currentAnalysis.keepEnclosed
            ? 'Completing this seals your Keep enclosure!'
            : 'Starts as scaffolding; builders complete it over seasons.')
        : 'Insufficient Gold, Stone, or Timber.',
      deltaDefense: projected.totalDefense - currentAnalysis.totalDefense,
      wouldEnclose: projected.keepEnclosed
    };
  }

  function advanceConstruction(state, builderPower) {
    var grid = state.castle.grid;
    var completed = [];
    var remaining = builderPower;
    if (remaining <= 0) return { completed: completed, workApplied: 0 };

    // Collect all active construction cells (anchor only for keep)
    var jobs = [];
    var kc = getKeepCell(grid);
    if (kc && kc.underConstruction) {
      jobs.push({ r: 4, c: 4, cell: kc, isKeep: true });
    }
    for (var r = 0; r < GRID_SIZE; r++) {
      for (var c = 0; c < GRID_SIZE; c++) {
        var cell = grid[r][c];
        if (cell.type !== 'keep' && cell.underConstruction) {
          jobs.push({ r: r, c: c, cell: cell, isKeep: false });
        }
      }
    }

    var applied = 0;
    for (var j = 0; j < jobs.length && remaining > 0; j++) {
      var job = jobs[j];
      var need = Math.max(0, job.cell.workRequired - job.cell.workDone);
      var spend = Math.min(remaining, need);
      job.cell.workDone += spend;
      remaining -= spend;
      applied += spend;
      if (job.cell.workDone >= job.cell.workRequired) {
        job.cell.underConstruction = false;
        job.cell.workDone = job.cell.workRequired;
        if (job.isKeep) {
          var newTier = job.cell.targetTier || (job.cell.keepTier + 1);
          for (var kr = 4; kr <= 5; kr++) {
            for (var kcol = 4; kcol <= 5; kcol++) {
              grid[kr][kcol].keepTier = newTier;
              grid[kr][kcol].underConstruction = false;
            }
          }
          completed.push('Central Keep (Tier ' + newTier + ')');
        } else {
          var st = STRUCTURES[job.cell.type];
          completed.push(st ? st.name : job.cell.type);
        }
      }
    }

    return { completed: completed, workApplied: Math.round(applied) };
  }

  function instantFinishAll(state) {
    var grid = state.castle.grid;
    var count = 0;
    var kc = getKeepCell(grid);
    if (kc && kc.underConstruction) {
      var nt = kc.targetTier || Math.min(3, kc.keepTier + 1);
      for (var kr = 4; kr <= 5; kr++) {
        for (var kcol = 4; kcol <= 5; kcol++) {
          grid[kr][kcol].keepTier = nt;
          grid[kr][kcol].underConstruction = false;
          grid[kr][kcol].workDone = grid[kr][kcol].workRequired;
        }
      }
      count++;
    }
    for (var r = 0; r < GRID_SIZE; r++) {
      for (var c = 0; c < GRID_SIZE; c++) {
        var cell = grid[r][c];
        if (cell.type !== 'keep' && cell.underConstruction) {
          cell.underConstruction = false;
          cell.workDone = cell.workRequired;
          count++;
        }
      }
    }
    return count;
  }

  function setKeepTier(state, tier) {
    var grid = state.castle.grid;
    for (var kr = 4; kr <= 5; kr++) {
      for (var kcol = 4; kcol <= 5; kcol++) {
        grid[kr][kcol].keepTier = tier;
        grid[kr][kcol].targetTier = tier;
        grid[kr][kcol].underConstruction = false;
      }
    }
  }

  function applySiegeDamage(grid, count, rng, preferredTiles) {
    var candidates = [];
    if (preferredTiles && preferredTiles.length) {
      preferredTiles.forEach(function (pt) {
        if (inBounds(pt.r, pt.c)) {
          var cell = grid[pt.r][pt.c];
          if (cell && cell.type !== 'keep' && cell.type !== 'grass' && cell.type !== 'moat' && cell.type !== 'rubble') {
            candidates.push({ r: pt.r, c: pt.c, prio: 4 });
          }
        }
      });
    }
    for (var r = 0; r < GRID_SIZE; r++) {
      for (var c = 0; c < GRID_SIZE; c++) {
        var cell = grid[r][c];
        if (cell.type === 'wall' || cell.type === 'tower' || cell.type === 'gatehouse' ||
            cell.type === 'granary' || cell.type === 'barracks') {
          candidates.push({ r: r, c: c, prio: (cell.type === 'wall' || cell.type === 'gatehouse') ? 2 : 1 });
        }
      }
    }
    if (!candidates.length || count <= 0) return 0;
    var shuffled = rng ? rng.shuffle(candidates) : candidates;
    shuffled.sort(function (a, b) { return b.prio - a.prio; });
    var damaged = 0;
    var seen = {};
    for (var i = 0; i < shuffled.length && damaged < count; i++) {
      var target = shuffled[i];
      var key = target.r + ',' + target.c;
      if (seen[key]) continue;
      seen[key] = true;
      grid[target.r][target.c] = makeCell('rubble');
      damaged++;
    }
    return damaged;
  }

  // Weighted BFS pathfinder so enemy columns march along the player's actual 10x10 Castle layout
  function findAssaultPath(grid, startR, startC) {
    var dist = [];
    var prev = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      dist.push(new Array(GRID_SIZE).fill(9999));
      prev.push(new Array(GRID_SIZE).fill(null));
    }
    dist[startR][startC] = 0;
    var open = [{ r: startR, c: startC, d: 0 }];
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var endCell = null;

    while (open.length) {
      open.sort(function (a, b) { return a.d - b.d; });
      var cur = open.shift();
      if (cur.d > dist[cur.r][cur.c]) continue;
      if (grid[cur.r][cur.c].type === 'keep') {
        endCell = { r: cur.r, c: cur.c };
        break;
      }
      for (var i = 0; i < 4; i++) {
        var nr = cur.r + dirs[i][0];
        var nc = cur.c + dirs[i][1];
        if (!inBounds(nr, nc)) continue;
        var cell = grid[nr][nc];
        var stepCost = 1;
        if (cell.type === 'keep') stepCost = 1;
        else if (!cell.underConstruction && cell.type === 'wall') stepCost = 10;
        else if (!cell.underConstruction && cell.type === 'gatehouse') stepCost = 9;
        else if (!cell.underConstruction && cell.type === 'tower') stepCost = 15;
        else if (!cell.underConstruction && cell.type === 'moat') stepCost = 4;
        var nd = cur.d + stepCost;
        if (nd < dist[nr][nc]) {
          dist[nr][nc] = nd;
          prev[nr][nc] = { r: cur.r, c: cur.c };
          open.push({ r: nr, c: nc, d: nd });
        }
      }
    }

    var path = [];
    var node = endCell || { r: 4, c: 4 };
    while (node) {
      path.unshift(node);
      node = prev[node.r][node.c];
    }
    return path;
  }

  function computeSiegePlan(grid, isCrusade) {
    var spawns = isCrusade
      ? [{ r: 0, c: 4, name: 'Northern Ram' }, { r: 5, c: 9, name: 'Eastern Column' }, { r: 9, c: 4, name: 'Southern Host' }]
      : [{ r: 0, c: 5, name: 'Vanguard Ram' }, { r: 4, c: 0, name: 'Flank Raiders' }];

    var columns = spawns.map(function (sp) {
      var fullPath = findAssaultPath(grid, sp.r, sp.c);
      var blockedAt = null;
      var crossedMoat = false;
      for (var i = 0; i < fullPath.length; i++) {
        var pt = fullPath[i];
        var cell = grid[pt.r][pt.c];
        if (cell.type === 'moat' && !cell.underConstruction) crossedMoat = true;
        if (!blockedAt && isBarrier(cell) && cell.type !== 'keep') {
          blockedAt = { r: pt.r, c: pt.c, type: cell.type, pathIndex: i };
        }
      }
      return {
        name: sp.name,
        path: fullPath,
        blockedAt: blockedAt,
        crossedMoat: crossedMoat
      };
    });

    // Identify towers within range (<=2 tiles) of any enemy path and gatehouses
    var activeTowers = [];
    var activeGates = [];
    var activeMoats = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      for (var c = 0; c < GRID_SIZE; c++) {
        var cell = grid[r][c];
        if (cell.underConstruction) continue;
        if (cell.type === 'tower') activeTowers.push({ r: r, c: c });
        else if (cell.type === 'gatehouse') activeGates.push({ r: r, c: c });
        else if (cell.type === 'moat') activeMoats.push({ r: r, c: c });
      }
    }

    var contactTiles = columns.filter(function (col) { return !!col.blockedAt; }).map(function (col) { return col.blockedAt; });
    var exposedColumns = columns.filter(function (col) { return !col.blockedAt; }).length;

    return {
      columns: columns,
      contactTiles: contactTiles,
      exposedColumns: exposedColumns,
      activeTowers: activeTowers,
      activeGates: activeGates,
      activeMoats: activeMoats
    };
  }

  // Procedurally builds a 10x10 rival fortress matching a province's garrison & specialization
  function buildRivalCastleGrid(garrison, spec) {
    var grid = createInitialGrid();
    var g = Number(garrison) || 35;
    var keepTier = g >= 74 ? 3 : (g >= 48 ? 2 : 1);
    for (var kr = 4; kr <= 5; kr++) {
      for (var kc = 4; kc <= 5; kc++) {
        grid[kr][kc].keepTier = keepTier;
        grid[kr][kc].targetTier = keepTier;
      }
    }

    // Clear initial granary so we can lay out rival courtyard cleanly
    grid[6][4] = makeCell('grass');

    // Outer curtain wall ring at rows/cols 2..7
    var ring = [2, 7];
    for (var c = 2; c <= 7; c++) {
      grid[2][c] = makeCell('wall');
      grid[7][c] = makeCell('wall');
    }
    for (var r = 3; r <= 6; r++) {
      grid[r][2] = makeCell('wall');
      grid[r][7] = makeCell('wall');
    }

    // Gatehouses on Northern & Western faces (facing player assault columns)
    grid[2][5] = makeCell('gatehouse');
    if (g >= 42) grid[4][2] = makeCell('gatehouse');

    // Corner towers based on garrison & stone/iron wealth
    grid[2][2] = makeCell('tower');
    grid[2][7] = makeCell('tower');
    if (g >= 40 || spec === 'quarry' || spec === 'iron') {
      grid[7][2] = makeCell('tower');
      grid[7][7] = makeCell('tower');
    }

    // Exterior moat along approaches for stronger or river/port strongholds
    if (g >= 56 || spec === 'port' || spec === 'farmland') {
      for (var mc = 2; mc <= 7; mc++) {
        if (mc !== 5) grid[1][mc] = makeCell('moat');
      }
    }
    if (g >= 68 || spec === 'quarry') {
      for (var mr = 2; mr <= 7; mr++) {
        if (mr !== 4) grid[mr][1] = makeCell('moat');
      }
    }

    // Courtyard buildings reflecting specialization
    grid[3][3] = makeCell((spec === 'iron' || spec === 'quarry') ? 'barracks' : 'granary');
    grid[6][6] = makeCell((spec === 'farmland' || spec === 'abbey') ? 'granary' : 'barracks');
    if (g >= 52) {
      grid[6][3] = makeCell('barracks');
    }

    return grid;
  }

  KC.Castle = {
    GRID_SIZE: GRID_SIZE,
    STRUCTURES: STRUCTURES,
    KEEP_UPGRADES: KEEP_UPGRADES,
    CLEAR_RUBBLE_COST: CLEAR_RUBBLE_COST,
    createInitialGrid: createInitialGrid,
    cloneGrid: cloneGrid,
    getWallMask: getWallMask,
    getKeepCell: getKeepCell,
    analyze: analyze,
    canAfford: canAfford,
    getPlacementPreview: getPlacementPreview,
    advanceConstruction: advanceConstruction,
    instantFinishAll: instantFinishAll,
    setKeepTier: setKeepTier,
    applySiegeDamage: applySiegeDamage,
    computeSiegePlan: computeSiegePlan,
    buildRivalCastleGrid: buildRivalCastleGrid
  };
})(window);

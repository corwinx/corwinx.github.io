(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var activeTab = 'court';
  var selectedTool = 'wall';
  var selectedProvinceId = 1;
  var invasionCommitPct = 75;
  var newReignHouse = 'stone';
  var newReignDiff = 'lord';

  // Battle report multi-beat state
  var battleReportState = null;
  var pendingGameOver = null;

  // Currently displayed immediate petition outcome index (-1 when viewing active petition)
  var outcomePetitionIndex = -1;

  // Desktop vs Mobile / Touch detection (hides keyboard shortcuts on touch/mobile)
  var isTouchDevice = false;
  function syncTouchClass() {
    var coarse = !!(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
    var narrow = global.innerWidth <= 820;
    var touchCapable = ('ontouchstart' in global) || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);
    isTouchDevice = coarse || (touchCapable && narrow) || global.innerWidth <= 640;
    if (document.body) {
      document.body.classList.toggle('is-touch', isTouchDevice);
    }
  }
  function kbd(str) {
    return isTouchDevice ? '' : str;
  }

  // Secret access trackers
  var keyBuffer = '';
  var SECRET_WORDS = ['gold', 'quicksilver'];
  var crownTapCount = 0;
  var crownTapStartTs = 0;

  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showNoticeToast(msg, isPositive) {
    var layer = $('delta-layer');
    if (!layer || !msg) return;
    var el = document.createElement('div');
    el.className = 'delta-toast ' + (isPositive ? 'pos' : 'neg');
    el.textContent = msg;
    layer.appendChild(el);
    global.setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2200);
  }

  function pulseHudChip(targetEl, isPos) {
    if (!targetEl) return;
    var cls = isPos ? 'hud-chip-pulse-pos' : 'hud-chip-pulse-neg';
    targetEl.classList.remove('hud-chip-pulse-pos', 'hud-chip-pulse-neg');
    void targetEl.offsetWidth;
    targetEl.classList.add(cls);
    global.setTimeout(function () {
      targetEl.classList.remove(cls);
    }, 520);
  }

  function showToastDeltas(deltas) {
    var layer = $('delta-layer');
    if (!layer || !deltas) return;
    var labels = {
      gold: 'Gold', food: 'Food', stone: 'Stone', timber: 'Timber',
      manpower: 'Manpower', morale: 'Morale', loyalty: 'Loyalty',
      favor: 'Pope', masonryBoost: 'Masonry'
    };
    var keys = Object.keys(deltas).filter(function (k) { return deltas[k] && labels[k]; });
    var reduce = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // Spawn origin near active petition card (or viewport upper-center)
    var card = $('active-petition-card');
    var baseX = global.innerWidth * 0.5;
    var baseY = Math.min(global.innerHeight * 0.44, 340);
    if (card) {
      var cr = card.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) {
        baseX = cr.left + cr.width * 0.5;
        baseY = cr.top + Math.min(cr.height * 0.4, 140);
      }
    }

    keys.forEach(function (k, idx) {
      var val = deltas[k];
      var isPos = val > 0;
      var text = (isPos ? '+' : '') + val + ' ' + labels[k];
      var targetChip = document.querySelector('[data-hud-target="' + k + '"]');
      var rect = targetChip ? targetChip.getBoundingClientRect() : null;

      if (targetChip && rect && rect.width > 0 && rect.height > 0 && !reduce) {
        var el = document.createElement('div');
        el.className = 'delta-fly ' + (isPos ? 'pos' : 'neg');
        el.textContent = text;
        var spread = (idx - (keys.length - 1) / 2);
        var startX = Math.max(70, Math.min(global.innerWidth - 70, baseX + spread * 96));
        var startY = Math.max(96, baseY + (idx % 2) * 28);
        var endX = rect.left + rect.width * 0.5;
        var endY = rect.top + rect.height * 0.5;

        el.style.left = startX + 'px';
        el.style.top = startY + 'px';
        document.body.appendChild(el);

        global.setTimeout(function () {
          el.style.transform = 'translate(-50%, -50%) translate3d(' + Math.round(endX - startX) + 'px, ' + Math.round(endY - startY) + 'px, 0) scale(0.84)';
          el.style.opacity = '0.96';
        }, 30 + idx * 110);

        global.setTimeout(function () {
          pulseHudChip(targetChip, isPos);
          el.style.opacity = '0';
        }, 790 + idx * 70);

        global.setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 1050 + idx * 70);
      } else {
        if (targetChip) pulseHudChip(targetChip, isPos);
        var fallback = document.createElement('div');
        fallback.className = 'delta-toast ' + (isPos ? 'pos' : 'neg');
        fallback.textContent = text;
        layer.appendChild(fallback);
        global.setTimeout(function () {
          if (fallback.parentNode) fallback.parentNode.removeChild(fallback);
        }, 1600);
      }
    });
  }

  function openModal(modalId) {
    var backdrop = $('modal-backdrop');
    backdrop.classList.remove('hidden');
    var cards = backdrop.querySelectorAll('.modal-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.add('hidden');
    }
    var target = $(modalId);
    if (target) target.classList.remove('hidden');
  }

  function openPortraitModal(src, name, role) {
    var img = $('portrait-modal-img');
    var nameEl = $('portrait-modal-name');
    var roleEl = $('portrait-modal-role');
    if (img) {
      img.src = src;
      img.alt = name || 'Portrait';
    }
    if (nameEl) nameEl.textContent = name || 'Petitioner';
    if (roleEl) roleEl.textContent = role || '';
    KC.Audio.play('parchment');
    openModal('modal-portrait');
  }

  function closeModals() {
    var state = KC.Game.getState();
    // Do not allow Esc to dismiss an unresolved real siege (drills can always be closed)
    if (state && state.activeSiege && !state.activeSiege.resolved && !state.activeSiege.isDrill) return;
    if (state && state.activeSiege && state.activeSiege.isDrill) {
      KC.Game.dismissSiege();
    }
    stopSiegeCanvas();
    var wasBattleOpen = $('modal-battle') && !$('modal-battle').classList.contains('hidden');
    var backdrop = $('modal-backdrop');
    backdrop.classList.add('hidden');
    var cards = backdrop.querySelectorAll('.modal-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.add('hidden');
    }
    if (wasBattleOpen) {
      battleReportState = null;
      var queued = pendingGameOver || (state && state.status !== 'playing' && state.endResult ? state.endResult : null);
      if (queued) {
        pendingGameOver = null;
        showGameOverModal(queued);
      }
    }
  }

  function isModalOpen() {
    return !$('modal-backdrop').classList.contains('hidden');
  }

  function syncTabDom(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'tab-' + tabName);
    });
    document.querySelectorAll('.tab-btn, .mnav-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
    });
  }

  function switchTab(tabName) {
    if (['court', 'castle', 'map', 'log'].indexOf(tabName) === -1) return;
    stopRevealFx();
    KC.Audio.play('parchment');
    syncTabDom(tabName);
    renderAll();
  }

  function resetUiForReign() {
    typedKey = null; stopTypewriter(); stopRevealFx(); stopSiegeCanvas();
    outcomePetitionIndex = -1;
    pendingGameOver = null;
    selectedTool = 'wall';
    selectedProvinceId = 1;
    invasionCommitPct = 75;
    battleReportState = null;
    syncTabDom('court');
    if ($('castle-preview-bar')) {
      $('castle-preview-bar').textContent = 'Select a structure from the build palette to see what it does, then select any grass tile to build.';
    }
    var state = KC.Game.getState();
    if (state) {
      renderHud(state);
      renderCourt(state);
      renderCastle(state);
      renderMap(state);
      renderChroniclesTab(state);
    }
  }

  // ================= TITLE SCREEN & NEW REIGN MODAL =================
  function updateTitleScreen() {
    var hasSave = KC.State.hasValidSave();
    var btnCont = $('btn-continue');
    if (btnCont) btnCont.disabled = !hasSave;
  }

  function showTitleScreen() {
    updateTitleScreen();
    $('title-screen').classList.remove('hidden');
    $('game-shell').classList.add('hidden');
    closeModals();
  }

  function showGameShell() {
    $('title-screen').classList.add('hidden');
    $('game-shell').classList.remove('hidden');
    resetUiForReign();
    var st = KC.Game.getState();
    if (st && st.status !== 'playing' && st.endResult) {
      showGameOverModal(st.endResult);
    }
  }

  function openNewReignModal() {
    KC.Audio.unlock();
    KC.Audio.play('parchment');
    $('input-seed').value = KC.RNG.randomSeedCode();
    renderNewReignOptions();
    openModal('modal-new-reign');
  }

  function renderNewReignOptions() {
    var hGrid = $('house-grid');
    hGrid.innerHTML = Object.keys(KC.WorldData.HOUSES).map(function (id) {
      var h = KC.WorldData.HOUSES[id];
      return '<button type="button" class="select-card ' + (newReignHouse === id ? 'active' : '') + '" data-house="' + id + '">' +
        '<strong>' + esc(h.name) + '</strong>' +
        '<small>' + esc(h.perkText) + '</small>' +
      '</button>';
    }).join('');
    hGrid.querySelectorAll('[data-house]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        newReignHouse = btn.getAttribute('data-house');
        KC.Audio.play('click');
        renderNewReignOptions();
      });
    });

    var dGrid = $('difficulty-grid');
    dGrid.innerHTML = Object.keys(KC.WorldData.DIFFICULTIES).map(function (id) {
      var d = KC.WorldData.DIFFICULTIES[id];
      return '<button type="button" class="select-card ' + (newReignDiff === id ? 'active' : '') + '" data-diff="' + id + '">' +
        '<strong>' + esc(d.name) + '</strong>' +
        '<small>' + esc(d.desc) + '</small>' +
      '</button>';
    }).join('');
    dGrid.querySelectorAll('[data-diff]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        newReignDiff = btn.getAttribute('data-diff');
        KC.Audio.play('click');
        renderNewReignOptions();
      });
    });
  }

  // ================= MAIN HUD & SIDEBAR =================
  function renderHud(state) {
    var house = KC.Game.getHouse(state);
    var seasonName = KC.WorldData.SEASONS[state.seasonIndex];
    var playerProvs = KC.Game.getPlayerProvinces(state).length;
    var analysis = KC.Castle.analyze(state.castle.grid);

    $('hud-ruler').textContent = state.config.rulerName;
    $('hud-house').textContent = house.name;
    $('hud-date').textContent = seasonName + ' ' + state.year;
    $('hud-provinces').textContent = playerProvs + '/7 Prov';

    var crisisPill = $('hud-papal-flag');
    if (state.papal.excommunicated) {
      crisisPill.classList.remove('hidden');
      crisisPill.textContent = state.papal.crusadeEta > 0
        ? 'EXCOMM · CRUSADE IN ' + state.papal.crusadeEta
        : 'EXCOMMUNICATED';
      crisisPill.title = 'EXCOMMUNICATED: -4 Loyalty & -3 Morale per season, rivals turn hostile, and a Papal Crusade marches on your castle. Click for details or Beg Absolution on the Realm Map.';
      crisisPill.style.cursor = 'pointer';
    } else if (state.papal.warned) {
      crisisPill.classList.remove('hidden');
      crisisPill.textContent = 'PAPAL WARNING';
      crisisPill.title = 'PAPAL WARNING (Favor < 30): Below 15 triggers Excommunication (-4 Loyalty/-3 Morale/season & Papal Crusade). Click for details.';
      crisisPill.style.cursor = 'pointer';
    } else {
      crisisPill.classList.add('hidden');
    }

    $('res-gold').textContent = state.resources.gold;
    $('res-food').textContent = state.resources.food;
    $('res-stone').textContent = state.resources.stone;
    $('res-timber').textContent = state.resources.timber;
    $('res-men').textContent = state.manpower.builders + '/' + state.manpower.garrison;

    $('bar-morale').style.width = state.meters.morale + '%';
    $('val-morale').textContent = state.meters.morale;
    $('bar-loyalty').style.width = state.meters.loyalty + '%';
    $('val-loyalty').textContent = state.meters.loyalty;
    $('bar-favor').style.width = state.meters.favor + '%';
    $('val-favor').textContent = state.meters.favor;

    var unresolved = state.petitions.filter(function (p) { return !p.resolved; }).length;
    $('badge-court').textContent = unresolved;
    $('badge-court').style.display = unresolved > 0 ? 'inline-block' : 'none';
    $('mbadge-court').textContent = unresolved;
    $('mbadge-court').style.display = unresolved > 0 ? 'inline-block' : 'none';
    $('badge-castle').textContent = 'Def ' + analysis.totalDefense;
    $('badge-map').textContent = state.turnActions.mapUsed ? 'Done' : 'Ready';

    var endBtn = $('btn-end-season');
    if (state.status !== 'playing') {
      endBtn.disabled = false;
      endBtn.classList.add('ready');
      endBtn.textContent = 'View Verdict';
      endBtn.title = 'View your reign’s final coronation or verdict';
    } else {
      var ready = unresolved === 0 && !state.activeSiege;
      endBtn.disabled = !ready;
      endBtn.classList.toggle('ready', ready);
      endBtn.textContent = 'End Season';
      endBtn.title = ready ? 'Advance to next season' : 'Resolve all Throne Room petitions first';
    }

    $('btn-mute').textContent = KC.Audio.isMuted() ? '🔇' : '🔊';
    $('btn-hearth').classList.toggle('active', KC.Audio.isHearthOn());

    // Victory tracker in sidebar
    var vt = $('victory-tracker');
    if (vt) {
      var rivals = state.provinces.filter(function (p) { return p.owner !== 'player'; });
      var friendlyRivals = rivals.filter(function (p) { return p.relation > 50; }).length;
      var dipDone = rivals.length >= 1 && friendlyRivals === rivals.length && state.meters.favor >= 70 && !state.papal.excommunicated && analysis.keepTier >= 2;
      vt.innerHTML =
        '<div class="v-row ' + (playerProvs >= 5 ? 'done' : '') + '"><span>Provinces Held</span><strong>' + playerProvs + ' / 5</strong></div>' +
        '<div class="v-row ' + (analysis.keepTier >= 3 ? 'done' : '') + '"><span>Central Keep Tier</span><strong>Tier ' + analysis.keepTier + ' / 3</strong></div>' +
        '<div class="v-row ' + (state.meters.favor >= 70 && !state.papal.excommunicated ? 'done' : '') + '"><span>Anointed Path (Pope)</span><strong>' + state.meters.favor + ' / 70</strong></div>' +
        '<div class="v-row ' + (dipDone ? 'done' : '') + '" title="All remaining rivals > 50 Relations, Keep Tier II+, and Papal Favor >= 70"><span>Diplomatic (&gt;50 Rel)</span><strong>' + (rivals.length ? (friendlyRivals + ' / ' + rivals.length + ' Rivals') : 'No Rivals') + '</strong></div>' +
        '<div class="v-row ' + (state.papal.crusadeDefeated ? 'done' : '') + '"><span>Usurper Path (Crusade)</span><strong>' + (state.papal.crusadeDefeated ? 'Defeated' : (state.papal.excommunicated ? 'Active' : 'Dormant')) + '</strong></div>' +
        (state.debt.principal > 0 ? '<div class="v-row" style="color:#f5a38e"><span>Crown Debt</span><strong>' + state.debt.principal + 'g</strong></div>' : '');
    }

    var sideChron = $('sidebar-chronicle');
    if (sideChron) {
      sideChron.innerHTML = state.chronicle.slice(0, 14).map(renderChronicleItem).join('');
    }
  }

  function renderChronicleItem(entry) {
    return '<li class="chron-item type-' + esc(entry.type) + '">' +
      '<span class="chron-date">[' + esc(entry.season.slice(0, 3)) + ' ' + entry.year + ']</span>' +
      esc(entry.text) +
    '</li>';
  }

  // ================= TAB 1: THRONE ROOM =================
  function renderCourt(state) {
    var stage = $('throne-stage');
    var seasonKey = KC.WorldData.SEASONS[state.seasonIndex].toLowerCase();
    stage.className = 'throne-stage season-' + seasonKey + ((state.papal.excommunicated || state.activeSiege) ? ' crisis-flicker' : '');

    var seasonHints = {
      spring: 'Spring — Normal Masonry & Campaign Season',
      summer: 'Summer — Peak Trade, Tournaments & Campaigns',
      autumn: 'Autumn — Harvest Collected; Stockpile Grain for Frost',
      winter: 'Winter — Mortar Freezes & Extra Grain Burned'
    };
    $('season-banner').textContent = seasonHints[seasonKey] || '';

    // Petition pips
    var pipsHtml = state.petitions.map(function (p, idx) {
      var isActive = outcomePetitionIndex >= 0 ? (idx === outcomePetitionIndex) : (idx === state.activePetitionIndex);
      var cls = 'pip-btn' + (isActive ? ' active' : '') + (p.resolved ? ' done' : '');
      return '<button type="button" class="' + cls + '" data-pip="' + idx + '">' +
        'Petition ' + (idx + 1) + (p.resolved ? ' ✓' : '') +
      '</button>';
    }).join('');
    $('petition-pips').innerHTML = pipsHtml;
    $('petition-pips').querySelectorAll('[data-pip]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-pip'));
        outcomePetitionIndex = -1;
        state.activePetitionIndex = idx;
        KC.Audio.play('parchment');
        renderCourt(state);
      });
    });

    var allDone = KC.Game.allPetitionsResolved(state);
    var outcomePet = (outcomePetitionIndex >= 0 && state.petitions[outcomePetitionIndex] && state.petitions[outcomePetitionIndex].resolved)
      ? state.petitions[outcomePetitionIndex]
      : null;
    if (!outcomePet) outcomePetitionIndex = -1;

    var pet = state.petitions[state.activePetitionIndex] || state.petitions[0];
    var content = $('court-content');
    var excommNotice = state.papal.excommunicated
      ? '<div class="warning-box" style="margin:0 0 0.65rem;background:rgba(130,22,26,0.92);color:#ffebd2;border-left-color:#f0cf72;">' +
          '<strong>✝ EXCOMMUNICATED BY THE POPE:</strong> You lose <strong>-4 Noble Loyalty</strong> &amp; <strong>-3 Peasant Morale</strong> every season, rivals grow hostile, and ' +
          (state.papal.crusadeDefeated
            ? 'the Papal Crusade has been defeated (Iron Usurper path unlocked!).'
            : 'a <strong>Papal Crusade arrives in ' + Math.max(0, state.papal.crusadeEta) + ' season(s)</strong>.') +
          ' Open <strong>Realm Map → Papal Envoy</strong> to Beg Absolution, or fortify your Castle to defeat the Crusade!' +
        '</div>'
      : '';

    if (outcomePet) {
      var reactCls = outcomePet.reaction === 'good' ? ' react-good' : (outcomePet.reaction === 'warn' ? ' react-warn' : (outcomePet.reaction === 'bad' ? ' react-bad' : ''));
      var oAura = (outcomePet.dramaticReveal === 'hag_to_vixen' && outcomePet.revealDone) ? ' vixen-aura' : '';
      var deltaChipsHtml = formatOutcomeDeltasHtml(outcomePet.appliedDeltas);
      var contLabel = outcomePet.hasImmediateNext
        ? '✦ Continue to Immediate Scene →' + kbd(' (Space)')
        : (allDone ? 'Finish Petitions →' + kbd(' (Space)') : 'Next Petition →' + kbd(' (Space)'));
      var oText = outcomePet.outcomeText || 'Your decree is sealed.';

      content.innerHTML = excommNotice +
        '<article class="petition-card outcome-card" id="active-petition-card">' +
          '<div class="portrait-frame">' +
            '<div class="portrait-img-box portrait-clickable' + reactCls + oAura + '" id="active-portrait-box" role="button" tabindex="0" title="Click to view larger portrait">' +
              '<img id="active-portrait-img" src="' + esc(portraitSrc(outcomePet.portrait)) + '" alt="' + esc(outcomePet.speakerTitle) + '" class="pixel-art">' +
            '</div>' +
            '<div><div class="speaker-name" id="active-speaker-name">' + esc(outcomePet.speakerName) + '</div><div class="speaker-role" id="active-speaker-role">' + esc(outcomePet.speakerTitle) + '</div></div>' +
          '</div>' +
          '<div class="petition-body-col">' +
            '<div class="petition-header-row"><h3 class="petition-title">' + esc(outcomePet.title) + '</h3><span class="tag-pill outcome-pill">✓ Decreed</span></div>' +
            (outcomePet.chosenLabel ? '<div class="outcome-decree"><strong>Your Decree:</strong> ' + esc(outcomePet.chosenLabel) + '</div>' : '') +
            '<p class="petition-text">' + esc(oText) + '</p>' +
            (deltaChipsHtml ? '<div class="outcome-deltas">' + deltaChipsHtml + '</div>' : '') +
            '<div class="outcome-foot">' +
              '<button type="button" class="btn ' + (outcomePet.hasImmediateNext ? 'btn-reveal-drama' : 'btn-gold') + '" id="btn-outcome-continue">' + esc(contLabel) + '</button>' +
            '</div>' +
          '</div>' +
        '</article>';

      bindPortraitZoom();
      var oKey = String(state.year) + ':' + state.seasonIndex + ':' + outcomePetitionIndex + ':' + outcomePet.id + ':outcome';
      startTypewriter(content.querySelector('.petition-text'), oText, oKey, false);

      var contBtn = $('btn-outcome-continue');
      if (contBtn) {
        contBtn.addEventListener('click', function () {
          stopTypewriter();
          outcomePetitionIndex = -1;
          KC.Audio.play('parchment');
          renderCourt(state);
        });
      }
    } else if (allDone && pet && pet.resolved) {
      var ended = state.status !== 'playing';
      content.innerHTML = excommNotice +
        '<div class="court-done-card">' +
          '<h3 class="petition-title">' + (ended ? 'Your Reign Has Concluded' : 'The Hall Falls Quiet') + '</h3>' +
          '<p class="petition-text">' + (ended
            ? 'Your chronicle reached its culmination in ' + KC.WorldData.SEASONS[state.seasonIndex] + ' ' + state.year + '. Open your final verdict to claim your title—or continue in Endless Chronicle mode.'
            : 'All ' + state.petitions.length + ' petitions for ' + KC.WorldData.SEASONS[state.seasonIndex] + ' ' + state.year + ' have been sealed. Manage your Castle Yard or Realm Map, then click <strong>End Season</strong>.') + '</p>' +
          '<div style="display:flex;gap:0.5rem;justify-content:center;flex-wrap:wrap;margin-top:0.7rem;">' +
            '<button type="button" class="btn btn-secondary" id="btn-jump-castle">Inspect Castle Yard</button>' +
            '<button type="button" class="btn btn-secondary" id="btn-jump-map">Survey Realm Map</button>' +
            '<button type="button" class="btn btn-gold" id="btn-court-end">' + (ended ? 'View Final Verdict →' : 'End Season →') + '</button>' +
          '</div>' +
        '</div>';
      $('btn-jump-castle').addEventListener('click', function () { switchTab('castle'); });
      $('btn-jump-map').addEventListener('click', function () { switchTab('map'); });
      $('btn-court-end').addEventListener('click', handleEndSeason);
    } else if (pet) {
      var pendingReveal = pet.dramaticReveal === 'hag_to_vixen' && !pet.revealDone && !pet.resolved;
      var wasUnveiled = pet.dramaticReveal === 'hag_to_vixen' && pet.revealDone;

      var hintMode = (state.revealHints || state.config.difficultyId === 'steward')
        ? 'full'
        : (state.config.difficultyId === 'lord' ? 'polarity' : 'none');

      var choicesHtml = pet.choices.map(function (ch, ci) {
        var hintsHtml = '';
        if (hintMode === 'full') {
          hintsHtml = (ch.hints || []).map(function (h) {
            var cls = 'hint-chip';
            if (h.indexOf('+') === 0) cls += ' pos';
            else if (h.indexOf('-') === 0) cls += ' neg';
            else if (h.indexOf('?') === 0 || h.indexOf('✦') === 0 || h.indexOf('⚔') === 0) cls += ' myst';
            return '<span class="' + cls + '">' + esc(h) + '</span>';
          }).join('');
        } else if (hintMode === 'polarity') {
          var seenPol = {};
          var polChips = [];
          (ch.hints || []).forEach(function (h) {
            var m = String(h || '').trim().match(/^([+-])\s*(?:\d+[t%]?\s*)?([A-Za-z][A-Za-z /]*)/);
            if (!m) return;
            var label = m[1] + m[2].trim();
            if (seenPol[label]) return;
            seenPol[label] = true;
            var cls = 'hint-chip ' + (m[1] === '+' ? 'pos' : 'neg');
            polChips.push('<span class="' + cls + '">' + esc(label) + '</span>');
          });
          hintsHtml = polChips.join('');
        }
        var chosenCls = pet.resolved && pet.chosenIndex === ci ? ' chosen' : '';
        return '<button type="button" class="choice-btn' + chosenCls + '" data-choice="' + ci + '"' + (pet.resolved ? ' disabled' : '') + '>' +
          '<span class="choice-label-row"><span class="choice-key">' + (ci + 1) + '</span>' + esc(ch.label) + '</span>' +
          (hintsHtml ? '<span class="choice-hints">' + hintsHtml + '</span>' : '') +
        '</button>';
      }).join('');

      var tags = '';
      if (pet.folklore) tags += '<span class="tag-pill folklore">Folklore</span>';
      if (pet.chain && hintMode === 'full') tags += '<span class="tag-pill">Chronicle Chain · Stage ' + pet.stage + '</span>';
      if (pendingReveal) tags += '<span class="tag-pill reveal-tag">★ Unmasking</span>';
      else if (wasUnveiled) tags += '<span class="tag-pill reveal-tag">★ Unmasked</span>';

      var cardCls = 'petition-card';
      if (pendingReveal) cardCls += ' reveal-stage reveal-suspense';
      else if (wasUnveiled) cardCls += ' reveal-stage reveal-unveiled';

      var shownPortrait = pendingReveal ? (pet.hagPortrait || './assets/portrait_hag.png') : portraitSrc(pet.portrait);
      var shownName = pendingReveal ? (pet.hagName || 'The Crone') : pet.speakerName;
      var shownRole = pendingReveal ? (pet.hagTitle || 'The Hag of the Causeway') : pet.speakerTitle;
      var shownTitle = pendingReveal ? (pet.preludeTitle || 'Beneath the Hood') : pet.title;
      var shownText = pendingReveal ? (pet.preludeText || pet.text) : pet.text;
      var portraitBoxCls = 'portrait-img-box portrait-clickable' + (wasUnveiled ? ' vixen-aura' : '');

      var actionHtml = pendingReveal
        ? '<div class="reveal-action-wrap">' +
            '<button type="button" class="btn btn-reveal-drama" id="btn-trigger-reveal">' + esc(pet.revealBtnLabel || '✦ Watch the Hood Fall...') + '</button>' +
            '<span class="reveal-hint">' + (isTouchDevice ? 'Tap to unveil' : 'Click or press Space to unveil') + '</span>' +
          '</div>'
        : '<div class="choices-list">' + choicesHtml + '</div>';

      content.innerHTML = excommNotice +
        '<article class="' + cardCls + '" id="active-petition-card">' +
          '<div class="portrait-frame">' +
            '<div class="' + portraitBoxCls + '" id="active-portrait-box" role="button" tabindex="0" title="Click to view larger portrait">' +
              '<img id="active-portrait-img" src="' + esc(shownPortrait) + '" alt="' + esc(shownRole) + '" class="pixel-art">' +
              '<div class="reveal-veil" aria-hidden="true"></div>' +
              '<div class="reveal-sparks" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>' +
            '</div>' +
            '<div><div class="speaker-name" id="active-speaker-name">' + esc(shownName) + '</div><div class="speaker-role" id="active-speaker-role">' + esc(shownRole) + '</div></div>' +
          '</div>' +
          '<div class="petition-body-col">' +
            '<div class="petition-header-row"><h3 class="petition-title" id="active-petition-title">' + esc(shownTitle) + '</h3>' + tags + '</div>' +
            '<p class="petition-text">' + esc(shownText) + '</p>' +
            '<div id="petition-action-slot">' + actionHtml + '</div>' +
          '</div>' +
        '</article>';

      bindPortraitZoom();
      var tKey = String(state.year) + ':' + state.seasonIndex + ':' + state.activePetitionIndex + ':' + pet.id + (pendingReveal ? ':prelude' : ':main');
      startTypewriter(content.querySelector('.petition-text'), shownText, tKey, pet.resolved);

      if (pendingReveal) {
        var rBtn = $('btn-trigger-reveal');
        if (rBtn) {
          rBtn.addEventListener('click', function () {
            triggerHagVixenReveal(state, pet, choicesHtml);
          });
        }
      } else {
        content.querySelectorAll('[data-choice]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var ci = Number(btn.getAttribute('data-choice'));
            triggerPetitionChoice(state.activePetitionIndex, ci);
          });
        });
      }
    }

    // Policy controls
    $('tax-controls').querySelectorAll('[data-tax]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tax') === state.policy.taxRate);
    });
    var braz = $('btn-brazier');
    braz.textContent = 'Winter Braziers: ' + (state.policy.winterBraziers ? 'ON (-35g/-15t)' : 'OFF');
    braz.classList.toggle('btn-gold', state.policy.winterBraziers);
    braz.classList.toggle('btn-secondary', !state.policy.winterBraziers);

    var rCost = KC.Game.getRecruitCost(state);
    $('btn-recruit-court').textContent = 'Recruit +10 Levy (' + rCost + 'g)';

    // Secret intel reveal strip (includes Petitioner Relationships & Exit Flags!)
    var intel = $('intel-strip');
    if (state.revealIntents) {
      intel.classList.remove('hidden');
      var f = state.flags || {};
      var qList = state.delayedQueue.map(function (q) { return q.id + ' (T' + q.dueTurn + ')'; }).join(', ') || 'None';
      var rList = state.provinces.filter(function (p) { return p.owner !== 'player'; })
        .map(function (p) { return p.name + ': ' + p.personality + ' (Rel ' + p.relation + ', Gar ' + p.garrison + ')'; }).join(' | ');
      var hagInfo = 'Hag/Vixen [Anger: ' + (f.hagAnger || 0) + '/3 · Unmasked: ' + (f.vixen_unmasked ? 'YES' : 'NO') +
        ' · Departed: ' + (f.vixenDeparted ? 'YES' : 'NO') + (f.vixen_pact ? ' · Pact: ' + f.vixen_pact : '') + ']';
      var sonInfo = 'Bastard Son [Status: ' + (f.bastard_status || 'unknown') + ' · Loyal: ' + (f.bastard_loyal ? 'YES' : 'NO') +
        ' · Anger: ' + (f.bastardAnger || 0) + ' · Defected: ' + (f.bastardDefected ? 'YES' : 'NO') + ']';
      intel.innerHTML =
        '<strong>[FORBIDDEN SIGHT]</strong> ' + esc(hagInfo) + ' · ' + esc(sonInfo) +
        '<br><strong>Queued Chains:</strong> ' + esc(qList) +
        '<br><strong>Rival Intents:</strong> ' + esc(rList);
    } else {
      intel.classList.add('hidden');
    }
  }

  function formatOutcomeDeltasHtml(applied) {
    if (!applied) return '';
    var labels = {
      gold: 'Gold', food: 'Food', stone: 'Stone', timber: 'Timber',
      manpower: 'Manpower', morale: 'Morale', loyalty: 'Loyalty',
      favor: 'Papal Favor', masonryBoost: 'Masonry'
    };
    var chips = [];
    Object.keys(labels).forEach(function (k) {
      var val = applied[k];
      if (!val) return;
      var cls = val > 0 ? 'pos' : 'neg';
      chips.push('<span class="outcome-chip ' + cls + '">' + (val > 0 ? '+' : '') + val + ' ' + labels[k] + '</span>');
    });
    if (applied.rivalWeakened) {
      chips.push('<span class="outcome-chip pos">⚔ ' + esc(applied.rivalWeakened) + '</span>');
    }
    if (applied.rivalNote) {
      var rnCls = applied.rivalNote.indexOf('-') !== -1 || applied.rivalNote.indexOf('Siege') !== -1 ? 'neg' : 'pos';
      chips.push('<span class="outcome-chip ' + rnCls + '">' + esc(applied.rivalNote) + '</span>');
    }
    return chips.join('');
  }

  function bindPortraitZoom() {
    var box = $('active-portrait-box');
    if (!box) return;
    var openZoom = function (e) {
      if (e) e.stopPropagation();
      var img = $('active-portrait-img');
      var nameEl = $('active-speaker-name');
      var roleEl = $('active-speaker-role');
      if (!img) return;
      openPortraitModal(img.getAttribute('src'), nameEl ? nameEl.textContent : '', roleEl ? roleEl.textContent : '');
    };
    box.addEventListener('click', openZoom);
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openZoom(e);
      }
    });
  }

  function portraitSrc(path) {
    if (!path) return './assets/portrait_peasant.png';
    if (path.indexOf('portrait_vixen.png') !== -1 && path.indexOf('?') === -1) return path + '?v=6';
    return path;
  }

  var revealTimer = null;
  var revealCleanupTimer = null;
  var revealInProgress = false;

  function stopRevealFx() {
    if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
    if (revealCleanupTimer) { clearTimeout(revealCleanupTimer); revealCleanupTimer = null; }
    revealInProgress = false;
    var bg = $('court-backdrop');
    if (bg) bg.classList.remove('reveal-flash-bg');
  }

  function triggerHagVixenReveal(state, pet, choicesHtml) {
    if (revealInProgress || pet.revealDone) return;
    revealInProgress = true;
    stopTypewriter();
    KC.Audio.unlock();
    KC.Audio.play('reveal');

    var rBtn = $('btn-trigger-reveal');
    if (rBtn) {
      rBtn.disabled = true;
      rBtn.textContent = '✦ The wool slips away...';
    }

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var box = $('active-portrait-box');
    var card = $('active-petition-card');
    var bg = $('court-backdrop');
    if (!reduce) {
      if (box) box.classList.add('reveal-morphing');
      if (bg) bg.classList.add('reveal-flash-bg');
    }

    var swapDelay = reduce ? 0 : 520;
    revealTimer = setTimeout(function () {
      revealTimer = null;
      pet.revealDone = true;
      state.flags.vixen_unmasked = true;
      KC.State.addChronicle(state, 'court', 'In candlelit silence, the stooped crone cast off her wool cowl—unmasking herself as ' + pet.speakerName + ', Lady of Whispers!');
      KC.State.saveGame(state);

      var img = $('active-portrait-img');
      if (img) {
        img.src = portraitSrc(pet.portrait);
        img.alt = pet.speakerTitle;
      }
      if (box) {
        box.classList.add('vixen-aura');
      }
      if (card) {
        card.classList.remove('reveal-suspense');
        card.classList.add('reveal-unveiled');
      }
      var nameEl = $('active-speaker-name');
      var roleEl = $('active-speaker-role');
      var titleEl = $('active-petition-title');
      if (nameEl) { nameEl.textContent = pet.speakerName; nameEl.classList.add('name-unveiled'); }
      if (roleEl) { roleEl.textContent = pet.speakerTitle; roleEl.classList.add('name-unveiled'); }
      if (titleEl) { titleEl.textContent = pet.title; }
      var revealTag = card ? card.querySelector('.reveal-tag') : null;
      if (revealTag) revealTag.textContent = '★ Unmasked';

      var slot = $('petition-action-slot');
      if (slot) {
        slot.innerHTML = '<div class="choices-list reveal-choices-in">' + choicesHtml + '</div>';
        slot.querySelectorAll('[data-choice]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var ci = Number(btn.getAttribute('data-choice'));
            triggerPetitionChoice(state.activePetitionIndex, ci);
          });
        });
      }

      var textEl = card ? card.querySelector('.petition-text') : null;
      var mainKey = String(state.year) + ':' + state.seasonIndex + ':' + state.activePetitionIndex + ':' + pet.id + ':main';
      startTypewriter(textEl, pet.text, mainKey, false);

      // Refresh sidebar chronicle so the unmasking entry shows immediately
      renderChroniclesTab(state);

      revealCleanupTimer = setTimeout(function () {
        revealCleanupTimer = null;
        revealInProgress = false;
        if (box) box.classList.remove('reveal-morphing');
        if (bg) bg.classList.remove('reveal-flash-bg');
      }, reduce ? 0 : 750);
    }, swapDelay);
  }

  var typeTimer = null;
  var typedKey = null;
  function stopTypewriter() { if (typeTimer) { clearInterval(typeTimer); typeTimer = null; } }
  function startTypewriter(el, text, key, resolved) {
    stopTypewriter();
    if (!el) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (resolved || reduce || typedKey === key) { el.textContent = text; return; }
    typedKey = key;
    var i = 0, step = 2;
    el.classList.add('typing');
    function finish() { stopTypewriter(); el.textContent = text; el.classList.remove('typing'); }
    el.addEventListener('click', finish);
    var card = el.closest('.petition-card');
    if (card) card.addEventListener('click', function (e) { if (!e.target.closest('.choice-btn') && !e.target.closest('#btn-trigger-reveal') && !e.target.closest('#btn-outcome-continue') && !e.target.closest('#active-portrait-box')) finish(); });
    el.textContent = '';
    typeTimer = setInterval(function () {
      i += step;
      if (i >= text.length) { finish(); return; }
      el.textContent = text.slice(0, i);
    }, 12);
  }

  function triggerPetitionChoice(pIdx, cIdx) {
    stopTypewriter();
    stopRevealFx();
    KC.Audio.unlock();
    var state = KC.Game.getState();
    if (!state) return;
    var pet = state.petitions[pIdx];
    if (!pet || pet.resolved) return;
    var reaction = (pet.choices[cIdx] && pet.choices[cIdx].reaction) || 'neutral';

    var box = $('active-portrait-box');
    if (box) {
      box.classList.remove('react-good', 'react-warn', 'react-bad');
      if (reaction === 'good') box.classList.add('react-good');
      else if (reaction === 'warn') box.classList.add('react-warn');
      else if (reaction === 'bad') box.classList.add('react-bad');
    }

    var seal = $('wax-seal-fx');
    if (seal) {
      seal.classList.remove('hidden');
      seal.style.animation = 'none';
      void seal.offsetWidth;
      seal.style.animation = '';
      global.setTimeout(function () { seal.classList.add('hidden'); }, 760);
    }

    global.setTimeout(function () {
      outcomePetitionIndex = pIdx;
      KC.Game.choosePetition(pIdx, cIdx);
    }, 180);
  }

  // ================= TAB 2: CASTLE YARD =================
  function getTileSpritePath(grid, r, c) {
    var cell = grid[r][c];
    if (cell.type === 'keep') return './assets/tiles/grass.png';
    if (cell.type === 'grass') return ((r + c) % 2 === 0) ? './assets/tiles/grass.png' : './assets/tiles/grass_alt.png';
    if (cell.type === 'wall') return './assets/tiles/wall_' + KC.Castle.getWallMask(grid, r, c) + '.png';
    return './assets/tiles/' + cell.type + '.png';
  }

  function renderToolInfoCard(state) {
    var card = $('tool-info-card');
    if (!card) return;
    var thumbs = {
      wall: './assets/tiles/wall_10.png',
      tower: './assets/tiles/tower.png',
      gatehouse: './assets/tiles/gatehouse.png',
      moat: './assets/tiles/moat.png',
      granary: './assets/tiles/granary.png',
      barracks: './assets/tiles/barracks.png',
      demolish: './assets/tiles/rubble.png'
    };
    if (selectedTool === 'demolish') {
      card.innerHTML =
        '<img src="' + thumbs.demolish + '" alt="" class="tool-info-icon pixel-art">' +
        '<div class="tool-info-text">' +
          '<strong>Salvage / Clear Rubble</strong>' +
          'Click any damaged rubble tile (6 Gold) to clear it after a siege, or click any non-Keep building to dismantle it and recover 50% of its Stone &amp; Timber.' +
        '</div>';
      return;
    }
    var st = KC.Castle.STRUCTURES[selectedTool];
    if (!st) return;
    var house = KC.Game.getHouse(state);
    var workPerSeason = Math.max(1, Math.round(state.manpower.builders * 2.2 * (house.mods.masonrySpeed || 1.0)));
    var estSeasons = state.manpower.builders > 0 ? Math.max(1, Math.ceil(st.work / workPerSeason)) : '∞ (Assign Builders)';
    card.innerHTML =
      '<img src="' + thumbs[selectedTool] + '" alt="' + esc(st.name) + '" class="tool-info-icon pixel-art">' +
      '<div class="tool-info-text">' +
        '<strong>' + esc(st.name) + ' — ' + st.cost.gold + 'g · ' + st.cost.stone + ' Stone · ' + st.cost.timber + ' Wood</strong>' +
        '<div>' + esc(st.desc) + ' <em>(Build time: ~' + estSeasons + (typeof estSeasons === 'number' ? (estSeasons === 1 ? ' season' : ' seasons') : '') + ')</em></div>' +
        '<div style="margin-top:3px;color:var(--ink-muted);">' + esc(st.tip || '') + '</div>' +
      '</div>';
  }

  function renderCastle(state) {
    var grid = state.castle.grid;
    var analysis = KC.Castle.analyze(grid);
    var gridEl = $('castle-grid');

    $('castle-def-val').textContent = analysis.totalDefense;
    var encPill = $('castle-enclosure-pill');
    encPill.className = 'enc-pill ' + (analysis.keepEnclosed ? 'sealed' : 'exposed');
    encPill.textContent = analysis.keepEnclosed
      ? 'Keep Enclosed (+' + analysis.enclosureBonus + ' Def)'
      : 'Keep Exposed (Close Wall Loop!)';

    var gatePill = $('castle-gate-pill');
    gatePill.textContent = analysis.gateSallyReady
      ? 'Gatehouse Sally Ready'
      : (analysis.hasGatehouse ? 'Gatehouse Built' : 'No Gatehouse');

    $('btn-undo-castle').disabled = !state.turnActions.lastUndo;

    var upBtn = $('btn-upgrade-keep');
    if (analysis.keepTier >= 3) {
      upBtn.textContent = 'Keep Tier III (Max)';
      upBtn.disabled = true;
    } else if (analysis.keepUpgrading) {
      var kc = KC.Castle.getKeepCell(grid);
      var pct = Math.min(99, Math.round((kc.workDone / Math.max(1, kc.workRequired)) * 100));
      upBtn.textContent = 'Upgrading Keep (' + pct + '%)';
      upBtn.disabled = true;
    } else {
      var nxt = KC.Castle.KEEP_UPGRADES[analysis.keepTier + 1];
      upBtn.textContent = 'Keep Tier ' + nxt.tier + ' (' + nxt.cost.gold + 'g/' + nxt.cost.stone + 's/' + nxt.cost.timber + 't)';
      upBtn.disabled = !KC.Castle.canAfford(state.resources, nxt.cost);
    }

    // Render 100 cells + 2x2 Keep overlay (under-construction shows target building beneath timber scaffolding!)
    var html = '';
    for (var r = 0; r < KC.Castle.GRID_SIZE; r++) {
      for (var c = 0; c < KC.Castle.GRID_SIZE; c++) {
        var cell = grid[r][c];
        var key = r + ',' + c;
        var cls = 'c-tile';
        if (analysis.enclosedKeys[key]) cls += ' enclosed';
        else if (analysis.breachKeys[key]) cls += ' breach';
        if (cell.underConstruction && cell.type !== 'keep') cls += ' under-build';
        var bg = getTileSpritePath(grid, r, c);
        var overlay = '';
        if (cell.underConstruction && cell.type !== 'keep') {
          var p = Math.min(99, Math.round((cell.workDone / Math.max(1, cell.workRequired)) * 100));
          overlay = '<div class="scaffold-overlay"></div>' +
            '<span class="scaffold-pct">' + p + '%</span>' +
            '<div class="scaffold-bar"><div class="scaffold-fill" style="width:' + p + '%"></div></div>';
        }
        var labelType = (KC.Castle.STRUCTURES[cell.type] ? KC.Castle.STRUCTURES[cell.type].name : cell.type) +
                        (cell.underConstruction ? ' (Under Construction)' : '');
        html += '<button type="button" class="' + cls + '" data-r="' + r + '" data-c="' + c + '" style="background-image:url(\'' + bg + '\')" title="' + esc(labelType) + '" aria-label="Tile ' + r + ',' + c + ' ' + esc(labelType) + '">' + overlay + '</button>';
      }
    }

    var keepCell = KC.Castle.getKeepCell(grid);
    html += '<img src="./assets/tiles/keep_' + analysis.keepTier + '.png" alt="Central Keep Tier ' + analysis.keepTier + '" class="keep-overlay pixel-art">';
    html += '<div class="keep-tier-tag">KEEP T' + analysis.keepTier + (keepCell.underConstruction ? ' ⚒' : '') + '</div>';
    gridEl.innerHTML = html;

    gridEl.querySelectorAll('.c-tile').forEach(function (tile) {
      var r = Number(tile.getAttribute('data-r'));
      var c = Number(tile.getAttribute('data-c'));
      tile.addEventListener('mouseenter', function () { updateCastlePreview(state, r, c); });
      tile.addEventListener('focus', function () { updateCastlePreview(state, r, c); });
      tile.addEventListener('click', function () {
        KC.Audio.unlock();
        var res = KC.Game.actOnTile(selectedTool, r, c);
        if (!res.ok) {
          $('castle-preview-bar').textContent = res.msg;
        } else {
          updateCastlePreview(KC.Game.getState(), r, c);
        }
      });
    });

    // Palette
    var tools = [
      { id: 'wall', thumb: './assets/tiles/wall_10.png', name: 'Curtain Wall', cost: '12g 14s 4w' },
      { id: 'tower', thumb: './assets/tiles/tower.png', name: 'Corner Tower', cost: '28g 24s 8w' },
      { id: 'gatehouse', thumb: './assets/tiles/gatehouse.png', name: 'Gatehouse', cost: '32g 22s 14w' },
      { id: 'moat', thumb: './assets/tiles/moat.png', name: 'Water Moat', cost: '18g 4s 6w' },
      { id: 'granary', thumb: './assets/tiles/granary.png', name: 'Granary', cost: '24g 8s 18w' },
      { id: 'barracks', thumb: './assets/tiles/barracks.png', name: 'Barracks', cost: '30g 14s 18w' },
      { id: 'demolish', thumb: './assets/tiles/rubble.png', name: 'Salvage / Clear', cost: '50% / 6g' }
    ];
    var pal = $('build-palette');
    pal.innerHTML = tools.map(function (t) {
      return '<button type="button" class="tool-btn ' + (selectedTool === t.id ? 'active' : '') + '" data-tool="' + t.id + '">' +
        '<img src="' + t.thumb + '" alt="" class="tool-thumb pixel-art">' +
        '<span class="tool-meta"><span class="tool-name">' + t.name + '</span><span class="tool-cost">' + t.cost + '</span></span>' +
      '</button>';
    }).join('');
    pal.querySelectorAll('[data-tool]').forEach(function (b) {
      b.addEventListener('click', function () {
        selectedTool = b.getAttribute('data-tool');
        KC.Audio.play('click');
        renderCastle(state);
      });
    });

    renderToolInfoCard(state);

    // Manpower slider (soldiers who campaigned this season cannot become builders until next turn)
    var lockedTroops = KC.Game.getLockedCampaignTroops ? KC.Game.getLockedCampaignTroops(state) : 0;
    var maxBuilders = KC.Game.getMaxBuilders ? KC.Game.getMaxBuilders(state) : Math.max(0, state.manpower.total);
    $('mp-builders').textContent = state.manpower.builders;
    $('mp-garrison').textContent = state.manpower.garrison;
    var slider = $('mp-slider');
    slider.max = maxBuilders;
    slider.value = Math.min(state.manpower.builders, maxBuilders);
    slider.disabled = maxBuilders <= 0;
    $('mp-cap-note').textContent = 'Total: ' + state.manpower.total + ' / ' + analysis.manpowerCap + ' Cap' +
      (lockedTroops > 0 ? ' · ⚔ ' + lockedTroops + ' fought this season (locked from builder duty)' : '');
    $('btn-recruit-castle').textContent = 'Recruit +10 (' + KC.Game.getRecruitCost(state) + 'g)';

    // Architecture Breakdown
    $('castle-breakdown').innerHTML =
      '<h3 class="panel-heading">3. Siege Readiness Breakdown</h3>' +
      '<div class="breakdown-grid">' +
        '<span>Base Masonry: <strong>+' + analysis.baseDefense + '</strong></span>' +
        '<span>Enclosure Bonus: <strong>+' + analysis.enclosureBonus + '</strong></span>' +
        '<span>Flanking Towers: <strong>+' + analysis.flankingBonus + '</strong></span>' +
        '<span>Exterior Moats: <strong>+' + analysis.moatBonus + '</strong></span>' +
        '<span>Spoilage Cut: <strong>-' + Math.round(analysis.spoilageReduction * 100) + '%</strong></span>' +
        '<span>Under Construction: <strong>' + analysis.constructionCount + '</strong></span>' +
      '</div>';
  }

  function updateCastlePreview(state, r, c) {
    var prev = KC.Castle.getPlacementPreview(state, selectedTool, r, c);
    var bar = $('castle-preview-bar');
    if (!prev) return;
    if (!prev.valid) {
      bar.innerHTML = '<span><strong>(' + r + ',' + c + '):</strong> ' + esc(prev.reason) + '</span>';
      return;
    }
    var costBits = [];
    if (prev.cost && prev.cost.gold) costBits.push(prev.cost.gold + ' Gold');
    if (prev.cost && prev.cost.stone) costBits.push(prev.cost.stone + ' Stone');
    if (prev.cost && prev.cost.timber) costBits.push(prev.cost.timber + ' Timber');
    var deltaStr = prev.deltaDefense !== 0
      ? ' · Defense ' + (prev.deltaDefense > 0 ? '+' : '') + prev.deltaDefense
      : '';
    bar.innerHTML = '<span><strong>' + esc(prev.label) + '</strong> (' + (costBits.join(', ') || 'Free') + ')' + deltaStr + '</span><span>' + esc(prev.reason) + '</span>';
  }

  // ================= TAB 3: REALM MAP =================
  function renderMap(state) {
    var svg = $('map-roads-svg');
    var drawn = {};
    var lines = '';
    state.provinces.forEach(function (p) {
      p.neighbors.forEach(function (nid) {
        var key = Math.min(p.id, nid) + '-' + Math.max(p.id, nid);
        if (drawn[key]) return;
        drawn[key] = true;
        var nb = state.provinces[nid];
        var activeFront = (p.owner === 'player') !== (nb.owner === 'player');
        lines += '<line x1="' + p.x + '" y1="' + p.y + '" x2="' + nb.x + '" y2="' + nb.y + '" ' +
          'stroke="' + (activeFront ? '#b83c3c' : '#5e4326') + '" ' +
          'stroke-width="' + (activeFront ? '0.9' : '0.55') + '" ' +
          'stroke-dasharray="' + (activeFront ? '2 1.2' : '1.5 1.5') + '" opacity="0.85" />';
      });
    });
    svg.innerHTML = lines;

    var nodes = $('map-nodes');
    var house = KC.Game.getHouse(state);
    nodes.innerHTML = state.provinces.map(function (p) {
      var isPlayer = p.owner === 'player';
      var bordering = !isPlayer && KC.Game.isBorderingPlayer(state, p.id);
      var sp = KC.WorldData.SPECIALIZATIONS[p.spec];
      var bg = isPlayer ? house.color : (p.heraldry ? p.heraldry.bg : '#663333');
      var cls = 'prov-node' + (p.id === selectedProvinceId ? ' selected' : '') + (bordering ? ' bordering' : '');
      var topBadge = isPlayer
        ? (p.pacifyTurns > 0 ? 'PAC ' + p.pacifyTurns : 'CROWN')
        : ('⚔ ' + p.garrison);
      var extraMark = p.claim ? ' ✝' : (p.truceUntil > state.turn ? ' 🕊' : '');
      return '<button type="button" class="' + cls + '" data-prov="' + p.id + '" style="left:' + p.x + '%;top:' + p.y + '%">' +
        '<span class="prov-shield" style="background:' + bg + '"><span>' + topBadge + extraMark + '</span></span>' +
        '<span class="prov-label">' + esc(p.name) + '</span>' +
        '<span class="prov-spec-tag">' + esc(sp.badge) + '</span>' +
      '</button>';
    }).join('');

    nodes.querySelectorAll('[data-prov]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedProvinceId = Number(btn.getAttribute('data-prov'));
        KC.Audio.play('click');
        renderMap(state);
      });
    });

    $('map-action-status').textContent = state.turnActions.mapUsed
      ? 'Season Map Action Used'
      : '1 Realm Map Action Ready';

    renderProvinceInspector(state);
    renderPapalPanel(state);
    renderBankPanel(state);
  }

  function renderProvinceInspector(state) {
    var box = $('province-inspector');
    var prov = state.provinces[selectedProvinceId] || state.provinces[0];
    var sp = KC.WorldData.SPECIALIZATIONS[prov.spec];

    if (prov.owner === 'player') {
      box.innerHTML =
        '<h3 class="panel-heading">' + esc(prov.name) + ' — Crown Territory</h3>' +
        '<p class="muted-text"><strong>' + esc(sp.name) + ':</strong> ' + esc(sp.desc) + '</p>' +
        '<p style="margin:0.35rem 0;">Yields/Season: <strong>+' + sp.yields.gold + 'g</strong>, +' + sp.yields.food + ' Food (+' + sp.autumnFoodBonus + ' Autumn), +' + sp.yields.stone + ' Stone, +' + sp.yields.timber + ' Timber' +
        (sp.yields.favor ? ', +' + sp.yields.favor + ' Favor' : '') + '.</p>' +
        (prov.pacifyTurns > 0 ? '<div class="warning-box">Pacifying (' + prov.pacifyTurns + ' season left): yields halved.</div>' : '');
      return;
    }

    var bordering = KC.Game.isBorderingPlayer(state, prov.id);
    var dis = state.turnActions.mapUsed ? ' disabled' : '';
    var gar = state.manpower.garrison;
    var commit = Math.max(5, Math.min(gar, Math.round(gar * (invasionCommitPct / 100))));
    if (gar < 5) commit = gar;
    var odds = KC.Game.computeBattleOdds(state, prov.id, Math.max(1, commit));

    var marchWarn = '';
    if (!prov.claim) {
      marchWarn = sp.churchProtected
        ? '⚠ Abbey Land without Papal Claim: -22 Papal Favor!'
        : '⚠ No Papal Claim: -10 Papal Favor.';
    } else {
      marchWarn = '✝ Papal Claim held: Just War (0 Favor loss).';
    }
    if (state.seasonIndex === 3) marchWarn += ' ❄ Winter marching attrition!';

    box.innerHTML =
      '<h3 class="panel-heading">' + esc(prov.name) + ' (' + esc(sp.badge) + ')</h3>' +
      '<p style="margin:0 0 0.3rem;"><strong>' + esc(prov.lordName) + '</strong> · <em>' + esc(prov.personality) + '</em></p>' +
      '<p class="muted-text">Garrison: <strong>' + prov.garrison + '</strong> · Relations: <strong>' + prov.relation + '</strong> · Papal Favor: <strong>' + prov.papalFavor + '</strong>' +
      (prov.truceUntil > state.turn ? ' · Truce (' + (prov.truceUntil - state.turn) + 't)' : '') + '</p>' +
      '<p class="muted-text">' + esc(sp.desc) + '</p>' +

      '<div class="action-btn-grid">' +
        '<button type="button" class="btn btn-sm btn-secondary" data-dip="envoy"' + dis + '>Envoy (35g)</button>' +
        '<button type="button" class="btn btn-sm btn-secondary" data-dip="truce"' + dis + '>Truce Pact (65g)</button>' +
        '<button type="button" class="btn btn-sm btn-secondary" data-dip="denounce"' + dis + '>Denounce (40g)</button>' +
        '<button type="button" class="btn btn-sm btn-gold" data-dip="vassal"' + (dis || (!bordering ? ' disabled' : '')) + '>Demand Vassalage</button>' +
      '</div>' +
      '<div class="action-btn-grid">' +
        '<button type="button" class="btn btn-sm btn-ghost" data-int="bribe"' + dis + '>Bribe Guard (55g)</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-int="burn"' + dis + '>Burn Granary (40g)</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-int="unrest"' + dis + '>Sow Unrest (45g)</button>' +
      '</div>' +
      '<hr class="parchment-hr">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;">' +
        '<strong>March Army: ' + commit + ' / ' + gar + ' Garrison</strong>' +
        '<span class="odds-badge odds-' + odds.cls + '">Odds: ' + odds.label + '</span>' +
      '</div>' +
      '<div class="input-row" style="margin:0.35rem 0;">' +
        '<button type="button" class="btn btn-sm btn-secondary" data-pct="50">50%</button>' +
        '<button type="button" class="btn btn-sm btn-secondary" data-pct="75">75%</button>' +
        '<button type="button" class="btn btn-sm btn-secondary" data-pct="100">All</button>' +
        '<button type="button" class="btn btn-sm btn-primary" id="btn-invade" style="flex:1"' + ((!bordering || state.turnActions.mapUsed || gar < 5) ? ' disabled' : '') + '>' +
          (bordering ? 'March &amp; Besiege' : 'Must Border to March') +
        '</button>' +
      '</div>' +
      '<p class="field-help">' + esc(marchWarn) + '</p>' +
      '<p id="map-feedback" class="field-help" style="font-weight:700;color:#6b1518;"></p>';

    box.querySelectorAll('[data-dip]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = KC.Game.mapDiplomacy(prov.id, b.getAttribute('data-dip'));
        var fb = $('map-feedback');
        if (fb) fb.textContent = r.msg;
      });
    });
    box.querySelectorAll('[data-int]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = KC.Game.mapIntrigue(prov.id, b.getAttribute('data-int'));
        var fb = $('map-feedback');
        if (fb) fb.textContent = r.msg;
      });
    });
    box.querySelectorAll('[data-pct]').forEach(function (b) {
      b.addEventListener('click', function () {
        invasionCommitPct = Number(b.getAttribute('data-pct'));
        renderProvinceInspector(state);
      });
    });
    var invBtn = $('btn-invade');
    if (invBtn) {
      invBtn.addEventListener('click', function () {
        var r = KC.Game.invadeProvince(prov.id, commit);
        if (!r.ok && $('map-feedback')) $('map-feedback').textContent = r.msg;
      });
    }
  }

  function renderPapalPanel(state) {
    var box = $('papal-panel');
    var dis = state.turnActions.papalUsed ? ' disabled' : '';
    var selProv = state.provinces[selectedProvinceId];
    var claimValid = selProv && selProv.owner !== 'player' && !selProv.claim && state.meters.favor >= 45 && !state.papal.excommunicated;

    var papalStatusBox = '';
    if (state.papal.excommunicated) {
      papalStatusBox = '<div class="warning-box" style="margin:0.35rem 0 0.5rem;">' +
        '<strong>EXCOMMUNICATED:</strong> Each season you lose <strong>-4 Loyalty</strong> &amp; <strong>-3 Morale</strong>, rivals turn hostile, and ' +
        (state.papal.crusadeDefeated
          ? 'you already shattered the Papal Crusade (Iron Usurper path unlocked!).'
          : (state.papal.crusadeEta > 0
              ? 'a <strong>Papal Crusade arrives in ' + state.papal.crusadeEta + ' season(s)</strong>.'
              : 'a Papal Crusade looms!')) +
        ' Click <strong>Beg Absolution</strong> below to reconcile with the Pope, or defeat the Crusade at your walls!' +
      '</div>';
    } else if (state.papal.warned) {
      papalStatusBox = '<div class="warning-box" style="margin:0.35rem 0 0.5rem;">' +
        '<strong>PAPAL WARNING:</strong> Favor is below 30. Dropping below 15 triggers Excommunication (-4 Loyalty &amp; -3 Morale/season + Papal Crusade).' +
      '</div>';
    }

    box.innerHTML =
      '<h3 class="panel-heading">Papal Envoy (' + (state.turnActions.papalUsed ? 'Sent' : '1 Action Ready') + ')</h3>' +
      '<p class="muted-text">Papal Favor: <strong>' + state.meters.favor + '/100</strong>' +
        (state.papal.excommunicated ? ' — <strong style="color:#8f2a2d">EXCOMMUNICATED!</strong>' : '') + '</p>' +
      papalStatusBox +
      '<div class="action-btn-grid">' +
        '<button type="button" class="btn btn-sm btn-secondary" data-papal="tithe"' + dis + '>Tithe (' + KC.Game.getChurchCost(state, 60) + 'g → +11)</button>' +
        '<button type="button" class="btn btn-sm btn-secondary" data-papal="monastery"' + dis + '>Priory (' + KC.Game.getChurchCost(state, 95) + 'g/18s → +18)</button>' +
        '<button type="button" class="btn btn-sm btn-gold" data-papal="claim"' + (dis || (!claimValid ? ' disabled' : '')) + '>Claim ' + (selProv && selProv.owner !== 'player' ? esc(selProv.name) : 'Rival') + ' (' + KC.Game.getChurchCost(state, 75) + 'g)</button>' +
        (state.papal.excommunicated
          ? '<button type="button" class="btn btn-sm btn-primary" data-papal="absolution"' + dis + '>Beg Absolution (' + KC.Game.getChurchCost(state, 180) + 'g/20s)</button>'
          : '<button type="button" class="btn btn-sm btn-primary" data-papal="defy"' + dis + '>Defy Pope (+90g/-18F)</button>') +
      '</div>' +
      '<p id="papal-feedback" class="field-help"></p>';

    box.querySelectorAll('[data-papal]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = KC.Game.papalAction(b.getAttribute('data-papal'), selectedProvinceId);
        if ($('papal-feedback')) $('papal-feedback').textContent = r.msg;
      });
    });
  }

  function renderBankPanel(state) {
    var box = $('bank-panel');
    var house = KC.Game.getHouse(state);
    var rateMult = house.mods.loanInterestMult || 1.0;
    var gRate = Math.round(10 * rateMult);
    var bRate = Math.round(14 * rateMult);

    box.innerHTML =
      '<h3 class="panel-heading">Merchant Bank &amp; Crown Debt</h3>' +
      '<p class="muted-text">Current Debt: <strong>' + state.debt.principal + ' Gold</strong>' +
      (state.debt.principal > 0 ? ' · Interest: ' + Math.round(state.debt.rate * 100) + '%/season · Missed: ' + state.debt.missedPayments + '/4' : ' (Debt-free)') + '</p>' +
      '<div class="action-btn-grid">' +
        '<button type="button" class="btn btn-sm btn-secondary" data-loan="guild">Guild Loan +150g (' + gRate + '%)</button>' +
        '<button type="button" class="btn btn-sm btn-secondary" data-loan="bankers">Bankers +300g (' + bRate + '%)</button>' +
        (state.debt.principal > 0
          ? '<button type="button" class="btn btn-sm btn-gold" id="btn-repay-100">Repay 100g</button>' +
            '<button type="button" class="btn btn-sm btn-primary" id="btn-repay-all">Repay All</button>'
          : '') +
      '</div>';

    box.querySelectorAll('[data-loan]').forEach(function (b) {
      b.addEventListener('click', function () { KC.Game.takeLoan(b.getAttribute('data-loan')); });
    });
    if ($('btn-repay-100')) $('btn-repay-100').addEventListener('click', function () { KC.Game.repayLoan(100); });
    if ($('btn-repay-all')) $('btn-repay-all').addEventListener('click', function () { KC.Game.repayLoan(state.debt.principal); });
  }

  // ================= TAB 4: CHRONICLES =================
  function renderChroniclesTab(state) {
    var sumBox = $('latest-summary-card');
    if (state.lastSummary) {
      sumBox.innerHTML = '<h3 class="panel-heading">Last Turn: ' + esc(state.lastSummary.season) + ' ' + state.lastSummary.year + '</h3>' + buildSummaryHtml(state.lastSummary);
    } else {
      sumBox.innerHTML = '<h3 class="panel-heading">Reign Just Begun</h3><p class="muted-text">Complete your first season in Spring 1283 to see seasonal taxes, harvests, and masonry reports here.</p>';
    }
    $('chronicle-full-list').innerHTML = state.chronicle.map(renderChronicleItem).join('');
  }

  function buildSummaryHtml(s) {
    var html = '<div class="summary-grid">' +
      '<div class="summary-stat"><strong>Taxes &amp; Tolls:</strong> +' + s.goldIn + ' Gold</div>' +
      '<div class="summary-stat"><strong>Food Collected:</strong> +' + s.foodIn + (s.harvestWeather ? ' (' + esc(s.harvestWeather) + ')' : '') + '</div>' +
      '<div class="summary-stat"><strong>Stone &amp; Timber:</strong> +' + s.stoneIn + 'S / +' + s.timberIn + 'T</div>' +
      '<div class="summary-stat"><strong>Food Burned/Spoiled:</strong> -' + s.foodEaten + ' / -' + s.foodSpoiled + '</div>' +
      (s.levyGrowth ? '<div class="summary-stat"><strong>Levy Recruits:</strong> +' + s.levyGrowth + ' Manpower</div>' : '') +
      (s.loanInterest ? '<div class="summary-stat"><strong>Loan Interest:</strong> -' + s.loanInterest + ' Gold</div>' : '') +
    '</div>';
    if (s.masonryNote) html += '<p style="margin:0.3rem 0;"><strong>Masonry:</strong> ' + esc(s.masonryNote) + '</p>';
    if (s.aiNotes && s.aiNotes.length) {
      html += '<p style="margin:0.3rem 0;"><strong>Border Tidings:</strong> ' + s.aiNotes.map(esc).join(' ') + '</p>';
    }
    if (s.warnings && s.warnings.length) {
      s.warnings.forEach(function (w) {
        html += '<div class="warning-box">' + esc(w) + '</div>';
      });
    }
    return html;
  }

  // ================= MODALS: SUMMARY, BATTLE, SIEGE, GAMEOVER, HOF =================
  function showSummaryModal(summary) {
    $('summary-title').textContent = 'End of ' + summary.season + ' ' + summary.year;
    $('summary-body').innerHTML = buildSummaryHtml(summary);
    openModal('modal-summary');
  }

  function showBattleModal(report) {
    battleReportState = { report: report, visibleBeats: 1 };
    var rivalGrid = report.rivalGrid || KC.Castle.buildRivalCastleGrid(report.enemyGarrisonStart || 40, report.provSpec || 'farmland');
    var rivalPlan = report.rivalPlan || KC.Castle.computeSiegePlan(rivalGrid, (report.committed || 30) >= 55);
    var keepTier = report.rivalKeepTier || 1;

    $('battle-title').textContent = 'Assault on ' + report.targetName + ' (' + report.oddsLabel + ')';
    $('battle-body').innerHTML =
      '<div class="siege-grid-layout battle-grid-layout">' +
        '<div class="siege-mini-wrap">' +
          '<canvas id="battle-canvas" class="siege-canvas pixel-art" width="448" height="448"></canvas>' +
          '<div class="siege-mini-legend battle-legend">' +
            '<span>🛡 Your Army: ' + report.committed + '</span>' +
            '<span>⚔ ' + esc(report.lordName) + ' (Keep ' + keepTier + ')</span>' +
            '<span>☠ Fallen: <strong id="siege-fallen-count">0</strong></span>' +
          '</div>' +
        '</div>' +
        '<div id="battle-beats-col" class="battle-beats-col"></div>' +
      '</div>';

    openModal('modal-battle');
    renderBattleModal();
    mountBattleSiegeCanvas(report, rivalGrid, rivalPlan, keepTier, 1);
  }

  function renderBattleModal() {
    if (!battleReportState) return;
    var r = battleReportState.report;
    $('battle-title').textContent = 'Assault on ' + r.targetName + ' (' + r.oddsLabel + ')';
    var html = '';
    for (var i = 0; i < battleReportState.visibleBeats && i < r.beats.length; i++) {
      var b = r.beats[i];
      html += '<div class="battle-beat"><strong>' + esc(b.phase) + '</strong><span>' + esc(b.text) + '</span></div>';
    }
    var col = $('battle-beats-col') || $('battle-body');
    col.innerHTML = html;
    var btn = $('btn-battle-next');
    if (battleReportState.visibleBeats < r.beats.length) {
      btn.textContent = 'Next Beat (' + battleReportState.visibleBeats + '/' + r.beats.length + ')' + kbd(' (Space)');
    } else {
      btn.textContent = (r.won ? 'Claim Victory' : 'Withdraw') + kbd(' (Space)');
    }
  }

  function advanceBattleModal() {
    if (!battleReportState) return;
    if (battleReportState.visibleBeats < battleReportState.report.beats.length) {
      battleReportState.visibleBeats++;
      KC.Audio.play(battleReportState.visibleBeats === battleReportState.report.beats.length
        ? (battleReportState.report.won ? 'fanfare' : 'defeat')
        : 'clash');
      renderBattleModal();
      triggerOffensiveBeat(battleReportState.report, battleReportState.visibleBeats);
    } else {
      battleReportState = null;
      closeModals();
    }
  }

  // ================= LIVE 14x14 ANIMATED BATTLEFIELD SIEGE ENGINE =================
  // Renders a 14x14 (448x448px) battlefield: 2-tile countryside perimeter + central 10x10 fortress.
  // Supports both Defensive Sieges (enemy assaults player's castle) and Offensive Sieges (player storms rival castle).
  var FIELD_TILES = 14;
  var YARD_OFFSET = 2;
  var TILE_PX = 32;
  var CANVAS_PX = FIELD_TILES * TILE_PX; // 448

  var siegeTileImgCache = {};
  var siegeAnim = {
    rafId: null,
    mode: 'defend', // 'defend' | 'attack'
    key: null,
    lastBeat: 0,
    lastOrder: null,
    lastResolved: false,
    canvas: null,
    ctx: null,
    grid: null,
    plan: null,
    keepTier: 1,
    siegeRef: null,
    battleReport: null,
    battleBeat: 1,
    breachedKeys: {},
    camps: [],
    scenery: [],
    roadTiles: {},
    units: [],
    defenders: [],
    projectiles: [],
    particles: [],
    corpses: [],
    fires: [],
    lastTs: 0,
    elapsed: 0,
    towerCooldown: 0.4
  };

  function getSiegeTileImg(src) {
    if (!siegeTileImgCache[src]) {
      var im = new Image();
      im.src = src;
      siegeTileImgCache[src] = im;
    }
    return siegeTileImgCache[src];
  }

  function stopSiegeCanvas() {
    if (siegeAnim.rafId) {
      cancelAnimationFrame(siegeAnim.rafId);
      siegeAnim.rafId = null;
    }
  }

  // Convert castle-yard coordinates (0..9, or extended -2..11) to 448x448 canvas center pixel
  function fieldCenterPx(r, c) {
    return {
      x: (c + YARD_OFFSET) * TILE_PX + 16,
      y: (r + YARD_OFFSET) * TILE_PX + 16
    };
  }

  // Prepend 2 countryside approach tiles outside the 10x10 yard so armies march in from siege camps
  function extendColumnPath(path) {
    if (!path || !path.length) return [{ r: -2, c: 4 }, { r: -1, c: 4 }, { r: 0, c: 4 }, { r: 4, c: 4 }];
    var p0 = path[0];
    var pre = [];
    if (p0.r === 0) pre = [{ r: -2, c: p0.c }, { r: -1, c: p0.c }];
    else if (p0.r === 9) pre = [{ r: 11, c: p0.c }, { r: 10, c: p0.c }];
    else if (p0.c === 0) pre = [{ r: p0.r, c: -2 }, { r: p0.r, c: -1 }];
    else if (p0.c === 9) pre = [{ r: p0.r, c: 11 }, { r: p0.r, c: 10 }];
    else pre = [{ r: -2, c: p0.c }, { r: -1, c: p0.c }];
    return pre.concat(path);
  }

  function buildBattlefieldScenery(plan) {
    var camps = [];
    var roadTiles = {};
    (plan.columns || []).forEach(function (col) {
      var ext = extendColumnPath(col.path);
      // Mark outer approach tiles as dirt roads
      for (var i = 0; i < Math.min(3, ext.length); i++) {
        roadTiles[(ext[i].r + YARD_OFFSET) + ',' + (ext[i].c + YARD_OFFSET)] = true;
      }
      var campTile = ext[0];
      var fr = campTile.r + YARD_OFFSET;
      var fc = campTile.c + YARD_OFFSET;
      // Place tent & banner just beside the column entry in the outer perimeter
      var tx = fc * TILE_PX + 16 + (fc <= 1 ? 10 : (fc >= 12 ? -10 : -24));
      var ty = fr * TILE_PX + 16 + (fr <= 1 ? 4 : (fr >= 12 ? -6 : -22));
      camps.push({
        x: Math.max(22, Math.min(CANVAS_PX - 22, tx)),
        y: Math.max(22, Math.min(CANVAS_PX - 22, ty)),
        bx: Math.max(14, Math.min(CANVAS_PX - 14, fc * TILE_PX + 16 + (fc <= 1 ? 2 : 22))),
        by: Math.max(16, Math.min(CANVAS_PX - 16, fr * TILE_PX + 16))
      });
    });

    // Deterministic medieval trees & mossy boulders in the outer 2-tile countryside ring
    var scenery = [];
    var spots = [
      [0, 0, 'tree'], [0, 1, 'tree'], [1, 0, 'rock'],
      [0, 12, 'tree'], [0, 13, 'tree'], [1, 13, 'tree'],
      [12, 0, 'tree'], [13, 0, 'tree'], [13, 1, 'rock'],
      [12, 13, 'tree'], [13, 12, 'tree'], [13, 13, 'tree'],
      [0, 9, 'tree'], [1, 11, 'rock'], [13, 9, 'tree'],
      [12, 2, 'tree'], [3, 13, 'tree'], [8, 0, 'tree'],
      [9, 13, 'rock'], [10, 12, 'tree'], [2, 0, 'tree'], [11, 1, 'tree']
    ];
    spots.forEach(function (sp) {
      var key = sp[0] + ',' + sp[1];
      if (!roadTiles[key]) {
        scenery.push({ r: sp[0], c: sp[1], kind: sp[2] });
      }
    });
    return { camps: camps, roadTiles: roadTiles, scenery: scenery };
  }

  function makeSiegeUnit(kind, colIdx, extPath, stopIdx, spreadX, spreadY, delaySec, faction) {
    var start = fieldCenterPx(extPath[0].r, extPath[0].c);
    var jitterX = spreadX || 0;
    var jitterY = spreadY || 0;
    var maxHp = kind === 'ram' ? 120 : (kind === 'knight' ? 56 : (kind === 'soldier' ? 32 : 24));
    var speed = kind === 'ram' ? 22 : (kind === 'knight' ? 40 : (kind === 'archer' ? 32 : 30));
    var targetIdx = kind === 'archer' ? Math.max(1, stopIdx - 2) : stopIdx;
    return {
      kind: kind,
      colIdx: colIdx,
      path: extPath,
      waypoint: 0,
      targetIdx: targetIdx,
      x: start.x + jitterX,
      y: start.y + jitterY,
      ox: jitterX,
      oy: jitterY,
      hp: maxHp,
      maxHp: maxHp,
      speed: speed,
      delay: delaySec,
      alive: true,
      routing: false,
      hitFlash: 0,
      fireCd: 0.7 + Math.random() * 1.3,
      animPhase: Math.random() * 6.28,
      faction: faction // 'enemy' | 'crusade' | 'player'
    };
  }

  function initSiegeUnits(plan, faction) {
    var units = [];
    plan.columns.forEach(function (col, ci) {
      var extPath = extendColumnPath(col.path);
      var stopIdx = col.blockedAt ? Math.max(1, col.blockedAt.pathIndex + 2 - 1) : Math.max(1, extPath.length - 1);
      // 1 Battering Ram
      units.push(makeSiegeUnit('ram', ci, extPath, stopIdx, 0, 0, 0.25, faction));
      // 3 Armored Knights
      for (var k = 0; k < 3; k++) {
        units.push(makeSiegeUnit('knight', ci, extPath, stopIdx, (k - 1) * 8, ((k % 2) - 0.5) * 7, 0.08 + k * 0.22, faction));
      }
      // 8 Foot Soldiers
      for (var s = 0; s < 8; s++) {
        var sx = ((s % 3) - 1) * 9 + (Math.random() - 0.5) * 3;
        var sy = (Math.floor(s / 3) - 1) * 8 + (Math.random() - 0.5) * 3;
        units.push(makeSiegeUnit('soldier', ci, extPath, stopIdx, sx, sy, 0.14 + s * 0.18, faction));
      }
      // 4 Archers
      for (var a = 0; a < 4; a++) {
        var ax = (a - 1.5) * 8;
        var ay = ((a % 2) ? 7 : -7);
        units.push(makeSiegeUnit('archer', ci, extPath, stopIdx, ax, ay, 0.35 + a * 0.2, faction));
      }
    });
    return units;
  }

  function spawnSiegeParticles(x, y, color, count, speed) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = (speed || 35) * (0.4 + Math.random() * 0.8);
      siegeAnim.particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.3 + Math.random() * 0.35,
        maxLife: 0.65,
        color: color,
        size: Math.random() < 0.5 ? 2 : 3
      });
    }
  }

  function fellSiegeUnit(u) {
    if (!u.alive) return;
    u.alive = false;
    u.hp = 0;
    spawnSiegeParticles(u.x, u.y, '#d63636', 7, 42);
    spawnSiegeParticles(u.x, u.y, '#ffd770', 3, 28);
    siegeAnim.corpses.push({
      x: u.x,
      y: u.y,
      kind: u.kind,
      faction: u.faction,
      flip: Math.random() < 0.5 ? 1 : -1
    });
  }

  function spawnSallyDefenders(plan, count, faction) {
    var gates = plan.activeGates.length ? plan.activeGates : [{ r: 4, c: 4 }, { r: 5, c: 5 }];
    for (var i = 0; i < count; i++) {
      var g = gates[i % gates.length];
      var pos = fieldCenterPx(g.r, g.c);
      siegeAnim.defenders.push({
        x: pos.x + (Math.random() - 0.5) * 8,
        y: pos.y + (Math.random() - 0.5) * 8,
        homeX: pos.x,
        homeY: pos.y,
        hp: 42,
        life: 4.8 + Math.random() * 1.4,
        speed: 48,
        phase: Math.random() * 6.28,
        faction: faction // 'player' | 'enemy'
      });
    }
  }

  function triggerSiegeBeatBurst(siege, plan) {
    var living = siegeAnim.units.filter(function (u) { return u.alive; });
    if (!living.length) return;

    var ratio = siege.resolved && siege.outcome === 'won'
      ? 0.14
      : Math.max(0.18, siege.strength / Math.max(1, siege.initialStrength));
    var desiredAlive = Math.max(0, Math.round(siegeAnim.units.length * ratio));
    var toFell = Math.max(0, living.length - desiredAlive);
    var killOrder = living.slice().sort(function (a, b) {
      var w = { soldier: 1, archer: 2, knight: 3, ram: 4 };
      return (w[a.kind] || 2) - (w[b.kind] || 2);
    });

    var order = siege.lastOrder || 'hold';
    var shooters = plan.activeTowers.length ? plan.activeTowers : [{ r: 4, c: 4 }, { r: 5, c: 5 }];

    if (order === 'pitch') {
      var sources = plan.activeTowers.concat(plan.contactTiles || []);
      if (!sources.length) sources = [{ r: 4, c: 4 }, { r: 5, c: 5 }];
      for (var p = 0; p < Math.min(9, living.length); p++) {
        var src = fieldCenterPx(sources[p % sources.length].r, sources[p % sources.length].c);
        var tgt = living[p % living.length];
        siegeAnim.projectiles.push({
          kind: 'pitch',
          sx: src.x, sy: src.y,
          tx: tgt.x, ty: tgt.y,
          t: 0, dur: 0.45 + Math.random() * 0.25,
          targetUnit: tgt,
          dmg: 28
        });
      }
      (plan.contactTiles || []).forEach(function (ct) {
        var cp = fieldCenterPx(ct.r, ct.c);
        siegeAnim.fires.push({ x: cp.x + (Math.random() - 0.5) * 10, y: cp.y + (Math.random() - 0.5) * 10, life: 5.0 });
      });
    } else if (order === 'sally') {
      spawnSallyDefenders(plan, plan.activeGates.length ? 7 : 4, 'player');
    } else {
      for (var v = 0; v < Math.min(12, living.length); v++) {
        var ts = fieldCenterPx(shooters[v % shooters.length].r, shooters[v % shooters.length].c);
        var tu = living[v % living.length];
        siegeAnim.projectiles.push({
          kind: 'arrow',
          sx: ts.x, sy: ts.y,
          tx: tu.x, ty: tu.y,
          t: 0, dur: 0.34 + Math.random() * 0.2,
          targetUnit: tu,
          dmg: 18
        });
      }
    }

    for (var f = 0; f < toFell && f < killOrder.length; f++) {
      var victim = killOrder[f];
      var sh = fieldCenterPx(shooters[f % shooters.length].r, shooters[f % shooters.length].c);
      siegeAnim.projectiles.push({
        kind: order === 'pitch' ? 'pitch' : 'arrow',
        sx: sh.x, sy: sh.y,
        tx: victim.x, ty: victim.y,
        t: 0, dur: 0.24 + f * 0.05,
        targetUnit: victim,
        dmg: 999
      });
    }

    if (siege.resolved) {
      if (siege.outcome === 'won') {
        siegeAnim.units.forEach(function (u) {
          if (u.alive) u.routing = true;
        });
        var kc = fieldCenterPx(4.5, 4.5);
        spawnSiegeParticles(kc.x, kc.y, '#ffe37a', 28, 60);
      } else if (siege.outcome === 'lost') {
        siegeAnim.units.forEach(function (u) {
          if (u.alive) u.targetIdx = u.path.length - 1;
        });
        var kp = fieldCenterPx(4.5, 4.5);
        siegeAnim.fires.push({ x: kp.x - 10, y: kp.y - 6, life: 99 }, { x: kp.x + 10, y: kp.y + 8, life: 99 });
      }
    }
  }

  function triggerOffensiveBeat(report, beatNum) {
    if (siegeAnim.mode !== 'attack' || !siegeAnim.plan) return;
    siegeAnim.battleBeat = beatNum;
    var plan = siegeAnim.plan;
    var living = siegeAnim.units.filter(function (u) { return u.alive; });
    var shooters = plan.activeTowers.length ? plan.activeTowers : [{ r: 4, c: 4 }, { r: 5, c: 5 }];
    var lossFrac = Math.min(0.85, (report.playerLosses || 0) / Math.max(1, report.committed || 20));

    if (beatNum === 2) {
      // Beat 2: Rams at the Gate — rival towers pour arrows & boiling pitch on our rams & soldiers
      for (var p = 0; p < Math.min(8, living.length); p++) {
        var src = fieldCenterPx(shooters[p % shooters.length].r, shooters[p % shooters.length].c);
        var tgt = living[p % living.length];
        siegeAnim.projectiles.push({
          kind: p % 2 === 0 ? 'pitch' : 'enemy_arrow',
          sx: src.x, sy: src.y,
          tx: tgt.x, ty: tgt.y,
          t: 0, dur: 0.36 + p * 0.04,
          targetUnit: tgt,
          dmg: p < Math.round(living.length * lossFrac * 0.45) ? 999 : 14
        });
      }
      (plan.contactTiles || []).forEach(function (ct) {
        var cp = fieldCenterPx(ct.r, ct.c);
        spawnSiegeParticles(cp.x, cp.y, '#e8c47a', 14, 46);
      });
    } else if (beatNum === 3) {
      // Beat 3: Steel in the Bailey
      if (report.won) {
        // Breach rival gatehouse/wall tiles into rubble and surge into the bailey!
        (plan.contactTiles || []).forEach(function (ct) {
          siegeAnim.breachedKeys[ct.r + ',' + ct.c] = true;
          var bp = fieldCenterPx(ct.r, ct.c);
          spawnSiegeParticles(bp.x, bp.y, '#d6c4a0', 18, 56);
          siegeAnim.fires.push({ x: bp.x, y: bp.y, life: 6.5 });
        });
        siegeAnim.units.forEach(function (u) {
          if (u.alive && u.kind !== 'archer') {
            u.targetIdx = u.path.length - 1;
          }
        });
        // Spawn enemy defenders inside courtyard who clash and fall
        spawnSallyDefenders(plan, 6, 'enemy');
        // Fell remaining player losses proportionally
        var targetAliveWin = Math.max(4, Math.round(siegeAnim.units.length * (1 - lossFrac)));
        var extraFell = Math.max(0, living.length - targetAliveWin);
        for (var i = 0; i < extraFell && i < living.length; i++) {
          if (living[i].kind !== 'ram') fellSiegeUnit(living[i]);
        }
      } else {
        // Rival cavalry countercharge!
        spawnSallyDefenders(plan, 8, 'enemy');
        var targetAliveLoss = Math.max(3, Math.round(siegeAnim.units.length * (1 - lossFrac)));
        var toDrop = Math.max(0, living.length - targetAliveLoss);
        for (var j = 0; j < toDrop && j < living.length; j++) {
          var sTile = fieldCenterPx(shooters[j % shooters.length].r, shooters[j % shooters.length].c);
          siegeAnim.projectiles.push({
            kind: 'enemy_arrow',
            sx: sTile.x, sy: sTile.y,
            tx: living[j].x, ty: living[j].y,
            t: 0, dur: 0.25 + j * 0.04,
            targetUnit: living[j],
            dmg: 999
          });
        }
      }
    } else if (beatNum >= 4) {
      // Beat 4: Capture or Repulse
      if (report.won) {
        // Clear remaining enemy defenders into corpses and burst golden victory sparks over the Keep
        siegeAnim.defenders.forEach(function (df) {
          siegeAnim.corpses.push({ x: df.x, y: df.y, kind: 'soldier', faction: 'enemy', flip: 1 });
          spawnSiegeParticles(df.x, df.y, '#d63636', 6, 36);
        });
        siegeAnim.defenders = [];
        var keepC = fieldCenterPx(4.5, 4.5);
        spawnSiegeParticles(keepC.x, keepC.y, '#ffe67a', 34, 68);
        spawnSiegeParticles(keepC.x, keepC.y, '#5a94e8', 18, 52);
      } else {
        // Player survivors withdraw back across the outer countryside
        siegeAnim.units.forEach(function (u) {
          if (u.alive) u.routing = true;
        });
      }
    }
  }

  function updateSiegeSim(dt) {
    siegeAnim.elapsed += dt;
    var plan = siegeAnim.plan;
    var grid = siegeAnim.grid;
    if (!plan || !grid) return;

    var isAttack = siegeAnim.mode === 'attack';
    var siege = siegeAnim.siegeRef;
    var beatProgress;
    if (isAttack) {
      beatProgress = siegeAnim.battleBeat >= 3 ? 1.0 : (siegeAnim.battleBeat === 2 ? 0.85 : 0.56);
    } else {
      beatProgress = siege && siege.resolved
        ? (siege.outcome === 'lost' ? 1.0 : 0.75)
        : Math.min(1.0, ((siege ? siege.beat : 1) + 0.45) / Math.max(1, (siege ? siege.maxBeats : 3)));
    }

    var centerPx = fieldCenterPx(4.5, 4.5);

    // 1. Update attacking units
    for (var i = 0; i < siegeAnim.units.length; i++) {
      var u = siegeAnim.units[i];
      if (!u.alive) continue;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.delay > 0) { u.delay -= dt; continue; }
      u.animPhase += dt * (u.kind === 'ram' ? 4 : 9);

      var maxAllowedIdx = u.routing
        ? 0
        : Math.min(u.targetIdx, Math.max(1, Math.round(u.targetIdx * beatProgress) + (u.kind === 'archer' ? 0 : 1)));
      if (maxAllowedIdx > u.targetIdx) maxAllowedIdx = u.targetIdx;

      var yardR = Math.floor(u.y / TILE_PX) - YARD_OFFSET;
      var yardC = Math.floor(u.x / TILE_PX) - YARD_OFFSET;
      var inYard = yardR >= 0 && yardR < 10 && yardC >= 0 && yardC < 10;
      var curCell = inYard ? grid[yardR][yardC] : null;
      var inMoat = curCell && curCell.type === 'moat' && !curCell.underConstruction;
      if (inMoat && Math.random() < dt * 2.5) {
        spawnSiegeParticles(u.x, u.y + 3, '#9ad7f5', 2, 16);
      }
      var spd = u.speed * (inMoat ? 0.55 : 1.0) * (u.routing ? 1.45 : 1.0);

      var wp = u.path[u.waypoint] || u.path[0];
      var destPt = fieldCenterPx(wp.r, wp.c);
      var dx = (destPt.x + u.ox) - u.x;
      var dy = (destPt.y + u.oy) - u.y;
      var dist = Math.hypot(dx, dy);

      if (dist > 2.2) {
        u.x += (dx / dist) * Math.min(dist, spd * dt);
        u.y += (dy / dist) * Math.min(dist, spd * dt);
      } else {
        if (u.routing) {
          if (u.waypoint > 0) u.waypoint--;
          else {
            u.x += (u.x < centerPx.x ? -spd : spd) * dt;
            u.y += (u.y < centerPx.y ? -spd : spd) * dt;
          }
        } else if (u.waypoint < maxAllowedIdx) {
          u.waypoint++;
        } else {
          // Engaged at wall / keep / firing position
          u.fireCd -= dt;
          if (u.fireCd <= 0) {
            if (u.kind === 'archer') {
              u.fireCd = 1.25 + Math.random() * 0.9;
              var col = plan.columns[u.colIdx];
              var aim = col && col.blockedAt ? fieldCenterPx(col.blockedAt.r, col.blockedAt.c) : centerPx;
              siegeAnim.projectiles.push({
                kind: isAttack ? 'arrow' : 'enemy_arrow',
                sx: u.x, sy: u.y,
                tx: aim.x + (Math.random() - 0.5) * 14,
                ty: aim.y + (Math.random() - 0.5) * 14,
                t: 0, dur: 0.42,
                targetUnit: null, dmg: 0
              });
            } else if (u.kind === 'ram') {
              u.fireCd = 1.15;
              var col2 = plan.columns[u.colIdx];
              var hitPos = col2 && col2.blockedAt ? fieldCenterPx(col2.blockedAt.r, col2.blockedAt.c) : centerPx;
              spawnSiegeParticles((u.x + hitPos.x) * 0.5, (u.y + hitPos.y) * 0.5, '#e8c47a', 6, 34);
            } else {
              u.fireCd = 0.85 + Math.random() * 0.7;
              spawnSiegeParticles(u.x, u.y - 3, '#fff0b3', 3, 24);
            }
          }
        }
      }
    }

    // 2. Continuous fortress tower/keep arrow fire against advancing attackers
    var fortressFallen = isAttack
      ? (siegeAnim.battleReport && siegeAnim.battleReport.won && siegeAnim.battleBeat >= 4)
      : (siege && siege.resolved && siege.outcome === 'lost');

    siegeAnim.towerCooldown -= dt;
    if (siegeAnim.towerCooldown <= 0 && !fortressFallen) {
      siegeAnim.towerCooldown = Math.max(0.28, 0.70 - plan.activeTowers.length * 0.07);
      var targets = siegeAnim.units.filter(function (u) { return u.alive && u.delay <= 0 && !u.routing; });
      if (targets.length) {
        var towers = plan.activeTowers.length ? plan.activeTowers : [{ r: 4, c: 4 }, { r: 5, c: 5 }];
        var tTile = towers[Math.floor(Math.random() * towers.length)];
        var origin = fieldCenterPx(tTile.r, tTile.c);
        var chosen = targets[Math.floor(Math.random() * targets.length)];

        var minKeep;
        if (isAttack) {
          var lFrac = Math.min(0.75, (siegeAnim.battleReport.playerLosses || 0) / Math.max(1, siegeAnim.battleReport.committed || 20));
          minKeep = Math.max(5, Math.round(siegeAnim.units.length * (1 - lFrac * 0.65)));
        } else {
          minKeep = siege && siege.resolved && siege.outcome === 'won'
            ? 0
            : Math.max(4, Math.round(siegeAnim.units.length * (siege.strength / Math.max(1, siege.initialStrength)) * 0.82));
        }
        siegeAnim.projectiles.push({
          kind: isAttack ? 'enemy_arrow' : 'arrow',
          sx: origin.x, sy: origin.y,
          tx: chosen.x, ty: chosen.y,
          t: 0, dur: 0.36,
          targetUnit: chosen,
          dmg: targets.length > minKeep ? 14 : 4,
          nonLethal: targets.length <= minKeep
        });
      }
    }

    // 3. Sallying / Courtyard Defenders
    for (var d = siegeAnim.defenders.length - 1; d >= 0; d--) {
      var def = siegeAnim.defenders[d];
      def.life -= dt;
      def.phase += dt * 11;
      if (def.life <= 0) {
        siegeAnim.defenders.splice(d, 1);
        continue;
      }
      var nearest = null;
      var bestD = 9999;
      if (def.life > 1.0) {
        for (var ui = 0; ui < siegeAnim.units.length; ui++) {
          var eu = siegeAnim.units[ui];
          if (!eu.alive || eu.routing) continue;
          var dd = Math.hypot(eu.x - def.x, eu.y - def.y);
          if (dd < bestD) { bestD = dd; nearest = eu; }
        }
      }
      var tx = nearest ? nearest.x : def.homeX;
      var ty = nearest ? nearest.y : def.homeY;
      var ddx = tx - def.x;
      var ddy = ty - def.y;
      var ddist = Math.hypot(ddx, ddy);
      if (ddist > 5) {
        def.x += (ddx / ddist) * Math.min(ddist, def.speed * dt);
        def.y += (ddy / ddist) * Math.min(ddist, def.speed * dt);
      } else if (nearest) {
        spawnSiegeParticles((def.x + nearest.x) * 0.5, (def.y + nearest.y) * 0.5, '#fff4b8', 4, 34);
        if (isAttack && siegeAnim.battleReport && siegeAnim.battleReport.won) {
          // Player knights overwhelm enemy garrison defenders in the bailey
          def.hp -= 46 * dt;
          if (def.hp <= 0) {
            siegeAnim.corpses.push({ x: def.x, y: def.y, kind: 'soldier', faction: 'enemy', flip: 1 });
            spawnSiegeParticles(def.x, def.y, '#d63636', 7, 36);
            siegeAnim.defenders.splice(d, 1);
          }
        } else {
          nearest.hitFlash = 0.25;
          nearest.hp -= 38 * dt;
          if (nearest.hp <= 0) fellSiegeUnit(nearest);
        }
      }
    }

    // 4. Projectiles
    for (var p = siegeAnim.projectiles.length - 1; p >= 0; p--) {
      var pr = siegeAnim.projectiles[p];
      pr.t += dt / pr.dur;
      if (pr.t >= 1) {
        if (pr.kind === 'pitch') {
          spawnSiegeParticles(pr.tx, pr.ty, '#ff8826', 10, 48);
          spawnSiegeParticles(pr.tx, pr.ty, '#ffe26a', 6, 30);
          siegeAnim.fires.push({ x: pr.tx, y: pr.ty, life: 2.8 });
        } else {
          spawnSiegeParticles(pr.tx, pr.ty, pr.kind === 'arrow' ? '#ffe580' : '#ff9070', 3, 24);
        }
        if (pr.targetUnit && pr.targetUnit.alive) {
          pr.targetUnit.hitFlash = 0.22;
          pr.targetUnit.hp -= pr.dmg;
          if (pr.targetUnit.hp <= 0 && !pr.nonLethal) {
            fellSiegeUnit(pr.targetUnit);
          } else if (pr.targetUnit.hp <= 2 && pr.nonLethal) {
            pr.targetUnit.hp = 6;
          }
        }
        siegeAnim.projectiles.splice(p, 1);
      }
    }

    // 5. Particles & Fires
    for (var k = siegeAnim.particles.length - 1; k >= 0; k--) {
      var pt = siegeAnim.particles[k];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) siegeAnim.particles.splice(k, 1);
    }
    for (var fi = siegeAnim.fires.length - 1; fi >= 0; fi--) {
      siegeAnim.fires[fi].life -= dt;
      if (siegeAnim.fires[fi].life <= 0) siegeAnim.fires.splice(fi, 1);
    }
  }

  function drawPixelUnit(ctx, u) {
    var x = Math.round(u.x);
    var y = Math.round(u.y + Math.sin(u.animPhase) * (u.kind === 'ram' ? 0.5 : 1.1));
    var flash = u.hitFlash > 0;
    var tunic = flash ? '#ffffff' : (u.faction === 'player' ? '#2c60b8' : (u.faction === 'crusade' ? '#e8e0cc' : '#a82228'));
    var trim = flash ? '#ffffff' : (u.faction === 'player' ? '#f2cc62' : (u.faction === 'crusade' ? '#c42424' : '#e0b24a'));
    var plume = u.faction === 'player' ? '#f2cc62' : '#e03636';

    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(x - 4, y + 3, 8, 3);

    if (u.kind === 'ram') {
      ctx.fillStyle = '#3b2514';
      ctx.fillRect(x - 9, y - 5, 18, 9);
      ctx.fillStyle = '#754c28';
      ctx.fillRect(x - 8, y - 4, 16, 7);
      ctx.fillStyle = u.faction === 'player' ? '#3668ba' : '#9c6c3b';
      ctx.fillRect(x - 8, y - 4, 16, 2);
      ctx.fillStyle = '#cfd6e0';
      ctx.fillRect(x - 3, y - 7, 6, 3);
      ctx.fillStyle = '#1d140e';
      ctx.fillRect(x - 10, y - 3, 2, 3);
      ctx.fillRect(x + 8, y - 3, 2, 3);
      ctx.fillRect(x - 10, y + 2, 2, 3);
      ctx.fillRect(x + 8, y + 2, 2, 3);
      return;
    }

    if (u.kind === 'knight') {
      ctx.fillStyle = flash ? '#ffffff' : '#9aa4b2';
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = tunic;
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillStyle = flash ? '#ffffff' : '#d8e0ea';
      ctx.fillRect(x - 2, y - 6, 4, 3);
      ctx.fillStyle = plume;
      ctx.fillRect(x - 1, y - 8, 3, 2);
      ctx.fillStyle = trim;
      ctx.fillRect(x - 5, y - 3, 3, 5);
      ctx.fillStyle = '#e6eef5';
      ctx.fillRect(x + 3, y - 7, 1, 8);
      return;
    }

    if (u.kind === 'archer') {
      ctx.fillStyle = flash ? '#ffffff' : (u.faction === 'player' ? '#244b7a' : '#3a4a2c');
      ctx.fillRect(x - 2, y - 2, 4, 5);
      ctx.fillStyle = tunic;
      ctx.fillRect(x - 2, y - 5, 4, 3);
      ctx.fillStyle = '#f2c9a0';
      ctx.fillRect(x - 1, y - 4, 2, 2);
      ctx.fillStyle = '#c89b54';
      ctx.fillRect(x + 2, y - 5, 1, 6);
      ctx.fillRect(x + 3, y - 4, 1, 4);
      return;
    }

    // Foot Soldier
    ctx.fillStyle = tunic;
    ctx.fillRect(x - 2, y - 2, 4, 5);
    ctx.fillStyle = flash ? '#ffffff' : '#8e96a3';
    ctx.fillRect(x - 3, y - 5, 6, 2);
    ctx.fillStyle = '#f0c79e';
    ctx.fillRect(x - 1, y - 3, 2, 1);
    ctx.fillStyle = trim;
    ctx.fillRect(x - 4, y - 2, 2, 4);
    ctx.fillStyle = '#d6dce6';
    ctx.fillRect(x + 2, y - 7, 1, 9);
  }

  function drawSiegeCamp(ctx, camp, attackerFaction) {
    var tx = Math.round(camp.x);
    var ty = Math.round(camp.y);
    var tentMain = attackerFaction === 'player' ? '#2b59a8' : (attackerFaction === 'crusade' ? '#e6dec8' : '#8f2226');
    var tentStripe = attackerFaction === 'player' ? '#ecc75b' : (attackerFaction === 'crusade' ? '#bf2424' : '#d6a442');

    // Medieval pavilion tent
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(tx - 11, ty + 4, 22, 5);
    ctx.fillStyle = tentMain;
    ctx.fillRect(tx - 10, ty - 4, 20, 10);
    ctx.fillStyle = tentStripe;
    ctx.fillRect(tx - 4, ty - 4, 8, 10);
    // Pointed roof
    ctx.fillStyle = tentMain;
    ctx.fillRect(tx - 8, ty - 7, 16, 3);
    ctx.fillRect(tx - 5, ty - 10, 10, 3);
    ctx.fillRect(tx - 2, ty - 12, 4, 2);
    // Tent entrance shadow
    ctx.fillStyle = '#1b1412';
    ctx.fillRect(tx - 2, ty, 4, 6);

    // Waving war banner next to tent
    var bx = Math.round(camp.bx);
    var by = Math.round(camp.by);
    var wave = Math.round(Math.sin(siegeAnim.elapsed * 6 + bx) * 1.4);
    ctx.fillStyle = '#5c3c22';
    ctx.fillRect(bx, by - 14, 2, 18);
    ctx.fillStyle = tentMain;
    ctx.fillRect(bx + 2, by - 13, 10, 6);
    ctx.fillStyle = tentStripe;
    ctx.fillRect(bx + 4, by - 11 + (wave > 0 ? 1 : 0), 6, 2);

    // Tiny flickering campfire
    var flk = Math.sin(siegeAnim.elapsed * 16 + tx) > 0 ? 1 : 0;
    ctx.fillStyle = '#402c1b';
    ctx.fillRect(tx + 12, ty + 3, 5, 3);
    ctx.fillStyle = '#f27824';
    ctx.fillRect(tx + 13, ty + 1 - flk, 3, 3);
    ctx.fillStyle = '#ffe57a';
    ctx.fillRect(tx + 14, ty + 1, 1, 2);
  }

  function drawCountrysideScenery(ctx, item) {
    var x = item.c * TILE_PX + 16;
    var y = item.r * TILE_PX + 16;
    if (item.kind === 'rock') {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(x - 6, y + 3, 12, 4);
      ctx.fillStyle = '#666c75';
      ctx.fillRect(x - 6, y - 2, 12, 6);
      ctx.fillStyle = '#8b939e';
      ctx.fillRect(x - 4, y - 4, 8, 4);
      return;
    }
    // Pixel-art medieval pine/oak tree
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x - 6, y + 5, 13, 4);
    ctx.fillStyle = '#4f331c';
    ctx.fillRect(x - 2, y + 1, 4, 6);
    ctx.fillStyle = '#1f4222';
    ctx.fillRect(x - 8, y - 4, 16, 7);
    ctx.fillStyle = '#2d5c2f';
    ctx.fillRect(x - 6, y - 9, 12, 7);
    ctx.fillStyle = '#457a41';
    ctx.fillRect(x - 4, y - 12, 8, 4);
  }

  function drawKeepBanner(ctx, ownerIsPlayer) {
    var cx = (4 + YARD_OFFSET) * TILE_PX + 32;
    var cy = (4 + YARD_OFFSET) * TILE_PX + 4;
    var wave = Math.round(Math.sin(siegeAnim.elapsed * 6) * 1.2);
    ctx.fillStyle = '#382515';
    ctx.fillRect(cx - 1, cy - 16, 2, 18);
    ctx.fillStyle = ownerIsPlayer ? '#2b59a8' : '#9c1f24';
    ctx.fillRect(cx + 1, cy - 15, 13, 8);
    ctx.fillStyle = '#f2cc62';
    ctx.fillRect(cx + 4, cy - 13 + (wave > 0 ? 1 : 0), 7, 3);
  }

  function drawSiegeFrame() {
    var ctx = siegeAnim.ctx;
    var grid = siegeAnim.grid;
    var plan = siegeAnim.plan;
    if (!ctx || !grid || !plan) return;

    var isAttack = siegeAnim.mode === 'attack';
    var attackerFaction = isAttack ? 'player' : (siegeAnim.siegeRef && siegeAnim.siegeRef.isCrusade ? 'crusade' : 'enemy');
    var grassImg = getSiegeTileImg('./assets/tiles/grass.png');
    var grassAltImg = getSiegeTileImg('./assets/tiles/grass_alt.png');
    var rubbleImg = getSiegeTileImg('./assets/tiles/rubble.png');

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#24351c';
    ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);

    // 1. Outer 14x14 countryside ring + dirt approach roads
    for (var fr = 0; fr < FIELD_TILES; fr++) {
      for (var fc = 0; fc < FIELD_TILES; fc++) {
        var inYard = fr >= YARD_OFFSET && fr < YARD_OFFSET + 10 && fc >= YARD_OFFSET && fc < YARD_OFFSET + 10;
        if (inYard) continue;
        var gImg = ((fr + fc) % 3 === 0) ? grassAltImg : grassImg;
        if (gImg.complete && gImg.naturalWidth > 0) {
          ctx.drawImage(gImg, fc * TILE_PX, fr * TILE_PX, TILE_PX, TILE_PX);
        } else {
          ctx.fillStyle = ((fr + fc) % 2 === 0) ? '#2f4524' : '#293e20';
          ctx.fillRect(fc * TILE_PX, fr * TILE_PX, TILE_PX, TILE_PX);
        }
        // Subtle darker countryside vignette outside castle perimeter
        ctx.fillStyle = 'rgba(14, 22, 12, 0.24)';
        ctx.fillRect(fc * TILE_PX, fr * TILE_PX, TILE_PX, TILE_PX);

        if (siegeAnim.roadTiles[fr + ',' + fc]) {
          ctx.fillStyle = 'rgba(128, 98, 64, 0.58)';
          ctx.fillRect(fc * TILE_PX + 5, fr * TILE_PX + 2, 22, 28);
          ctx.fillStyle = 'rgba(92, 68, 42, 0.55)';
          ctx.fillRect(fc * TILE_PX + 8, fr * TILE_PX + 8, 5, 4);
          ctx.fillRect(fc * TILE_PX + 17, fr * TILE_PX + 18, 6, 4);
        }
      }
    }

    // 2. Subtle border delineating the 10x10 Castle Yard perimeter inside the 14x14 battlefield
    ctx.strokeStyle = 'rgba(218, 184, 102, 0.32)';
    ctx.lineWidth = 1;
    ctx.strokeRect(YARD_OFFSET * TILE_PX + 0.5, YARD_OFFSET * TILE_PX + 0.5, 10 * TILE_PX - 1, 10 * TILE_PX - 1);

    // 3. Central 10x10 Castle tiles (offset by +2, +2)
    for (var r = 0; r < KC.Castle.GRID_SIZE; r++) {
      for (var c = 0; c < KC.Castle.GRID_SIZE; c++) {
        var px = (c + YARD_OFFSET) * TILE_PX;
        var py = (r + YARD_OFFSET) * TILE_PX;
        var cell = grid[r][c];
        var breached = !!siegeAnim.breachedKeys[r + ',' + c];
        var img = breached ? rubbleImg : getSiegeTileImg(getTileSpritePath(grid, r, c));
        if (img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px, py, TILE_PX, TILE_PX);
        } else {
          ctx.fillStyle = (cell.type === 'wall' || cell.type === 'tower' || cell.type === 'gatehouse') ? '#7d838c' : (cell.type === 'moat' ? '#2c688a' : '#3c522f');
          ctx.fillRect(px, py, TILE_PX, TILE_PX);
          if (cell.type === 'wall' || cell.type === 'tower' || cell.type === 'gatehouse') {
            ctx.fillStyle = '#555a63';
            ctx.fillRect(px + 2, py + 2, TILE_PX - 4, TILE_PX - 4);
            ctx.fillStyle = '#9aa1ab';
            ctx.fillRect(px + 4, py + 4, TILE_PX - 8, 6);
          }
        }
        if (!breached && cell.underConstruction && cell.type !== 'keep') {
          var scImg = getSiegeTileImg('./assets/tiles/scaffold_overlay.png');
          if (scImg.complete && scImg.naturalWidth > 0) {
            ctx.drawImage(scImg, px, py, TILE_PX, TILE_PX);
          }
        }
        if (!breached && cell.type === 'moat' && !cell.underConstruction) {
          var wave = Math.floor((siegeAnim.elapsed * 3 + r + c) % 4);
          ctx.fillStyle = 'rgba(175, 224, 248, 0.35)';
          ctx.fillRect(px + 4 + wave * 4, py + 10, 8, 2);
          ctx.fillRect(px + 14 - wave * 3, py + 22, 9, 2);
        }
      }
    }

    // 4. Central 2x2 Keep + Ownership Banner
    var keepImg = getSiegeTileImg('./assets/tiles/keep_' + siegeAnim.keepTier + '.png');
    var kPx = (4 + YARD_OFFSET) * TILE_PX;
    var kPy = (4 + YARD_OFFSET) * TILE_PX;
    if (keepImg.complete && keepImg.naturalWidth > 0) {
      ctx.drawImage(keepImg, kPx, kPy, 64, 64);
    } else {
      var kFallback = getSiegeTileImg('./assets/tiles/keep_1.png');
      if (kFallback.complete && kFallback.naturalWidth > 0) {
        ctx.drawImage(kFallback, kPx, kPy, 64, 64);
      } else {
        ctx.fillStyle = '#6f7580';
        ctx.fillRect(kPx + 4, kPy + 4, 56, 56);
        ctx.fillStyle = '#9aa1ad';
        ctx.fillRect(kPx + 10, kPy + 10, 44, 44);
      }
    }
    var keepOwnedByPlayer = !isAttack
      ? !(siegeAnim.siegeRef && siegeAnim.siegeRef.resolved && siegeAnim.siegeRef.outcome === 'lost')
      : !!(siegeAnim.battleReport && siegeAnim.battleReport.won && siegeAnim.battleBeat >= 4);
    drawKeepBanner(ctx, keepOwnedByPlayer);

    // 5. Countryside trees, boulders & siege camps
    for (var si = 0; si < siegeAnim.scenery.length; si++) {
      drawCountrysideScenery(ctx, siegeAnim.scenery[si]);
    }
    for (var ci0 = 0; ci0 < siegeAnim.camps.length; ci0++) {
      drawSiegeCamp(ctx, siegeAnim.camps[ci0], attackerFaction);
    }

    // 6. Assault route tint & wall impact highlights
    ctx.fillStyle = isAttack ? 'rgba(62, 126, 218, 0.14)' : 'rgba(210, 56, 46, 0.15)';
    plan.columns.forEach(function (col) {
      var stop = col.blockedAt ? col.blockedAt.pathIndex : col.path.length - 1;
      for (var i = 0; i <= stop && i < col.path.length; i++) {
        ctx.fillRect((col.path[i].c + YARD_OFFSET) * TILE_PX + 2, (col.path[i].r + YARD_OFFSET) * TILE_PX + 2, 28, 28);
      }
    });
    var pulse = 0.45 + 0.4 * Math.sin(siegeAnim.elapsed * 7);
    ctx.strokeStyle = 'rgba(255, 184, 72, ' + pulse.toFixed(2) + ')';
    ctx.lineWidth = 2;
    (plan.contactTiles || []).forEach(function (ct) {
      if (!siegeAnim.breachedKeys[ct.r + ',' + ct.c]) {
        ctx.strokeRect((ct.c + YARD_OFFSET) * TILE_PX + 1, (ct.r + YARD_OFFSET) * TILE_PX + 1, 30, 30);
      }
    });

    ctx.strokeStyle = isAttack ? 'rgba(255, 124, 112, 0.55)' : 'rgba(255, 232, 118, 0.55)';
    plan.activeTowers.forEach(function (tw) {
      ctx.strokeRect((tw.c + YARD_OFFSET) * TILE_PX + 2, (tw.r + YARD_OFFSET) * TILE_PX + 2, 28, 28);
    });

    // 7. Fallen Corpses
    for (var ci = 0; ci < siegeAnim.corpses.length; ci++) {
      var cp = siegeAnim.corpses[ci];
      var cx = Math.round(cp.x);
      var cy = Math.round(cp.y);
      ctx.fillStyle = 'rgba(130, 18, 22, 0.65)';
      ctx.fillRect(cx - 4, cy + 1, 9, 4);
      ctx.fillStyle = cp.faction === 'player' ? '#244b8f' : (cp.faction === 'crusade' ? '#c8bfa8' : '#7a191e');
      ctx.fillRect(cx - 4, cy, 7, 3);
      ctx.fillStyle = '#8b93a0';
      ctx.fillRect(cx + (cp.flip > 0 ? 3 : -5), cy, 2, 2);
    }

    // 8. Fires / Boiling Pitch pools
    for (var fi = 0; fi < siegeAnim.fires.length; fi++) {
      var f = siegeAnim.fires[fi];
      var flk = Math.sin(siegeAnim.elapsed * 18 + fi) * 2;
      ctx.fillStyle = 'rgba(232, 86, 26, 0.85)';
      ctx.fillRect(Math.round(f.x - 5), Math.round(f.y - 3), 10, 6);
      ctx.fillStyle = '#ffe169';
      ctx.fillRect(Math.round(f.x - 3), Math.round(f.y - 5 + flk * 0.5), 6, 5);
    }

    // 9. Attacking Units (sorted by Y)
    var sorted = siegeAnim.units.filter(function (u) { return u.alive && u.delay <= 0; });
    sorted.sort(function (a, b) { return a.y - b.y; });
    for (var ui = 0; ui < sorted.length; ui++) {
      drawPixelUnit(ctx, sorted[ui]);
    }

    // 10. Sallying Defenders (blue-and-gold when defending, crimson-and-gold when enemy countercharges)
    for (var di = 0; di < siegeAnim.defenders.length; di++) {
      var df = siegeAnim.defenders[di];
      var dx = Math.round(df.x);
      var dy = Math.round(df.y + Math.sin(df.phase) * 1.2);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(dx - 4, dy + 3, 8, 3);
      ctx.fillStyle = df.faction === 'player' ? '#2d5fb3' : '#a82228';
      ctx.fillRect(dx - 3, dy - 3, 6, 6);
      ctx.fillStyle = df.faction === 'player' ? '#f2cc66' : '#e0b24a';
      ctx.fillRect(dx - 5, dy - 3, 3, 5);
      ctx.fillStyle = '#e8eef5';
      ctx.fillRect(dx - 2, dy - 6, 4, 3);
      ctx.fillRect(dx + 3, dy - 7, 1, 7);
    }

    // 11. Projectiles
    for (var pi = 0; pi < siegeAnim.projectiles.length; pi++) {
      var pr = siegeAnim.projectiles[pi];
      var t = Math.min(1, pr.t);
      var px = pr.sx + (pr.tx - pr.sx) * t;
      var arc = Math.sin(t * Math.PI) * (pr.kind === 'pitch' ? 26 : 16);
      var py = pr.sy + (pr.ty - pr.sy) * t - arc;
      if (pr.kind === 'pitch') {
        ctx.fillStyle = '#ff6a1a';
        ctx.fillRect(Math.round(px - 3), Math.round(py - 3), 6, 6);
        ctx.fillStyle = '#fff08a';
        ctx.fillRect(Math.round(px - 1), Math.round(py - 1), 3, 3);
      } else {
        var ang = Math.atan2(pr.ty - pr.sy, pr.tx - pr.sx);
        ctx.strokeStyle = pr.kind === 'arrow' ? '#ffe680' : '#ff7b6b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(ang) * 4, py - Math.sin(ang) * 4);
        ctx.lineTo(px + Math.cos(ang) * 4, py + Math.sin(ang) * 4);
        ctx.stroke();
      }
    }

    // 12. Particles
    for (var ki = 0; ki < siegeAnim.particles.length; ki++) {
      var pt = siegeAnim.particles[ki];
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }
  }

  function siegeAnimLoop(ts) {
    if (!siegeAnim.canvas || !document.body.contains(siegeAnim.canvas)) {
      stopSiegeCanvas();
      return;
    }
    var dt = siegeAnim.lastTs ? Math.min(0.06, (ts - siegeAnim.lastTs) / 1000) : 0.016;
    siegeAnim.lastTs = ts;
    updateSiegeSim(dt);
    drawSiegeFrame();

    var fallenEl = $('siege-fallen-count');
    if (fallenEl) fallenEl.textContent = String(siegeAnim.corpses.length);

    siegeAnim.rafId = requestAnimationFrame(siegeAnimLoop);
  }

  function mountBattleSiegeCanvas(report, rivalGrid, rivalPlan, keepTier, beatNum) {
    var canvas = $('battle-canvas');
    if (!canvas) return;
    var env = buildBattlefieldScenery(rivalPlan);
    siegeAnim.mode = 'attack';
    siegeAnim.key = 'ATK|' + report.targetName + '|' + report.committed + '|' + (report.won ? 'W' : 'L');
    siegeAnim.canvas = canvas;
    siegeAnim.ctx = canvas.getContext('2d');
    siegeAnim.grid = rivalGrid;
    siegeAnim.plan = rivalPlan;
    siegeAnim.keepTier = keepTier;
    siegeAnim.siegeRef = null;
    siegeAnim.battleReport = report;
    siegeAnim.battleBeat = beatNum || 1;
    siegeAnim.breachedKeys = {};
    siegeAnim.camps = env.camps;
    siegeAnim.scenery = env.scenery;
    siegeAnim.roadTiles = env.roadTiles;
    siegeAnim.units = initSiegeUnits(rivalPlan, 'player');
    siegeAnim.defenders = [];
    siegeAnim.projectiles = [];
    siegeAnim.particles = [];
    siegeAnim.corpses = [];
    siegeAnim.fires = [];
    siegeAnim.elapsed = 0;
    siegeAnim.towerCooldown = 0.35;

    stopSiegeCanvas();
    siegeAnim.lastTs = 0;
    if ($('siege-fallen-count')) $('siege-fallen-count').textContent = '0';
    drawSiegeFrame();
    siegeAnim.rafId = requestAnimationFrame(siegeAnimLoop);
  }

  function mountSiegeCanvas(state, siege, analysis) {
    var canvas = $('siege-canvas');
    if (!canvas) return;
    var plan = siege.plan || KC.Castle.computeSiegePlan(state.castle.grid, siege.isCrusade);
    var siegeKey = ['DEF', siege.attackerName, siege.initialStrength, siege.isDrill ? 'D' : 'R', state.turn].join('|');

    var isNewSiege = (siegeAnim.key !== siegeKey || siegeAnim.mode !== 'defend');
    siegeAnim.mode = 'defend';
    siegeAnim.canvas = canvas;
    siegeAnim.ctx = canvas.getContext('2d');
    siegeAnim.grid = state.castle.grid;
    siegeAnim.siegeRef = siege;
    siegeAnim.battleReport = null;
    siegeAnim.plan = plan;
    siegeAnim.keepTier = analysis.keepTier;

    if (isNewSiege) {
      var env = buildBattlefieldScenery(plan);
      siegeAnim.key = siegeKey;
      siegeAnim.lastBeat = siege.beat;
      siegeAnim.lastOrder = siege.lastOrder || null;
      siegeAnim.lastResolved = !!siege.resolved;
      siegeAnim.breachedKeys = {};
      siegeAnim.camps = env.camps;
      siegeAnim.scenery = env.scenery;
      siegeAnim.roadTiles = env.roadTiles;
      siegeAnim.units = initSiegeUnits(plan, siege.isCrusade ? 'crusade' : 'enemy');
      siegeAnim.defenders = [];
      siegeAnim.projectiles = [];
      siegeAnim.particles = [];
      siegeAnim.corpses = [];
      siegeAnim.fires = [];
      siegeAnim.elapsed = 0;
      siegeAnim.towerCooldown = 0.35;
    } else if (siege.beat !== siegeAnim.lastBeat || !!siege.resolved !== siegeAnim.lastResolved) {
      siegeAnim.lastBeat = siege.beat;
      siegeAnim.lastOrder = siege.lastOrder || null;
      siegeAnim.lastResolved = !!siege.resolved;
      triggerSiegeBeatBurst(siege, plan);
    }

    stopSiegeCanvas();
    siegeAnim.lastTs = 0;
    if ($('siege-fallen-count')) $('siege-fallen-count').textContent = String(siegeAnim.corpses.length);
    drawSiegeFrame();
    siegeAnim.rafId = requestAnimationFrame(siegeAnimLoop);
  }

  function renderSiegeModal(state) {
    var s = state.activeSiege;
    if (!s) return;
    var analysis = KC.Castle.analyze(state.castle.grid);
    var plan = s.plan || KC.Castle.computeSiegePlan(state.castle.grid, s.isCrusade);
    var prefix = s.isDrill ? '⚔ MOCK SIEGE DRILL' : (s.isCrusade ? '✝ PAPAL CRUSADE AT YOUR GATES!' : '⚔ SIEGE OF CROWN MARCH!');
    $('siege-title').textContent = prefix + ' — Beat ' + Math.min(s.beat, s.maxBeats) + '/' + s.maxBeats;

    var strPct = Math.round((s.strength / Math.max(1, s.initialStrength)) * 100);
    var siegeKeyPreview = ['DEF', s.attackerName, s.initialStrength, s.isDrill ? 'D' : 'R', state.turn].join('|');
    var initialFallen = (siegeAnim.mode === 'defend' && siegeAnim.key === siegeKeyPreview) ? siegeAnim.corpses.length : 0;
    var battleCanvasHtml =
      '<div class="siege-mini-wrap">' +
        '<canvas id="siege-canvas" class="siege-canvas pixel-art" width="448" height="448"></canvas>' +
        '<div class="siege-mini-legend">' +
          '<span>⚔ Soldiers · 🛡 Knights · 🏹 Archers</span>' +
          '<span>☠ Fallen: <strong id="siege-fallen-count">' + initialFallen + '</strong></span>' +
          (plan.activeTowers.length ? '<span>🟨 ' + plan.activeTowers.length + ' Tower(s)</span>' : '') +
          (plan.exposedColumns > 0 ? '<span style="color:#ff8f7a">⚠ ' + plan.exposedColumns + ' Open Gap(s)!</span>' : '<span style="color:#9ce070">✓ Walls Sealed</span>') +
        '</div>' +
      '</div>';

    var rightCol =
      '<div>' +
        '<div class="siege-bars">' +
          '<div class="siege-meter-box"><strong>' + esc(s.attackerName) + '</strong><div>Strength: ' + s.strength + ' / ' + s.initialStrength + '</div>' +
            '<div class="meter-track" style="width:100%;margin-top:4px;"><div class="meter-fill" style="width:' + strPct + '%;background:#cf4646"></div></div></div>' +
          '<div class="siege-meter-box"><strong>Keep Breach Risk</strong><div>Breach: ' + s.breachProgress + '%</div>' +
            '<div class="meter-track" style="width:100%;margin-top:4px;"><div class="meter-fill" style="width:' + s.breachProgress + '%;background:#e69b38"></div></div></div>' +
        '</div>' +
        '<p style="margin:0 0 0.5rem;font-size:0.9rem;color:#e4d4b0;">Defense: <strong>' + analysis.totalDefense + '</strong> · Garrison: <strong>' + state.manpower.garrison + '</strong> · ' +
          (analysis.keepEnclosed ? 'Enclosure Sealed ✓' : 'Walls Unenclosed ⚠') + ' · ' +
          (analysis.gateSallyReady ? 'Gatehouse Sally Ready ✓' : 'No Gatehouse Sally') + '</p>' +
        '<div class="siege-log">' + s.log.map(function (l) { return '<div>• ' + esc(l) + '</div>'; }).join('') + '</div>';

    if (!s.resolved) {
      rightCol += '<div class="siege-orders">' +
        '<button type="button" class="btn btn-primary" data-sorder="sally">Sally Out ' + (analysis.gateSallyReady ? '(Gate Bonus!)' : '(Risky)') + '</button>' +
        '<button type="button" class="btn btn-gold" data-sorder="pitch"' + (!s.isDrill && state.resources.timber < 10 ? ' disabled' : '') + '>Tower Volley &amp; Pitch' + (s.isDrill ? '' : ' (-10 Wood)') + '</button>' +
        '<button type="button" class="btn btn-secondary" data-sorder="hold">Hold the Ramparts</button>' +
        (s.isDrill
          ? '<button type="button" class="btn btn-ghost" id="btn-siege-cancel-drill">End Mock Drill</button>'
          : (s.isCrusade
              ? '<button type="button" class="btn btn-ghost" disabled>Crusade Refuses Tribute</button>'
              : '<button type="button" class="btn btn-ghost" data-sorder="parley"' + (state.resources.gold < s.tributeCost ? ' disabled' : '') + '>Parley &amp; Pay Tribute (' + s.tributeCost + 'g)</button>')) +
      '</div>';
    }
    rightCol += '</div>';

    $('siege-body').innerHTML = '<div class="siege-grid-layout">' + battleCanvasHtml + rightCol + '</div>';
    $('siege-foot').innerHTML = s.resolved
      ? '<button type="button" class="btn btn-gold" id="btn-siege-done">Return to Castle Yard</button>'
      : '<span style="font-size:0.86rem;color:#c5bba5;">Watch your 14×14 battlefield siege live! Choose your command for Beat ' + s.beat + '.</span>';

    $('siege-body').querySelectorAll('[data-sorder]').forEach(function (b) {
      b.addEventListener('click', function () {
        KC.Game.resolveSiegeOrder(b.getAttribute('data-sorder'));
      });
    });
    if ($('btn-siege-cancel-drill')) {
      $('btn-siege-cancel-drill').addEventListener('click', function () {
        KC.Game.dismissSiege();
        closeModals();
      });
    }
    if ($('btn-siege-done')) {
      $('btn-siege-done').addEventListener('click', function () {
        KC.Game.dismissSiege();
        closeModals();
      });
    }
    openModal('modal-siege');
    mountSiegeCanvas(state, s, analysis);
  }

  function showGameOverModal(res) {
    var state = KC.Game.getState();
    if (!state || !res) return;
    $('gameover-title').textContent = res.title;
    $('gameover-body').innerHTML =
      '<div style="text-align:center;margin-bottom:0.85rem;">' +
        '<div style="font-family:var(--font-display);font-size:1.35rem;color:var(--oak-dk);font-weight:800;">' +
          esc(state.config.rulerName) + ' ' + esc(res.epithet) +
        '</div>' +
        '<div style="font-family:var(--font-pixel);font-size:1.5rem;color:var(--oxblood);">Final Score: ' + res.score + '</div>' +
      '</div>' +
      '<p>' + esc(res.summary) + '</p>' +
      '<div class="summary-grid">' +
        '<div class="summary-stat"><strong>Reign Length:</strong> ' + state.turn + ' seasons (to ' + state.year + ')</div>' +
        '<div class="summary-stat"><strong>Provinces Held:</strong> ' + res.provinces + ' / 7</div>' +
        '<div class="summary-stat"><strong>Central Keep:</strong> Tier ' + res.keepTier + ' (Def ' + res.defense + ')</div>' +
        '<div class="summary-stat"><strong>Run Seed:</strong> ' + esc(state.config.seed) + '</div>' +
      '</div>';
    var endlessBtn = $('btn-go-endless');
    if (endlessBtn) {
      endlessBtn.classList.toggle('hidden', String(res.status || '').indexOf('victory') !== 0);
    }
    openModal('modal-gameover');
  }

  function openHallOfFame() {
    var list = KC.State.loadHallOfFame();
    var body = $('hof-body');
    if (!list.length) {
      body.innerHTML = '<p class="muted-text">No reigns have yet been inscribed in the Hall of Fame. Complete or fall in a campaign to claim your epithet.</p>';
    } else {
      body.innerHTML = '<table class="hof-table"><thead><tr><th>Ruler &amp; Epithet</th><th>Outcome</th><th>Prov</th><th>Score</th></tr></thead><tbody>' +
        list.map(function (e) {
          return '<tr><td><strong>' + esc(e.rulerName) + '</strong> ' + esc(e.epithet) + '<br><small>' + esc(e.houseName) + ' · ' + esc(e.difficulty) + ' · ' + esc(e.seed) + '</small></td>' +
            '<td>' + esc(e.outcome) + '</td><td>' + e.provinces + '/7</td><td><strong>' + e.score + '</strong></td></tr>';
        }).join('') +
      '</tbody></table>';
    }
    openModal('modal-hof');
  }

  function refreshForbiddenModalUi(state) {
    if (!state) return;
    var f = state.flags || {};
    var vAnger = Number(f.hagAnger || 0);
    var vStatus = f.vixenDeparted ? 'DEPARTED' : (f.vixen_unmasked ? 'UNMASKED' : (f.chain_started_hag_vixen ? 'Disguised' : 'Not Met'));
    var bStatus = f.bastardDefected ? 'DEFECTED' : (f.bastard_loyal ? 'LOYAL (' + (f.bastard_status || 'acknowledged') + ')' : (f.chain_started_bastard_son ? 'Met (' + (f.bastard_status || 'unknown') + ')' : 'Not Met'));
    var rivalProv = (f.bastard_rival_id != null && state.provinces && state.provinces[f.bastard_rival_id]) ? state.provinces[f.bastard_rival_id] : null;

    var relEl = $('forbidden-rel-status');
    if (relEl) {
      relEl.innerHTML =
        '<div><strong>Hag / Vixen:</strong> ' + esc(vStatus) + ' · Anger: <strong>' + vAnger + '/3</strong>' +
        (f.vixen_pact ? ' · Pact: ' + esc(f.vixen_pact) : '') + '</div>' +
        '<div><strong>Bastard Son:</strong> ' + esc(bStatus) + ' · Anger: <strong>' + Number(f.bastardAnger || 0) + '</strong>' +
        (rivalProv ? ' · Backed by ' + esc(rivalProv.lordName) : '') + '</div>';
    }
    if ($('btn-cheat-godmode')) $('btn-cheat-godmode').textContent = 'God Mode: ' + (state.godMode ? 'ON' : 'OFF');
    if ($('btn-cheat-reveal')) $('btn-cheat-reveal').textContent = 'Reveal Flags/Intents: ' + (state.revealIntents ? 'ON' : 'OFF');
    if ($('btn-cheat-reveal-hints')) $('btn-cheat-reveal-hints').textContent = 'Reveal Choice Hints & Chains: ' + (state.revealHints ? 'ON' : 'OFF');
    if ($('btn-cheat-vixen-dep')) $('btn-cheat-vixen-dep').textContent = 'Hag/Vixen Departed: ' + (f.vixenDeparted ? 'YES' : 'NO');
    if ($('btn-cheat-vixen-unmask')) $('btn-cheat-vixen-unmask').textContent = 'Vixen Unmasked: ' + (f.vixen_unmasked ? 'YES' : 'NO');
    if ($('btn-cheat-bastard-def')) $('btn-cheat-bastard-def').textContent = 'Bastard Defected: ' + (f.bastardDefected ? 'YES' : 'NO');
  }

  function openForbiddenModal() {
    var state = KC.Game.getState();
    if (!state) return;
    KC.Audio.play('arcane');
    refreshForbiddenModalUi(state);
    $('forbidden-feedback').textContent = '';
    openModal('modal-forbidden');
  }

  function handleEndSeason() {
    outcomePetitionIndex = -1;
    stopTypewriter();
    stopRevealFx();
    KC.Audio.unlock();
    var cur = KC.Game.getState();
    if (cur && cur.status !== 'playing' && cur.endResult) {
      showGameOverModal(cur.endResult);
      return;
    }
    var res = KC.Game.endSeason();
    if (!res.ok) {
      showNoticeToast(res.msg || 'Cannot advance season yet.', false);
      return;
    }
    var st = KC.Game.getState();
    if (st.status === 'playing') {
      if (st.activeSiege) {
        renderSiegeModal(st);
      } else if (res.summary) {
        showSummaryModal(res.summary);
      }
    }
  }

  function renderAll() {
    var state = KC.Game.getState();
    if (!state) return;
    renderHud(state);
    if (activeTab === 'court') renderCourt(state);
    else if (activeTab === 'castle') renderCastle(state);
    else if (activeTab === 'map') renderMap(state);
    else if (activeTab === 'log') renderChroniclesTab(state);

    if (state.activeSiege && state.status === 'playing') {
      renderSiegeModal(state);
    }
  }

  // ================= SECRET TRIGGERS (DESKTOP + MOBILE) =================
  function bindSecretTriggers() {
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key && e.key.length === 1) {
        keyBuffer = (keyBuffer + e.key.toLowerCase()).slice(-16);
        var matched = SECRET_WORDS.some(function (w) {
          return keyBuffer.slice(-w.length) === w;
        });
        if (matched && KC.Game.getState()) {
          keyBuffer = '';
          openForbiddenModal();
        }
      }
    });

    var crest = $('crown-crest');
    if (crest) {
      crest.addEventListener('click', function () {
        var now = Date.now();
        if (!crownTapCount || (now - crownTapStartTs) > 3500) {
          crownTapCount = 1;
          crownTapStartTs = now;
        } else {
          crownTapCount += 1;
        }
        if (crownTapCount >= 5 && KC.Game.getState()) {
          crownTapCount = 0;
          crownTapStartTs = 0;
          openForbiddenModal();
        }
      });
    }

    document.querySelectorAll('[data-cheat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-cheat');
        var msg = KC.Game.applySecretCheat(action);
        var state = KC.Game.getState();
        $('forbidden-feedback').textContent = msg || '';
        if (state) {
          refreshForbiddenModalUi(state);
          if (action && action.indexOf('summon_') === 0) {
            outcomePetitionIndex = -1;
            stopTypewriter();
            stopRevealFx();
            activeTab = 'court';
            document.querySelectorAll('.tab-btn, .mnav-btn').forEach(function (b) {
              b.classList.toggle('active', b.getAttribute('data-tab') === 'court');
            });
            ['court', 'castle', 'map', 'log'].forEach(function (t) {
              $('tab-' + t).classList.toggle('active', t === 'court');
            });
            renderAll();
          }
        }
      });
    });
  }

  // ================= GLOBAL KEYBOARD SHORTCUTS & EVENT WIRING =================
  function bindEvents() {
    var unlockOnce = function () {
      KC.Audio.unlock();
      document.removeEventListener('pointerdown', unlockOnce);
      document.removeEventListener('keydown', unlockOnce);
    };
    document.addEventListener('pointerdown', unlockOnce);
    document.addEventListener('keydown', unlockOnce);

    // Title screen buttons
    $('btn-new-reign').addEventListener('click', openNewReignModal);
    $('btn-continue').addEventListener('click', function () {
      KC.Audio.unlock();
      if (KC.Game.resumeReign()) {
        KC.Audio.play('fanfare');
        showGameShell();
      }
    });
    if ($('btn-title-guide')) $('btn-title-guide').addEventListener('click', function () { KC.Audio.play('parchment'); openModal('modal-guide'); });
    $('btn-hof').addEventListener('click', function () { KC.Audio.play('parchment'); openHallOfFame(); });
    $('btn-credits').addEventListener('click', function () { KC.Audio.play('parchment'); openModal('modal-credits'); });

    // New Reign modal controls
    $('btn-random-name').addEventListener('click', function () {
      var names = KC.WorldData.RULER_NAMES;
      $('input-ruler-name').value = names[Math.floor(Math.random() * names.length)];
      KC.Audio.play('click');
    });
    $('btn-random-seed').addEventListener('click', function () {
      $('input-seed').value = KC.RNG.randomSeedCode();
      KC.Audio.play('click');
    });
    $('btn-launch-reign').addEventListener('click', function () {
      KC.Audio.unlock();
      KC.Game.startNewReign({
        rulerName: $('input-ruler-name').value,
        houseId: newReignHouse,
        difficultyId: newReignDiff,
        folkloreMode: true,
        seed: $('input-seed').value
      });
      closeModals();
      KC.Audio.play('horn');
      showGameShell();
    });

    // HUD buttons
    if ($('btn-guide')) $('btn-guide').addEventListener('click', function () { KC.Audio.play('parchment'); openModal('modal-guide'); });
    if ($('hud-papal-flag')) $('hud-papal-flag').addEventListener('click', function () { KC.Audio.play('parchment'); openModal('modal-guide'); });
    $('btn-mute').addEventListener('click', function () {
      KC.Audio.toggleMute();
      renderAll();
    });
    $('btn-hearth').addEventListener('click', function () {
      KC.Audio.toggleHearth();
      renderAll();
    });
    $('btn-menu').addEventListener('click', function () {
      KC.Audio.play('parchment');
      $('save-feedback').textContent = '';
      openModal('modal-menu');
    });
    $('btn-end-season').addEventListener('click', handleEndSeason);

    // Tab switching
    document.querySelectorAll('.tab-btn, .mnav-btn').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
    });
    $('btn-toggle-sidebar').addEventListener('click', function () {
      var sb = $('desktop-sidebar');
      sb.classList.toggle('collapsed');
      $('btn-toggle-sidebar').textContent = sb.classList.contains('collapsed') ? 'Show Ledger' : 'Hide Ledger';
    });

    // Court policy & quick market controls
    $('tax-controls').querySelectorAll('[data-tax]').forEach(function (b) {
      b.addEventListener('click', function () { KC.Game.setTaxRate(b.getAttribute('data-tax')); });
    });
    $('btn-brazier').addEventListener('click', function () { KC.Game.toggleWinterBraziers(); });
    $('btn-recruit-court').addEventListener('click', function () {
      KC.Game.recruitLevy();
    });
    document.querySelectorAll('[data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        KC.Audio.unlock();
        KC.Game.marketBuy(b.getAttribute('data-buy'));
      });
    });

    // Castle controls
    if ($('btn-test-siege')) {
      $('btn-test-siege').addEventListener('click', function () {
        KC.Audio.unlock();
        KC.Game.startPracticeSiege();
      });
    }
    $('btn-undo-castle').addEventListener('click', function () { KC.Game.undoLastCastleAction(); });
    $('btn-upgrade-keep').addEventListener('click', function () { KC.Game.startKeepUpgrade(); });
    $('mp-slider').addEventListener('input', function (e) {
      KC.Game.setBuilderCount(Number(e.target.value));
    });
    $('btn-recruit-castle').addEventListener('click', function () { KC.Game.recruitLevy(); });

    // Modal close triggers
    document.querySelectorAll('[data-close-modal]').forEach(function (b) {
      b.addEventListener('click', function () { KC.Audio.play('click'); closeModals(); });
    });
    if ($('modal-backdrop')) {
      $('modal-backdrop').addEventListener('click', function (e) {
        if (e.target === $('modal-backdrop')) closeModals();
      });
    }
    $('btn-battle-next').addEventListener('click', advanceBattleModal);

    // Menu modal actions
    $('btn-manual-save').addEventListener('click', function () {
      var ok = KC.State.saveGame(KC.Game.getState());
      $('save-feedback').textContent = ok ? 'Reign saved to browser storage.' : 'Failed to write save.';
      KC.Audio.play('seal');
    });
    $('btn-manual-load').addEventListener('click', function () {
      if (KC.Game.resumeReign()) {
        $('save-feedback').textContent = 'Loaded saved reign.';
        closeModals();
        resetUiForReign();
      } else {
        $('save-feedback').textContent = 'No valid saved reign found.';
      }
    });
    $('btn-return-title').addEventListener('click', showTitleScreen);
    $('btn-export-save').addEventListener('click', function () {
      var st = KC.Game.getState();
      if (!st) return;
      var str = KC.State.exportSaveString(st);
      $('save-json-area').value = str;
      $('save-json-area').select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(str).catch(function () {});
      }
      $('save-feedback').textContent = 'Save JSON exported into box (and copied if permitted).';
    });
    $('btn-import-save').addEventListener('click', function () {
      var parsed = KC.State.importSaveString($('save-json-area').value.trim());
      if (!parsed) {
        $('save-feedback').textContent = 'Invalid or incompatible save JSON.';
        return;
      }
      KC.Game.loadImportedState(parsed);
      $('save-feedback').textContent = 'Imported reign successfully!';
      closeModals();
      showGameShell();
    });

    // Gameover modal buttons
    if ($('btn-go-endless')) {
      $('btn-go-endless').addEventListener('click', function () {
        if (KC.Game.continueEndless()) {
          pendingGameOver = null;
          closeModals();
          KC.Audio.play('fanfare');
          showNoticeToast('Endless Chronicle mode begun!', true);
        }
      });
    }
    $('btn-go-hof').addEventListener('click', openHallOfFame);
    $('btn-go-new').addEventListener('click', openNewReignModal);

    // Keyboard shortcuts
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'Escape' && isModalOpen()) {
        closeModals();
        return;
      }

      if ((e.key === ' ' || e.key === 'Enter') && isModalOpen()) {
        if (!$('modal-battle').classList.contains('hidden')) {
          e.preventDefault();
          advanceBattleModal();
          return;
        }
        if (!$('modal-summary').classList.contains('hidden') || ($('modal-portrait') && !$('modal-portrait').classList.contains('hidden'))) {
          e.preventDefault();
          closeModals();
          return;
        }
      }

      if (isModalOpen() || $('game-shell').classList.contains('hidden')) return;

      if ((e.key === ' ' || e.key === 'Enter') && activeTab === 'court') {
        var outBtn = $('btn-outcome-continue');
        if (outBtn) {
          e.preventDefault();
          outBtn.click();
          return;
        }
        var revBtn = $('btn-trigger-reveal');
        if (revBtn && !revBtn.disabled) {
          e.preventDefault();
          revBtn.click();
          return;
        }
      }

      var k = e.key.toLowerCase();
      if (k === 'q') switchTab('court');
      else if (k === 'w') switchTab('castle');
      else if (k === 'e') switchTab('map');
      else if (k === 'r') switchTab('log');
      else if ((k === '1' || k === '2' || k === '3') && activeTab === 'court') {
        if (outcomePetitionIndex >= 0) return;
        var st = KC.Game.getState();
        var activePet = st && st.petitions[st.activePetitionIndex];
        if (activePet && !activePet.resolved && !(activePet.dramaticReveal && !activePet.revealDone) && !revealInProgress) {
          var idx = Number(k) - 1;
          if (activePet.choices[idx]) {
            triggerPetitionChoice(st.activePetitionIndex, idx);
          }
        }
      }
    });

    bindSecretTriggers();
  }

  // Subscribe to Game engine events
  function init() {
    syncTouchClass();
    global.addEventListener('resize', function () {
      var prev = isTouchDevice;
      syncTouchClass();
      if (prev !== isTouchDevice && KC.Game.getState()) {
        renderAll();
      }
    });

    KC.Game.subscribe(function (evt, payload) {
      if (evt === 'deltas') showToastDeltas(payload);
      else if (evt === 'battle_report') showBattleModal(payload);
      else if (evt === 'gameover') {
        if ($('modal-battle') && !$('modal-battle').classList.contains('hidden')) {
          pendingGameOver = payload;
        } else {
          showGameOverModal(payload);
        }
      }
      else if (evt === 'state') renderAll();
    });

    bindEvents();
    updateTitleScreen();
  }

  KC.UI = {
    init: init,
    switchTab: switchTab,
    renderAll: renderAll
  };

  document.addEventListener('DOMContentLoaded', init);
})(window);

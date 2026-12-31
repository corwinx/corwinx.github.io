(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var activeTab = 'court';
  var selectedTool = 'wall';
  var selectedProvinceId = 1;
  var invasionCommitPct = 75;
  var newReignHouse = 'stone';
  var newReignDiff = 'lord';
  var newReignFolklore = false;

  // Battle report multi-beat state
  var battleReportState = null;
  var pendingGameOver = null;

  // Currently displayed immediate petition outcome index (-1 when viewing active petition)
  var outcomePetitionIndex = -1;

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

  function showToastDeltas(deltas) {
    var layer = $('delta-layer');
    if (!layer || !deltas) return;
    var labels = {
      gold: 'Gold', food: 'Food', stone: 'Stone', timber: 'Timber',
      manpower: 'Manpower', morale: 'Morale', loyalty: 'Loyalty',
      favor: 'Papal Favor', masonryBoost: 'Masonry'
    };
    Object.keys(deltas).forEach(function (k) {
      var val = deltas[k];
      if (!val || !labels[k]) return;
      var el = document.createElement('div');
      el.className = 'delta-toast ' + (val > 0 ? 'pos' : 'neg');
      el.textContent = (val > 0 ? '+' : '') + val + ' ' + labels[k];
      layer.appendChild(el);
      global.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 1600);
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
    typedKey = null; stopTypewriter(); stopRevealFx();
    outcomePetitionIndex = -1;
    pendingGameOver = null;
    selectedTool = 'wall';
    selectedProvinceId = 1;
    invasionCommitPct = 75;
    battleReportState = null;
    syncTabDom('court');
    if ($('castle-preview-bar')) {
      $('castle-preview-bar').textContent = 'Select a structure on the right to see what it does, then click any grass tile to build.';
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

    $('mode-toggle').querySelectorAll('[data-mode]').forEach(function (btn) {
      var isFolk = btn.getAttribute('data-mode') === 'folklore';
      btn.classList.toggle('active', isFolk === newReignFolklore);
    });
    $('mode-help').textContent = newReignFolklore
      ? 'Adds eerie 1991 Castles folklore: fey border stones, ghostly monks, cursed relics & omens.'
      : 'Grounded 13th-century feudal politics, church intrigue, and border war.';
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
      vt.innerHTML =
        '<div class="v-row ' + (playerProvs >= 5 ? 'done' : '') + '"><span>Provinces Held</span><strong>' + playerProvs + ' / 5</strong></div>' +
        '<div class="v-row ' + (analysis.keepTier >= 3 ? 'done' : '') + '"><span>Central Keep Tier</span><strong>Tier ' + analysis.keepTier + ' / 3</strong></div>' +
        '<div class="v-row ' + (state.meters.favor >= 70 && !state.papal.excommunicated ? 'done' : '') + '"><span>Anointed Path (Rome)</span><strong>' + state.meters.favor + ' / 70</strong></div>' +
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
          '<strong>✝ EXCOMMUNICATED BY ROME:</strong> You lose <strong>-4 Noble Loyalty</strong> &amp; <strong>-3 Peasant Morale</strong> every season, rivals grow hostile, and ' +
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
        ? '✦ Continue to Immediate Scene → (Space)'
        : (allDone ? 'Finish Petitions → (Space)' : 'Next Petition → (Space)');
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

      var choicesHtml = pet.choices.map(function (ch, ci) {
        var hintsHtml = (ch.hints || []).map(function (h) {
          var cls = 'hint-chip';
          if (h.indexOf('+') === 0) cls += ' pos';
          else if (h.indexOf('-') === 0) cls += ' neg';
          else if (h.indexOf('?') === 0 || h.indexOf('✦') === 0) cls += ' myst';
          return '<span class="' + cls + '">' + esc(h) + '</span>';
        }).join('');
        var chosenCls = pet.resolved && pet.chosenIndex === ci ? ' chosen' : '';
        return '<button type="button" class="choice-btn' + chosenCls + '" data-choice="' + ci + '"' + (pet.resolved ? ' disabled' : '') + '>' +
          '<span class="choice-label-row"><span class="choice-key">' + (ci + 1) + '</span>' + esc(ch.label) + '</span>' +
          '<span class="choice-hints">' + hintsHtml + '</span>' +
        '</button>';
      }).join('');

      var tags = '';
      if (pet.folklore) tags += '<span class="tag-pill folklore">Folklore</span>';
      if (pet.chain) tags += '<span class="tag-pill">Chronicle Chain · Stage ' + pet.stage + '</span>';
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
            '<span class="reveal-hint">Click or press Space to unveil</span>' +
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

    // Secret intel reveal strip
    var intel = $('intel-strip');
    if (state.revealIntents) {
      intel.classList.remove('hidden');
      var qList = state.delayedQueue.map(function (q) { return q.id + ' (Turn ' + q.dueTurn + ')'; }).join(', ') || 'None';
      var rList = state.provinces.filter(function (p) { return p.owner !== 'player'; })
        .map(function (p) { return p.name + ': ' + p.personality + ' (Rel ' + p.relation + ', Gar ' + p.garrison + ')'; }).join(' | ');
      intel.innerHTML = '<strong>[FORBIDDEN SIGHT]</strong> Queued Chains: ' + esc(qList) + '<br>Rival Intents: ' + esc(rList);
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
    if (path.indexOf('portrait_vixen.png') !== -1 && path.indexOf('?') === -1) return path + '?v=4';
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

    // Manpower slider
    $('mp-builders').textContent = state.manpower.builders;
    $('mp-garrison').textContent = state.manpower.garrison;
    var slider = $('mp-slider');
    slider.max = Math.max(0, state.manpower.total);
    slider.value = state.manpower.builders;
    $('mp-cap-note').textContent = 'Total: ' + state.manpower.total + ' / ' + analysis.manpowerCap + ' Cap';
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
      '<p class="muted-text">Garrison: <strong>' + prov.garrison + '</strong> · Relations: <strong>' + prov.relation + '</strong> · Rome Favor: <strong>' + prov.papalFavor + '</strong>' +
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
        ' Click <strong>Beg Absolution</strong> below to reconcile with Rome, or defeat the Crusade at your walls!' +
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
          : '<button type="button" class="btn btn-sm btn-primary" data-papal="defy"' + dis + '>Defy Rome (+90g/-18F)</button>') +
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
    renderBattleModal();
    openModal('modal-battle');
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
    $('battle-body').innerHTML = html;
    var btn = $('btn-battle-next');
    if (battleReportState.visibleBeats < r.beats.length) {
      btn.textContent = 'Next Beat (' + battleReportState.visibleBeats + '/' + r.beats.length + ')';
    } else {
      btn.textContent = r.won ? 'Claim Victory (Space)' : 'Withdraw (Space)';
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
    } else {
      battleReportState = null;
      closeModals();
    }
  }

  function buildSiegeMiniGridHtml(state, siege, analysis) {
    var grid = state.castle.grid;
    var plan = siege.plan || KC.Castle.computeSiegePlan(grid, siege.isCrusade);
    var pathMap = {};
    var enemyMap = {};
    var impactMap = {};
    var towerFireMap = {};
    var gateSallyMap = {};

    var progressFrac = siege.resolved
      ? (siege.outcome === 'lost' ? 1.0 : 0.45)
      : Math.min(1.0, (siege.beat / siege.maxBeats));

    plan.columns.forEach(function (col) {
      var stopIdx = col.blockedAt ? Math.max(0, col.blockedAt.pathIndex - 1) : Math.max(0, col.path.length - 2);
      var curIdx = Math.min(stopIdx, Math.max(0, Math.round(stopIdx * progressFrac)));
      for (var i = 0; i <= curIdx && i < col.path.length; i++) {
        pathMap[col.path[i].r + ',' + col.path[i].c] = true;
      }
      if (col.path[curIdx] && (!siege.resolved || siege.outcome === 'lost')) {
        enemyMap[col.path[curIdx].r + ',' + col.path[curIdx].c] = true;
      }
      if (col.blockedAt) {
        impactMap[col.blockedAt.r + ',' + col.blockedAt.c] = true;
      }
    });

    if (siege.lastOrder === 'pitch' || siege.beat >= 2) {
      plan.activeTowers.forEach(function (t) { towerFireMap[t.r + ',' + t.c] = true; });
    }
    if (siege.lastOrder === 'sally') {
      plan.activeGates.forEach(function (g) { gateSallyMap[g.r + ',' + g.c] = true; });
    }

    var tiles = '';
    for (var r = 0; r < KC.Castle.GRID_SIZE; r++) {
      for (var c = 0; c < KC.Castle.GRID_SIZE; c++) {
        var key = r + ',' + c;
        var cls = 'sm-tile';
        if (pathMap[key]) cls += ' sm-path';
        if (enemyMap[key]) cls += ' sm-enemy';
        if (impactMap[key]) cls += ' sm-impact';
        if (towerFireMap[key]) cls += ' sm-tower-fire';
        if (gateSallyMap[key]) cls += ' sm-gate-sally';
        var bg = getTileSpritePath(grid, r, c);
        tiles += '<div class="' + cls + '" style="background-image:url(\'' + bg + '\')"></div>';
      }
    }
    tiles += '<img src="./assets/tiles/keep_' + analysis.keepTier + '.png" alt="Keep" class="keep-overlay pixel-art">';
    return '<div class="siege-mini-wrap">' +
      '<div class="siege-mini-grid">' + tiles + '</div>' +
      '<div class="siege-mini-legend">' +
        '<span>⚔ Enemy Rams</span>' +
        '<span>🟧 Wall Under Fire</span>' +
        (plan.activeTowers.length ? '<span>🟨 ' + plan.activeTowers.length + ' Tower(s)</span>' : '') +
        (plan.exposedColumns > 0 ? '<span style="color:#ff8f7a">⚠ ' + plan.exposedColumns + ' Open Gap(s)!</span>' : '<span style="color:#9ce070">✓ Walls Sealed</span>') +
      '</div>' +
    '</div>';
  }

  function renderSiegeModal(state) {
    var s = state.activeSiege;
    if (!s) return;
    var analysis = KC.Castle.analyze(state.castle.grid);
    var prefix = s.isDrill ? '⚔ MOCK SIEGE DRILL' : (s.isCrusade ? '✝ PAPAL CRUSADE AT YOUR GATES!' : '⚔ SIEGE OF CROWN MARCH!');
    $('siege-title').textContent = prefix + ' — Beat ' + Math.min(s.beat, s.maxBeats) + '/' + s.maxBeats;

    var strPct = Math.round((s.strength / Math.max(1, s.initialStrength)) * 100);
    var miniGrid = buildSiegeMiniGridHtml(state, s, analysis);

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

    $('siege-body').innerHTML = '<div class="siege-grid-layout">' + miniGrid + rightCol + '</div>';
    $('siege-foot').innerHTML = s.resolved
      ? '<button type="button" class="btn btn-gold" id="btn-siege-done">Return to Castle Yard</button>'
      : '<span style="font-size:0.86rem;color:#c5bba5;">Your 10×10 layout is fighting live on the left! Choose your order for Beat ' + s.beat + '.</span>';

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

  function openForbiddenModal() {
    var state = KC.Game.getState();
    if (!state) return;
    KC.Audio.play('arcane');
    $('btn-cheat-godmode').textContent = 'God Mode: ' + (state.godMode ? 'ON' : 'OFF');
    $('btn-cheat-reveal').textContent = 'Reveal Flags/Intents: ' + (state.revealIntents ? 'ON' : 'OFF');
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
        var msg = KC.Game.applySecretCheat(btn.getAttribute('data-cheat'));
        var state = KC.Game.getState();
        $('forbidden-feedback').textContent = msg || '';
        if (state) {
          $('btn-cheat-godmode').textContent = 'God Mode: ' + (state.godMode ? 'ON' : 'OFF');
          $('btn-cheat-reveal').textContent = 'Reveal Flags/Intents: ' + (state.revealIntents ? 'ON' : 'OFF');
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
    $('mode-toggle').querySelectorAll('[data-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        newReignFolklore = b.getAttribute('data-mode') === 'folklore';
        KC.Audio.play('click');
        renderNewReignOptions();
      });
    });
    $('btn-launch-reign').addEventListener('click', function () {
      KC.Audio.unlock();
      KC.Game.startNewReign({
        rulerName: $('input-ruler-name').value,
        houseId: newReignHouse,
        difficultyId: newReignDiff,
        folkloreMode: newReignFolklore,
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

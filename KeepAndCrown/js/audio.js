(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  var STORAGE_MUTE = 'kc_audio_muted_v1';
  var STORAGE_HEARTH = 'kc_audio_hearth_v1';

  var ctx = null;
  var masterGain = null;
  var muted = false;
  var hearthEnabled = false;
  var hearthNodes = null;
  var hearthTimer = null;

  try {
    muted = localStorage.getItem(STORAGE_MUTE) === '1';
    hearthEnabled = localStorage.getItem(STORAGE_HEARTH) === '1';
  } catch (e) {
    muted = false;
    hearthEnabled = false;
  }

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.45;
      masterGain.connect(ctx.destination);
      if (hearthEnabled && !muted) {
        startHearthLoop();
      }
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    var c = ensureContext();
    if (c && c.state === 'suspended') {
      c.resume().catch(function () {});
    }
  }

  function createNoiseBuffer(c, durationSec) {
    var len = Math.max(1, Math.floor(c.sampleRate * durationSec));
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function playTone(freqStart, freqEnd, duration, type, gainPeak, delay) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak || 0.25, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playNoise(duration, filterType, freq, q, gainPeak, delay) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var src = c.createBufferSource();
    src.buffer = createNoiseBuffer(c, duration);
    var filter = c.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.setValueAtTime(freq || 1000, t0);
    filter.Q.setValueAtTime(q || 1.2, t0);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak || 0.2, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(masterGain);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  function startHearthLoop() {
    if (hearthNodes || muted || !hearthEnabled) return;
    var c = ensureContext();
    if (!c) return;
    try {
      var src = c.createBufferSource();
      src.buffer = createNoiseBuffer(c, 2.0);
      src.loop = true;
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      var g = c.createGain();
      g.gain.value = 0.045;
      src.connect(lp);
      lp.connect(g);
      g.connect(masterGain);
      src.start();
      hearthNodes = { src: src, gain: g };

      hearthTimer = global.setInterval(function () {
        if (muted || !hearthEnabled || !ctx || ctx.state !== 'running') return;
        if (Math.random() < 0.55) {
          playNoise(0.035, 'highpass', 1800 + Math.random() * 2400, 2.5, 0.055, 0);
        }
      }, 380);
    } catch (e) {
      hearthNodes = null;
    }
  }

  function stopHearthLoop() {
    if (hearthTimer) {
      global.clearInterval(hearthTimer);
      hearthTimer = null;
    }
    if (hearthNodes) {
      try { hearthNodes.src.stop(); } catch (e) {}
      try { hearthNodes.src.disconnect(); } catch (e) {}
      hearthNodes = null;
    }
  }

  function setMuted(val) {
    muted = !!val;
    try { localStorage.setItem(STORAGE_MUTE, muted ? '1' : '0'); } catch (e) {}
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, ctx.currentTime, 0.02);
    }
    if (muted) {
      stopHearthLoop();
    } else if (hearthEnabled && ctx) {
      startHearthLoop();
    }
    return muted;
  }

  function toggleMute() {
    unlock();
    return setMuted(!muted);
  }

  function setHearth(val) {
    hearthEnabled = !!val;
    try { localStorage.setItem(STORAGE_HEARTH, hearthEnabled ? '1' : '0'); } catch (e) {}
    if (hearthEnabled && !muted) {
      unlock();
      startHearthLoop();
    } else {
      stopHearthLoop();
    }
    return hearthEnabled;
  }

  function toggleHearth() {
    return setHearth(!hearthEnabled);
  }

  var SFX = {
    stone: function () {
      playTone(130, 48, 0.16, 'triangle', 0.38, 0);
      playNoise(0.11, 'lowpass', 720, 1.1, 0.28, 0.01);
    },
    wood: function () {
      playTone(290, 145, 0.09, 'square', 0.16, 0);
      playNoise(0.06, 'bandpass', 1100, 2.2, 0.18, 0.005);
    },
    water: function () {
      playNoise(0.22, 'bandpass', 850, 1.8, 0.22, 0);
      playTone(320, 180, 0.15, 'sine', 0.1, 0.03);
    },
    parchment: function () {
      playNoise(0.14, 'bandpass', 2400, 1.4, 0.14, 0);
    },
    seal: function () {
      playTone(170, 62, 0.13, 'triangle', 0.34, 0);
      playNoise(0.09, 'bandpass', 1450, 2.0, 0.22, 0.02);
    },
    coin: function () {
      playTone(1380, 1420, 0.12, 'sine', 0.18, 0);
      playTone(1860, 1910, 0.18, 'sine', 0.16, 0.06);
    },
    bell: function () {
      playTone(220, 218, 1.15, 'sine', 0.26, 0);
      playTone(443, 440, 0.9, 'triangle', 0.14, 0);
      playTone(659, 654, 0.65, 'sine', 0.09, 0.01);
    },
    horn: function () {
      playTone(164.8, 166, 0.36, 'sawtooth', 0.16, 0);
      playTone(246.9, 248, 0.55, 'sawtooth', 0.18, 0.22);
    },
    clash: function () {
      playNoise(0.16, 'highpass', 2600, 1.8, 0.26, 0);
      playTone(940, 420, 0.14, 'sawtooth', 0.14, 0.01);
      playTone(110, 55, 0.15, 'triangle', 0.24, 0.03);
    },
    fanfare: function () {
      playTone(261.6, 261.6, 0.18, 'triangle', 0.2, 0);
      playTone(329.6, 329.6, 0.18, 'triangle', 0.2, 0.16);
      playTone(392.0, 392.0, 0.2, 'triangle', 0.22, 0.32);
      playTone(523.2, 523.2, 0.55, 'triangle', 0.25, 0.48);
    },
    defeat: function () {
      playTone(246.9, 240, 0.4, 'triangle', 0.22, 0);
      playTone(220.0, 214, 0.45, 'triangle', 0.22, 0.35);
      playTone(164.8, 155, 0.85, 'sine', 0.25, 0.72);
    },
    arcane: function () {
      playTone(311.1, 622.2, 0.35, 'sine', 0.16, 0);
      playTone(466.2, 233.1, 0.4, 'triangle', 0.12, 0.08);
    },
    reveal: function () {
      // Dramatic suspense swell + shimmering harp glissando + lush velvet chord
      playTone(110.0, 146.8, 0.48, 'triangle', 0.22, 0);
      playNoise(0.32, 'bandpass', 1800, 1.6, 0.14, 0.18);
      var arp = [293.66, 369.99, 440.0, 554.37, 659.25, 880.0];
      for (var i = 0; i < arp.length; i++) {
        playTone(arp[i], arp[i] * 1.006, 0.55, 'sine', 0.13, 0.24 + i * 0.065);
        playTone(arp[i] * 2, arp[i] * 2, 0.22, 'triangle', 0.05, 0.26 + i * 0.065);
      }
      playTone(220.0, 220.0, 0.95, 'triangle', 0.18, 0.52);
      playTone(277.18, 277.18, 0.9, 'sine', 0.14, 0.54);
      playTone(329.63, 329.63, 0.9, 'sine', 0.13, 0.56);
    },
    click: function () {
      playTone(520, 380, 0.04, 'square', 0.08, 0);
    }
  };

  KC.Audio = {
    unlock: unlock,
    play: function (name) {
      if (SFX[name]) SFX[name]();
    },
    isMuted: function () { return muted; },
    isHearthOn: function () { return hearthEnabled; },
    setMuted: setMuted,
    toggleMute: toggleMute,
    setHearth: setHearth,
    toggleHearth: toggleHearth
  };
})(window);

(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  function hashSeed(str) {
    var s = String(str == null ? '1283' : str);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0 || 0x9e3779b9;
  }

  function create(seedInput, initialState) {
    var state = (typeof initialState === 'number' && isFinite(initialState))
      ? (initialState >>> 0)
      : hashSeed(seedInput);

    function next() {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    function int(min, max) {
      if (max < min) {
        var tmp = min;
        min = max;
        max = tmp;
      }
      return Math.floor(next() * (max - min + 1)) + min;
    }

    function float(min, max) {
      return min + next() * (max - min);
    }

    function chance(p) {
      return next() < p;
    }

    function pick(arr) {
      if (!arr || !arr.length) return undefined;
      return arr[Math.floor(next() * arr.length)];
    }

    function shuffle(arr) {
      var copy = arr.slice();
      for (var i = copy.length - 1; i > 0; i--) {
        var j = Math.floor(next() * (i + 1));
        var tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }

    function getState() {
      return state >>> 0;
    }

    return {
      next: next,
      int: int,
      float: float,
      chance: chance,
      pick: pick,
      shuffle: shuffle,
      getState: getState
    };
  }

  var SEED_WORDS = [
    'CROWN', 'STONE', 'LION', 'CROSS', 'MARCH', 'KEEP', 'IRON',
    'ABBEY', 'LANCE', 'MOAT', 'TOWER', 'OAK', 'VALE', 'SHIELD'
  ];

  function randomSeedCode() {
    var word = SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)];
    var num = 1000 + Math.floor(Math.random() * 9000);
    return word + '-' + num;
  }

  KC.RNG = {
    hashSeed: hashSeed,
    create: create,
    randomSeedCode: randomSeedCode
  };
})(window);

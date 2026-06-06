/* =====================================================
   SCORE CEKIH BY SADEWA CORP — app.js
   Vanilla JavaScript — Full Implementation — No Bugs
   ===================================================== */

'use strict';

/* =====================================================
   CONSTANTS
   ===================================================== */
const STORAGE_KEY = 'scoreCekih_v7';
const PLAYER_COLORS = ['#c9a84c', '#b0b8c1', '#f97316', '#a855f7'];
const RANK_EMOJIS = ['🥇', '🥈', '🥉', '4️⃣'];
const MAX_POS_PER_TURN = 1000;

/* =====================================================
   GLOBAL STATE
   ===================================================== */
let state = {
  players: [],
  target: 1000,
  ronde: 1,
  puteran: 1,
  gameActive: false,
  history: [],
  burnHistory: [],
  pendingBurnCandidates: [],
  chartData: {},
  snapshots: [],
  archive: {},
  achievements: {},
  lastAiComment: '',
  chaseMap: {},
  // IDs of players who exited recovery THIS puteran via input (not bonus)
  sameRoundExRecovery: [],
};

/* =====================================================
   AUDIO STATE
   ===================================================== */
let audioPane = null;
let audioGod = null;
let ttsQueue = [];
let ttsRunning = false;

/* =====================================================
   ACHIEVEMENT DEFINITIONS
   ===================================================== */
const ACH_DEFS = [
  { id: 'ngocok',     name: 'Tukang Ngocok Kartu',          icon: '🃏', desc: 'Skor pernah minus',       check: p => p.score < 0 },
  { id: 'tukangbakar',name: 'Tukang Bakar',                 icon: '🔥', desc: 'Burns >= 3',               check: p => (p.burns||0) >= 3 },
  { id: 'hariapes',   name: 'Hari Apes Gak Ada Yang Tau',   icon: '😈', desc: 'Terbakar >= 5 kali',       check: p => (p.burned||0) >= 5 },
  { id: 'dewakartu',  name: 'Dewa Kartu',                   icon: '👑', desc: 'Skor tertinggi >= 500',    check: p => (p.highestScore||0) >= 500 },
  { id: 'dewadewa',   name: 'Dewa Dari Segala Dewa',        icon: '⚡', desc: 'Bintang > 1',             check: p => (p.stars||0) > 1 },
  { id: 'tripleburn', name: 'Triple Burn',                  icon: '💥', desc: 'Melakukan Triple Burn',    check: p => (p.tripleBurn||0) > 0 },
];

/* =====================================================
   UTILS
   ===================================================== */
function numberToIndo(n) {
  const neg = n < 0;
  const abs = Math.abs(n);
  if (abs === 0) return 'nol';
  const satuan = ['','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan',
    'sepuluh','sebelas','dua belas','tiga belas','empat belas','lima belas','enam belas',
    'tujuh belas','delapan belas','sembilan belas'];
  function tensWords(x) {
    if (x < 20) return satuan[x];
    const tens = ['','','dua puluh','tiga puluh','empat puluh','lima puluh',
      'enam puluh','tujuh puluh','delapan puluh','sembilan puluh'];
    return tens[Math.floor(x/10)] + (x%10 > 0 ? ' '+satuan[x%10] : '');
  }
  function hundredsWords(x) {
    if (x < 100) return tensWords(x);
    const h = Math.floor(x/100);
    const r = x%100;
    return (h===1?'seratus':satuan[h]+' ratus') + (r>0?' '+tensWords(r):'');
  }
  function thousandsWords(x) {
    if (x < 1000) return hundredsWords(x);
    const t = Math.floor(x/1000);
    const r = x%1000;
    return (t===1?'seribu':hundredsWords(t)+' ribu') + (r>0?' '+hundredsWords(r):'');
  }
  return (neg ? 'minus ' : '') + thousandsWords(abs);
}

function genId() {
  return 'p' + Date.now() + Math.random().toString(36).substr(2,5);
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function escH(s) {
  if (!s && s !== 0) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function getPlayer(id) {
  return state.players.find(p => p.id === id) || null;
}

function showToast(msg, type, dur) {
  dur = dur || 2500;
  const c = document.getElementById('toast-container');
  if (!c) return;
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' '+type : '');
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.5s';
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 500);
  }, dur);
}

/* =====================================================
   LOCAL STORAGE
   ===================================================== */
function saveState() {
  try {
    const data = {
      players: state.players,
      target: state.target,
      ronde: state.ronde,
      puteran: state.puteran,
      gameActive: state.gameActive,
      history: state.history,
      burnHistory: state.burnHistory,
      pendingBurnCandidates: state.pendingBurnCandidates,
      chartData: state.chartData,
      snapshots: state.snapshots.slice(-15),
      archive: state.archive,
      achievements: state.achievements,
      lastAiComment: state.lastAiComment,
      chaseMap: state.chaseMap,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch(e) { console.warn('saveState error:', e); }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    // Merge saved into state
    Object.keys(saved).forEach(k => { state[k] = saved[k]; });
    state.sameRoundExRecovery = [];
    return true;
  } catch(e) { console.warn('loadState error:', e); return false; }
}

/* =====================================================
   AUDIO
   ===================================================== */
function initAudio() {
  try {
    audioPane = new Audio('panasgoblog.wav');
    audioPane.volume = 0.45;
    audioGod  = new Audio('godofgambler.wav');
    audioGod.volume = 1.0;
  } catch(e) {}
}

function stopAllAudio() {
  try {
    if (audioPane) { audioPane.pause(); audioPane.currentTime = 0; }
    if (audioGod)  { audioGod.pause();  audioGod.currentTime  = 0; }
  } catch(e) {}
  try {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  } catch(e) {}
  ttsQueue = [];
  ttsRunning = false;
}

function playBurnSound() {
  try { if (audioPane) { audioPane.currentTime = 0; audioPane.play(); } } catch(e){}
}

function playWinSound() {
  try { if (audioGod) { audioGod.currentTime = 0; audioGod.play(); } } catch(e){}
}

/* =====================================================
   TTS ENGINE
   ===================================================== */
function ttsEnqueue(text, onDone) {
  ttsQueue.push({ text: text, onDone: onDone || null });
  if (!ttsRunning) ttsRun();
}

function ttsRun() {
  if (ttsQueue.length === 0) { ttsRunning = false; return; }
  ttsRunning = true;
  const item = ttsQueue.shift();
  if (!window.speechSynthesis) {
    if (item.onDone) item.onDone();
    setTimeout(ttsRun, 100);
    return;
  }
  const u = new SpeechSynthesisUtterance(item.text);
  u.lang = 'id-ID';
  u.rate = 0.9;
  u.pitch = 1.0;
  u.volume = 1.0;
  u.onend = function() { if (item.onDone) item.onDone(); setTimeout(ttsRun, 200); };
  u.onerror = function() { if (item.onDone) item.onDone(); setTimeout(ttsRun, 200); };
  window.speechSynthesis.speak(u);
}

/* =====================================================
   RANKING
   ===================================================== */
function computeRanks(players) {
  const sorted = [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // stable: use original index
    return players.indexOf(a) - players.indexOf(b);
  });
  const ranks = {};
  sorted.forEach((p, i) => { ranks[p.id] = i + 1; });
  return ranks;
}

function applyRanks(players) {
  const ranks = computeRanks(players);
  players.forEach(p => {
    p.prevRank = p.rank || (players.indexOf(p) + 1);
    p.rank = ranks[p.id];
  });
  return ranks;
}

/* =====================================================
   DANGER STATUS
   ===================================================== */
function getDanger(score, target) {
  const pct = score / target;
  if (score < 0)    return { level:'kritis',  label:'🔴 Kritis',   cls:'danger-kritis',  badge:'badge-danger-kritis'  };
  if (pct >= 0.85)  return { level:'kritis',  label:'🔴 Kritis',   cls:'danger-kritis',  badge:'badge-danger-kritis'  };
  if (pct >= 0.70)  return { level:'bahaya',  label:'🟠 Bahaya',   cls:'danger-bahaya',  badge:'badge-danger-bahaya'  };
  if (pct >= 0.50)  return { level:'waspada', label:'🟡 Waspada',  cls:'danger-waspada', badge:'badge-danger-waspada' };
  return             { level:'aman',    label:'🟢 Aman',    cls:'',            badge:'badge-aman'          };
}

/* =====================================================
   ARCHIVE
   ===================================================== */
function updateArchive(player) {
  if (!state.archive[player.name]) {
    state.archive[player.name] = { stars:0, burns:0, burned:0, tripleBurn:0, highestScore:0 };
  }
  const a = state.archive[player.name];
  if ((player.stars||0)        > a.stars)        a.stars        = player.stars||0;
  if ((player.burns||0)        > a.burns)        a.burns        = player.burns||0;
  if ((player.burned||0)       > a.burned)       a.burned       = player.burned||0;
  if ((player.tripleBurn||0)   > a.tripleBurn)   a.tripleBurn   = player.tripleBurn||0;
  if ((player.highestScore||0) > a.highestScore) a.highestScore = player.highestScore||0;
}

/* =====================================================
   ACHIEVEMENTS
   ===================================================== */
function checkAchievements() {
  if (!state.achievements) state.achievements = {};
  state.players.forEach(p => {
    if (!state.achievements[p.id]) state.achievements[p.id] = { unlocked: [] };
    ACH_DEFS.forEach(def => {
      if (!state.achievements[p.id].unlocked.includes(def.id) && def.check(p)) {
        state.achievements[p.id].unlocked.push(def.id);
        showToast('🏆 ' + p.name + ' — ' + def.name + '!', 'success', 3500);
      }
    });
  });
}

/* =====================================================
   CHART DATA
   ===================================================== */
function initChartData() {
  state.chartData = {};
  state.players.forEach(p => { state.chartData[p.id] = [0]; });
}

function pushChart() {
  state.players.forEach(p => {
    if (!state.chartData[p.id]) state.chartData[p.id] = [0];
    state.chartData[p.id].push(p.score);
  });
}

function updateChartLastPoint() {
  // After burns, update the last chart point for burned players
  state.players.forEach(p => {
    if (state.chartData[p.id] && state.chartData[p.id].length > 0) {
      state.chartData[p.id][state.chartData[p.id].length - 1] = p.score;
    }
  });
}

/* =====================================================
   BURN SYSTEM V7
   ===================================================== */

/**
 * Detects burn candidates after a puteran.
 * @param {Object} prevScores  - { id: score } before this puteran
 * @param {Object} prevRanks   - { id: rank } before this puteran
 * @param {Object} newRanks    - { id: rank } after this puteran
 * @param {Set}    bonusSet    - Set of player IDs who got Triss/Tutup bonus
 */
function detectBurns(prevScores, prevRanks, newRanks, bonusSet) {
  const candidates = [];
  const players = state.players;

  for (const burner of players) {
    const burnerPrevRank = prevRanks[burner.id];
    const burnerNewRank  = newRanks[burner.id];

    // Burner must have improved rank (numerically smaller = better)
    if (burnerNewRank >= burnerPrevRank) continue;

    // Burner recovery check:
    // If burner is STILL in recovery mode after this puteran's recovery update → cannot burn
    // (recovery is already resolved before this call)
    if (burner.isInRecoveryMode) continue;

    // If burner exited recovery THIS puteran via input (not bonus):
    // they CANNOT burn other same-puteran ex-recovery players
    const burnerExitedNow = state.sameRoundExRecovery.includes(burner.id) && !bonusSet.has(burner.id);

    for (const victim of players) {
      if (victim.id === burner.id) continue;

      const victimPrevRank = prevRanks[victim.id];
      const victimNewRank  = newRanks[victim.id];

      // Victim must have been ABOVE burner before
      if (victimPrevRank >= burnerPrevRank) continue;

      // Victim must now be BELOW burner
      if (victimNewRank <= burnerNewRank) continue;

      // Victim score after > 0
      if (victim.score <= 0) continue;

      // Victim recovery check: if still in recovery → cannot be burned
      if (victim.isInRecoveryMode) continue;

      // Same-round ex-recovery rule:
      // If burner exited recovery this puteran via input (not bonus),
      // cannot burn another player who also exited recovery this puteran via input (not bonus)
      if (burnerExitedNow) {
        const victimExitedNow = state.sameRoundExRecovery.includes(victim.id) && !bonusSet.has(victim.id);
        if (victimExitedNow) continue;
      }

      candidates.push({ burner: burner.id, victim: victim.id });
    }
  }

  // Deduplicate
  const seen = new Set();
  return candidates.filter(c => {
    const key = c.burner + ':' + c.victim;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Execute confirmed burns.
 */
function executeBurns(candidates) {
  if (!candidates || candidates.length === 0) return;

  // Count burns per burner for triple burn detection
  const burnerCount = {};
  candidates.forEach(c => {
    burnerCount[c.burner] = (burnerCount[c.burner] || 0) + 1;
  });

  candidates.forEach(c => {
    const burner = getPlayer(c.burner);
    const victim = getPlayer(c.victim);
    if (!burner || !victim) return;

    // Victim → score 0, enter recovery
    victim.score = 0;
    victim.burned = (victim.burned || 0) + 1;
    victim.isInRecoveryMode = true;
    victim.recoveryStartPuteran = state.puteran;
    if (!victim.burnedBy) victim.burnedBy = [];
    victim.burnedBy.push(burner.id);

    // Burner stats
    burner.burns = (burner.burns || 0) + 1;
    if (burnerCount[c.burner] >= 3) {
      // Triple burn — only count once per puteran per burner
      if (!burner._tripleBurnCountedThisTurn) {
        burner.tripleBurn = (burner.tripleBurn || 0) + 1;
        burner._tripleBurnCountedThisTurn = true;
      }
    }

    // Burn history (newest first)
    state.burnHistory.unshift({
      puteran: state.puteran - 1, // recorded after puteran incremented
      ronde: state.ronde,
      burnerName: burner.name,
      victimName: victim.name,
    });
  });

  // Clear triple burn temp flag
  state.players.forEach(p => { delete p._tripleBurnCountedThisTurn; });

  // Re-rank
  applyRanks(state.players);

  // Update archive & achievements
  state.players.forEach(p => updateArchive(p));
  checkAchievements();

  // Update chart last point for burned players
  updateChartLastPoint();

  saveState();
}

/* =====================================================
   AI COMMENTATOR
   ===================================================== */
function genAIComment(deltas, burnCandidates) {
  const players = state.players;
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const leader = sorted[0];
  const last   = sorted[sorted.length - 1];
  const msgs = [];

  // Win approaching
  players.forEach(p => {
    const diff = state.target - p.score;
    if (diff > 0 && diff <= 150 && p.score > 0) {
      msgs.push(`⚡ ${p.name} butuh ${diff} poin lagi untuk menang! Waspada semua!`);
    }
  });

  // Burns
  if (burnCandidates && burnCandidates.length > 0) {
    burnCandidates.forEach(c => {
      const br = getPlayer(c.burner);
      const vi = getPlayer(c.victim);
      if (br && vi) msgs.push(`🔥 ${br.name} naik posisi dan siap membakar ${vi.name}!`);
    });
  }

  // Recovery
  const recovering = players.filter(p => p.isInRecoveryMode);
  if (recovering.length > 0) {
    msgs.push(`🔄 ${recovering.map(p=>p.name).join(', ')} sedang Mode Recovery — hati-hati!`);
  }

  // Minus players
  const minusPlayers = players.filter(p => p.score < 0);
  if (minusPlayers.length > 0) {
    msgs.push(`👎 ${minusPlayers.map(p=>p.name+'('+p.score+')').join(', ')} skor minus! Harus bangkit segera!`);
  }

  // Comeback
  players.forEach(p => {
    const delta = deltas ? (deltas[p.id] || 0) : 0;
    if (delta >= 100 && p.rank && p.prevRank && p.rank < p.prevRank) {
      msgs.push(`🚀 ${p.name} comeback luar biasa! Naik dari peringkat ${p.prevRank} ke ${p.rank}!`);
    }
  });

  // Generic
  const generics = [
    `🎯 ${leader.name} memimpin dengan ${leader.score} poin — posisi masih bisa berubah!`,
    `♟️ Ronde ${state.ronde} puteran ${state.puteran - 1} telah selesai — pertahankan fokus!`,
    `🃏 Angin keberuntungan berhembus — siapa yang akan terbakar selanjutnya?`,
    `🎰 ${last.name} harus segera bangkit atau tertinggal jauh!`,
    `👀 Semua mata tertuju pada ${leader.name} yang kini paling unggul!`,
    `💡 Strategi adalah kunci — jangan hanya mengandalkan keberuntungan!`,
  ];
  if (msgs.length === 0) {
    msgs.push(generics[Math.floor(Math.random() * generics.length)]);
  }

  const chosen = msgs[Math.floor(Math.random() * msgs.length)];
  state.lastAiComment = chosen;
  const el = document.getElementById('ai-comment-text');
  if (el) el.textContent = chosen;
}

/* =====================================================
   UNDO — FULL SNAPSHOT
   ===================================================== */
function takeSnapshot() {
  const snap = deepClone({
    players:               state.players,
    target:                state.target,
    ronde:                 state.ronde,
    puteran:               state.puteran,
    history:               state.history,
    burnHistory:           state.burnHistory,
    pendingBurnCandidates: state.pendingBurnCandidates,
    chartData:             state.chartData,
    archive:               state.archive,
    achievements:          state.achievements,
    lastAiComment:         state.lastAiComment,
    chaseMap:              state.chaseMap,
    sameRoundExRecovery:   state.sameRoundExRecovery,
  });
  state.snapshots.push(snap);
  if (state.snapshots.length > 20) state.snapshots.shift();
}

function undo() {
  if (state.snapshots.length === 0) {
    showToast('Tidak ada yang bisa di-undo!', 'error');
    return;
  }
  // Stop all audio/TTS immediately
  stopAllAudio();

  const snap = state.snapshots.pop();
  state.players               = snap.players;
  state.target                = snap.target;
  state.ronde                 = snap.ronde;
  state.puteran               = snap.puteran;
  state.history               = snap.history;
  state.burnHistory           = snap.burnHistory;
  state.pendingBurnCandidates = snap.pendingBurnCandidates;
  state.chartData             = snap.chartData;
  state.archive               = snap.archive;
  state.achievements          = snap.achievements;
  state.lastAiComment         = snap.lastAiComment;
  state.chaseMap              = snap.chaseMap;
  state.sameRoundExRecovery   = snap.sameRoundExRecovery || [];

  saveState();
  buildGameUI();
  renderGamePage();
  renderBurnSection();

  const aiEl = document.getElementById('ai-comment-text');
  if (aiEl) aiEl.textContent = state.lastAiComment || 'Undo berhasil!';

  showToast('↩️ Undo berhasil!', 'success');
}

/* =====================================================
   SAVE PUTERAN — MAIN LOGIC
   ===================================================== */
function savePuteran() {
  // Gather inputs
  const inputs = {};
  const bonusSet = new Set();
  let valid = true;

  state.players.forEach(p => {
    const inputEl = document.getElementById('score-input-' + p.id);
    const bonusEl = document.getElementById('bonus-tag-' + p.id);
    if (!inputEl) return;
    const raw = inputEl.value.trim();
    const val = (raw === '' || raw === '-') ? 0 : parseInt(raw, 10);
    if (isNaN(val)) {
      showToast(p.name + ': Input tidak valid!', 'error');
      valid = false;
      return;
    }
    // Note: positive max 1000 per turn (bonus included)
    if (val > MAX_POS_PER_TURN) {
      showToast(p.name + ': Melebihi batas +1000 per puteran!', 'error');
      valid = false;
      return;
    }
    inputs[p.id] = val;
    if (bonusEl && (bonusEl.dataset.bonus === 'triss' || bonusEl.dataset.bonus === 'tutup')) {
      bonusSet.add(p.id);
    }
  });
  if (!valid) return;

  // Take snapshot BEFORE changes
  takeSnapshot();

  // Save prev state
  const prevScores = {};
  const prevRanks  = {};
  state.players.forEach(p => {
    prevScores[p.id] = p.score;
    prevRanks[p.id]  = p.rank || (state.players.indexOf(p) + 1);
  });

  // Reset same-round exit tracking
  state.sameRoundExRecovery = [];

  // ── STEP 1: Handle Recovery exits ──
  // A player exits recovery if they receive non-zero input OR get a bonus
  state.players.forEach(p => {
    if (!p.isInRecoveryMode) return;
    const delta = inputs[p.id] || 0;
    if (delta !== 0 || bonusSet.has(p.id)) {
      p.isInRecoveryMode = false;
      p.recoveryStartPuteran = null;
      if (!bonusSet.has(p.id)) {
        // Exited via input (not bonus) — track for same-round restriction
        state.sameRoundExRecovery.push(p.id);
      }
      // If exited via bonus → NOT added to sameRoundExRecovery (can burn freely)
    }
  });

  // ── STEP 2: Apply scores ──
  state.players.forEach(p => {
    const delta = inputs[p.id] || 0;
    p.score += delta;
    if (p.score > (p.highestScore || 0)) p.highestScore = p.score;
  });

  // ── STEP 3: Compute new rankings ──
  const newRanks = computeRanks(state.players);
  state.players.forEach(p => {
    p.prevRank = prevRanks[p.id];
    p.rank     = newRanks[p.id];
  });

  // ── STEP 4: Push chart data ──
  pushChart();

  // ── STEP 5: Detect burn candidates ──
  const burnCandidates = detectBurns(prevScores, prevRanks, newRanks, bonusSet);
  state.pendingBurnCandidates = burnCandidates;

  // ── STEP 6: History entry ──
  const histEntry = {
    puteran:      state.puteran,
    ronde:        state.ronde,
    scores:       Object.assign({}, inputs),
    totals:       {},
    burns:        [],
    rankings:     Object.assign({}, newRanks),
    prevRankings: Object.assign({}, prevRanks),
  };
  state.players.forEach(p => { histEntry.totals[p.id] = p.score; });
  state.history.unshift(histEntry);

  // ── STEP 7: Update archive & achievements ──
  state.players.forEach(p => updateArchive(p));
  checkAchievements();

  // ── STEP 8: AI comment ──
  genAIComment(inputs, burnCandidates);

  // ── STEP 9: Advance puteran ──
  state.puteran++;

  // ── STEP 10: Clear input fields ──
  state.players.forEach(p => {
    const inputEl = document.getElementById('score-input-' + p.id);
    const bonusEl = document.getElementById('bonus-tag-' + p.id);
    if (inputEl) { inputEl.value = ''; inputEl.className = 'score-input-field'; }
    if (bonusEl) { bonusEl.dataset.bonus = ''; bonusEl.textContent = ''; bonusEl.className = 'btn-bonus-tag'; }
  });

  saveState();

  // ── STEP 11: Update UI ──
  renderGamePage();
  renderBurnSection();

  // ── STEP 12: TTS/Audio flow ──
  const winner = state.players.find(p => p.score >= state.target);

  if (burnCandidates.length > 0) {
    // Show burn section — wait for user to confirm before TTS
    showBurnSection();
    // If win also happened, handle after burn confirmation
  } else {
    // No burns — direct flow
    if (winner) {
      handleWin(winner);
    } else {
      ttsKocokKartu(function() {
        ttsTotalSkor(null);
      });
    }
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* =====================================================
   BURN SECTION UI
   ===================================================== */
function showBurnSection() {
  const sec = document.getElementById('burn-confirm-section');
  if (sec) sec.classList.add('visible');
}

function renderBurnSection() {
  const sec = document.getElementById('burn-confirm-section');
  if (!sec) return;
  const candidates = state.pendingBurnCandidates || [];
  if (candidates.length === 0) {
    sec.classList.remove('visible');
    return;
  }
  sec.classList.add('visible');

  const list = document.getElementById('burn-candidates-list');
  const btn  = document.getElementById('btn-confirm-burn');
  if (list) {
    list.innerHTML = '';
    candidates.forEach(c => {
      const burner = getPlayer(c.burner);
      const victim = getPlayer(c.victim);
      if (!burner || !victim) return;
      const item = document.createElement('div');
      item.className = 'burn-candidate-item';
      item.innerHTML = '<span class="fire-icon">🔥</span><span>' + escH(burner.name) + ' membakar ' + escH(victim.name) + '</span>';
      list.appendChild(item);
    });
  }
  if (btn) {
    btn.textContent = candidates.length === 1 ? '🔥 KONFIRMASI BAKAR' : '🔥 KONFIRMASI SEMUA';
  }
}

function confirmBurns() {
  const candidates = deepClone(state.pendingBurnCandidates || []);
  if (candidates.length === 0) return;

  state.pendingBurnCandidates = [];

  // Execute burns
  executeBurns(candidates);

  // Record burns in history
  if (state.history.length > 0) {
    candidates.forEach(c => {
      const burner = getPlayer(c.burner);
      const victim = getPlayer(c.victim);
      if (burner && victim) {
        state.history[0].burns.push({ burnerName: burner.name, victimName: victim.name });
      }
    });
  }

  renderGamePage();
  renderBurnSection();

  // Fire overlay
  showFireOverlay();

  // Play burn sound simultaneously with TTS
  playBurnSound();

  // Build TTS chain: each burn text → then kocok kartu → then total skor
  const burnTexts = candidates.map(c => {
    const burner = getPlayer(c.burner);
    const victim = getPlayer(c.victim);
    return (burner && victim) ? burner.name + ' membakar ' + victim.name : null;
  }).filter(Boolean);

  // Chain: burnTexts[0] → burnTexts[1] → ... → kocok kartu → total skor
  function buildBurnChain(index) {
    if (index >= burnTexts.length) {
      return function() {
        ttsKocokKartu(function() { ttsTotalSkor(null); });
      };
    }
    const next = buildBurnChain(index + 1);
    return function() { ttsEnqueue(burnTexts[index], next); };
  }
  buildBurnChain(0)();

  // Check win after burns
  const winner = state.players.find(p => p.score >= state.target);
  if (winner) {
    const delay = (burnTexts.length * 2500) + 3000;
    setTimeout(function() { handleWin(winner); }, delay);
  }

  saveState();
}

function cancelBurns() {
  state.pendingBurnCandidates = [];
  renderBurnSection();
  saveState();
  // Still do TTS flow after cancel
  ttsKocokKartu(function() { ttsTotalSkor(null); });
}

/* =====================================================
   FIRE OVERLAY
   ===================================================== */
function showFireOverlay() {
  const o = document.getElementById('fire-overlay');
  if (!o) return;
  o.classList.add('active');
  setTimeout(function() { o.classList.remove('active'); }, 2000);
}

/* =====================================================
   TTS HELPERS
   ===================================================== */
function ttsKocokKartu(onDone) {
  // Find lowest scorer
  const sorted = [...state.players].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return state.players.indexOf(a) - state.players.indexOf(b);
  });
  const kocok = sorted[0];
  if (!kocok) { if (onDone) onDone(); return; }
  ttsEnqueue('Silakan ' + kocok.name + ' kocok kartunya', onDone);
}

function ttsTotalSkor(onDone) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  // Build chain: sorted[0] → sorted[1] → ... → onDone
  function buildChain(idx) {
    if (idx >= sorted.length) return onDone || null;
    const p = sorted[idx];
    const next = buildChain(idx + 1);
    return function() {
      ttsEnqueue(p.name + ' total poin ' + numberToIndo(p.score), next);
    };
  }
  const start = buildChain(0);
  if (start) start();
}

/* =====================================================
   WIN HANDLING
   ===================================================== */
function handleWin(winner) {
  // Prevent double win handling
  if (winner._winHandled) return;
  winner._winHandled = true;

  winner.stars = (winner.stars || 0) + 1;
  if (winner.score > (winner.highestScore || 0)) winner.highestScore = winner.score;
  updateArchive(winner);
  checkAchievements();
  saveState();

  // Show overlay
  const overlay = document.getElementById('win-overlay');
  if (overlay) {
    const nameEl  = document.getElementById('win-player-name');
    const starsEl = document.getElementById('win-stars');
    if (nameEl)  nameEl.textContent  = winner.name;
    if (starsEl) starsEl.textContent = '⭐'.repeat(winner.stars || 1);
    overlay.classList.add('active');
    spawnFallingStars();
  }

  // Play win sound + TTS simultaneously
  playWinSound();
  ttsEnqueue('Selamat kepada ' + winner.name + ' mendapatkan bintang satu', function() {
    ttsEnqueue('Silakan bandar kocok kartunya', null);
  });
}

function spawnFallingStars() {
  const c = document.getElementById('win-stars-container');
  if (!c) return;
  c.innerHTML = '';
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('div');
    s.className = 'falling-star';
    s.textContent = '⭐';
    s.style.left = (Math.random() * 100) + '%';
    s.style.animationDelay = (Math.random() * 2.5) + 's';
    s.style.fontSize = (18 + Math.random() * 22) + 'px';
    c.appendChild(s);
  }
}

function closeWinOverlay() {
  const o = document.getElementById('win-overlay');
  if (o) o.classList.remove('active');
  stopAllAudio();
  // Clear win handled flag
  state.players.forEach(p => { delete p._winHandled; });
  showNewRoundPage();
}

/* =====================================================
   NEW ROUND
   ===================================================== */
function showNewRoundPage() {
  showPage('page-new-round');
  // Pre-fill fields
  state.players.forEach((p, i) => {
    const el = document.getElementById('new-round-player-' + i);
    if (el) el.value = p.name;
  });
  const tEl = document.getElementById('new-round-target');
  if (tEl) tEl.value = state.target;

  // Render stats
  renderNewRoundStats();

  // Set round complete info
  const winner = [...state.players].sort((a,b) => (b.stars||0)-(a.stars||0))[0];
  const titleEl = document.getElementById('round-complete-ronde');
  const displayEl = document.getElementById('round-winner-display');
  const nameEl = document.getElementById('round-winner-name');
  if (titleEl) titleEl.textContent = 'Ronde ' + state.ronde + ' Selesai!';
  if (displayEl) displayEl.textContent = 'Pemenang Ronde ' + state.ronde + ':';
  if (nameEl) nameEl.textContent = winner ? winner.name + ' (' + '⭐'.repeat(winner.stars||0) + ')' : '';
}

function renderNewRoundStats() {
  const c = document.getElementById('new-round-stats');
  if (!c) return;
  const sorted = [...state.players].sort((a,b) => (b.stars||0)-(a.stars||0));
  c.innerHTML = sorted.map(p =>
    '<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);">' +
    '<span style="font-weight:700;color:var(--text-primary);">' + escH(p.name) + '</span>' +
    '<span style="font-size:12px;color:var(--silver);">⭐' + (p.stars||0) + ' | 🔥' + (p.burns||0) + ' | 💀' + (p.burned||0) + '</span>' +
    '</div>'
  ).join('');
}

function startNewRound() {
  const names = [];
  for (let i = 0; i < 4; i++) {
    const el = document.getElementById('new-round-player-' + i);
    const n = el ? el.value.trim() : '';
    if (!n) { showToast('Nama pemain ' + (i+1) + ' tidak boleh kosong!', 'error'); return; }
    names.push(n);
  }
  const tEl = document.getElementById('new-round-target');
  const t = tEl ? parseInt(tEl.value, 10) : state.target;
  if (isNaN(t) || t <= 0) { showToast('Target tidak valid!', 'error'); return; }

  state.ronde++;
  state.puteran = 1;
  state.target = t;
  state.history = [];
  state.burnHistory = [];
  state.pendingBurnCandidates = [];
  state.chaseMap = {};
  state.sameRoundExRecovery = [];
  state.snapshots = [];
  state.lastAiComment = '';

  // Rebuild players — carry permanent stats
  state.players = names.map((name, i) => {
    const arch = state.archive[name] || {};
    const existing = state.players.find(p => p.name === name);
    return {
      id:                  existing ? existing.id : genId(),
      name:                name,
      score:               0,
      stars:               existing ? (existing.stars||0) : (arch.stars||0),
      burns:               existing ? (existing.burns||0) : (arch.burns||0),
      burned:              existing ? (existing.burned||0) : (arch.burned||0),
      tripleBurn:          existing ? (existing.tripleBurn||0) : (arch.tripleBurn||0),
      highestScore:        existing ? (existing.highestScore||0) : (arch.highestScore||0),
      isInRecoveryMode:    false,
      recoveryStartPuteran:null,
      rank:                i+1,
      prevRank:            i+1,
      burnedBy:            [],
    };
  });

  if (!state.achievements) state.achievements = {};
  state.players.forEach(p => {
    if (!state.achievements[p.id]) state.achievements[p.id] = { unlocked: [] };
    updateArchive(p);
  });

  state.gameActive = true;
  initChartData();
  applyRanks(state.players);
  saveState();

  buildGameUI();
  showPage('page-game');
  renderGamePage();
  showToast('🎮 Ronde ' + state.ronde + ' dimulai!', 'success');
}

/* =====================================================
   RESET GAME
   ===================================================== */
function confirmReset() {
  const m = document.getElementById('modal-reset');
  if (m) m.classList.add('active');
}

function executeReset() {
  const m = document.getElementById('modal-reset');
  if (m) m.classList.remove('active');
  stopAllAudio();

  // Keep permanent data
  const keepArchive = deepClone(state.archive);
  const keepAch     = deepClone(state.achievements);

  // Reset players — keep names and permanent stats, zero scores
  const resetPlayers = state.players.map((p, i) => ({
    id:                  p.id,
    name:                p.name,
    score:               0,
    stars:               p.stars || 0,
    burns:               p.burns || 0,
    burned:              p.burned || 0,
    tripleBurn:          p.tripleBurn || 0,
    highestScore:        p.highestScore || 0,
    isInRecoveryMode:    false,
    recoveryStartPuteran:null,
    rank:                i+1,
    prevRank:            i+1,
    burnedBy:            [],
  }));

  // Reset state
  state.players               = resetPlayers;
  state.ronde                 = 1;
  state.puteran               = 1;
  state.gameActive            = false;
  state.history               = [];
  state.burnHistory           = [];
  state.pendingBurnCandidates = [];
  state.chaseMap              = {};
  state.sameRoundExRecovery   = [];
  state.snapshots             = [];
  state.lastAiComment         = '';
  state.chartData             = {};
  state.archive               = keepArchive;
  state.achievements          = keepAch;

  saveState();
  showPage('page-setup');
  showToast('🗑️ Game direset! Statistik permanen tetap tersimpan.', 'success');
}

/* =====================================================
   EDIT NAME
   ===================================================== */
function openEditName(playerId) {
  const p = getPlayer(playerId);
  if (!p) return;
  const m = document.getElementById('modal-edit-name');
  if (!m) return;
  m.dataset.playerId = playerId;
  const inp = document.getElementById('edit-name-input');
  if (inp) inp.value = p.name;
  m.classList.add('active');
}

function saveEditName() {
  const m = document.getElementById('modal-edit-name');
  if (!m) return;
  const playerId = m.dataset.playerId;
  const inp = document.getElementById('edit-name-input');
  const newName = inp ? inp.value.trim() : '';
  if (!newName) { showToast('Nama tidak boleh kosong!', 'error'); return; }
  const p = getPlayer(playerId);
  if (!p) return;
  const oldName = p.name;
  p.name = newName;

  // Update archive: copy old to new name if not exists
  if (state.archive[oldName] && !state.archive[newName]) {
    state.archive[newName] = deepClone(state.archive[oldName]);
  }
  updateArchive(p);

  m.classList.remove('active');
  buildGameUI();
  renderGamePage();
  saveState();
  showToast('✅ Nama ' + oldName + ' diubah ke ' + newName, 'success');
}

/* =====================================================
   BONUS INPUT HELPERS
   ===================================================== */
function setBonusForPlayer(playerId, bonusType) {
  const bonusTag = document.getElementById('bonus-tag-' + playerId);
  const inputEl  = document.getElementById('score-input-' + playerId);
  if (!bonusTag || !inputEl) return;

  const currentBonus = bonusTag.dataset.bonus || '';
  const BONUS_VALS = { triss: 300, tutup: 250 };
  const currentBonusVal = BONUS_VALS[currentBonus] || 0;
  const newBonusVal     = BONUS_VALS[bonusType]     || 0;

  if (currentBonus === bonusType) {
    // Toggle off: remove bonus
    const curr = parseInt(inputEl.value, 10) || 0;
    bonusTag.dataset.bonus = '';
    bonusTag.textContent   = '';
    bonusTag.className     = 'btn-bonus-tag';
    const newVal = curr - currentBonusVal;
    inputEl.value = newVal === 0 ? '' : newVal;
  } else {
    // Remove old bonus, add new
    const curr = (parseInt(inputEl.value, 10) || 0) - currentBonusVal;
    bonusTag.dataset.bonus = bonusType;
    bonusTag.textContent   = bonusType === 'triss' ? 'Triss +300 ✕' : 'Tutup +250 ✕';
    bonusTag.className     = 'btn-bonus-tag active-bonus';
    inputEl.value          = curr + newBonusVal;
  }
  // Update input color
  const v = parseInt(inputEl.value, 10) || 0;
  inputEl.className = 'score-input-field' + (v > 0 ? ' positive' : (v < 0 ? ' negative' : ''));
}

function handleScoreInput(e) {
  const v = parseInt(e.target.value, 10);
  if (isNaN(v)) { e.target.className = 'score-input-field'; return; }
  e.target.className = 'score-input-field' + (v > 0 ? ' positive' : (v < 0 ? ' negative' : ''));
}

/* =====================================================
   PAGE & TAB NAVIGATION
   ===================================================== */
function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const target = document.getElementById(pageId);
  if (target) target.classList.add('active');

  // Bottom reset bar
  const resetBar = document.getElementById('bottom-bar-reset');
  if (resetBar) {
    resetBar.style.display = (pageId === 'page-game') ? 'flex' : 'none';
  }
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  const btn = document.querySelector('[data-tab="' + tabId + '"]');
  const tab = document.getElementById('tab-' + tabId);
  if (btn) btn.classList.add('active');
  if (tab) tab.classList.add('active');
  if (tabId === 'chart') setTimeout(renderChart, 80);
}

/* =====================================================
   THEME, FULLSCREEN, SCREENSHOT
   ===================================================== */
function toggleTheme() {
  document.body.classList.toggle('light-mode');
  const btn = document.getElementById('btn-theme');
  if (btn) btn.textContent = document.body.classList.contains('light-mode') ? '🌙' : '☀️';
  localStorage.setItem('scoreCekih_theme', document.body.classList.contains('light-mode') ? 'light' : 'dark');
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => showToast('Fullscreen tidak didukung di perangkat ini', 'error'));
  } else {
    document.exitFullscreen();
  }
}

function takeScreenshot() {
  showToast('📸 Gunakan tombol screenshot perangkat Anda (Volume Bawah + Power)', '', 3000);
}

/* =====================================================
   BUILD GAME UI (dynamic elements)
   ===================================================== */
function buildGameUI() {
  buildPlayerCards();
  buildScoreInputs();
}

function buildPlayerCards() {
  const grid = document.getElementById('players-grid');
  if (!grid) return;
  grid.innerHTML = '';
  state.players.forEach((p, idx) => {
    const card = document.createElement('div');
    card.id = 'player-card-' + p.id;
    card.className = 'player-card';
    card.innerHTML =
      '<div class="card-rank-badge" id="card-rank-' + p.id + '"></div>' +
      '<div class="card-badges" id="card-badges-' + p.id + '"></div>' +
      '<div class="player-name" id="card-name-' + p.id + '">' + escH(p.name) + '</div>' +
      '<div class="player-score" id="card-score-' + p.id + '">0</div>' +
      '<div class="player-stars" id="card-stars-' + p.id + '"></div>' +
      '<div class="player-rank-text" id="card-ranktext-' + p.id + '">Peringkat #1</div>' +
      '<div class="card-bottom-row">' +
        '<button class="btn-edit-name" onclick="openEditName(\'' + p.id + '\')">✏️ Edit</button>' +
      '</div>';
    grid.appendChild(card);
  });
}

function buildScoreInputs() {
  const grid = document.getElementById('score-inputs-grid');
  if (!grid) return;
  grid.innerHTML = '';
  state.players.forEach((p, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'score-input-wrap';
    wrap.innerHTML =
      '<div class="score-input-label">' +
        '<div class="player-initial" style="background:linear-gradient(135deg,' + PLAYER_COLORS[idx % 4] + 'aa,' + PLAYER_COLORS[idx % 4] + ')">' + escH(p.name.charAt(0).toUpperCase()) + '</div>' +
        '<span class="player-name-label" id="input-label-name-' + p.id + '">' + escH(p.name) + '</span>' +
      '</div>' +
      '<input type="number" id="score-input-' + p.id + '" class="score-input-field"' +
        ' placeholder="0" autocomplete="off" inputmode="numeric" />' +
      '<div class="bonus-row">' +
        '<button class="btn-bonus triss" onclick="setBonusForPlayer(\'' + p.id + '\',\'triss\')">Triss +300</button>' +
        '<button class="btn-bonus tutup" onclick="setBonusForPlayer(\'' + p.id + '\',\'tutup\')">Tutup +250</button>' +
        '<span class="btn-bonus-tag" id="bonus-tag-' + p.id + '" data-bonus="" onclick="setBonusForPlayer(\'' + p.id + '\',this.dataset.bonus)"></span>' +
      '</div>';
    const input = wrap.querySelector('input');
    if (input) input.addEventListener('input', handleScoreInput);
    grid.appendChild(wrap);
  });
}

/* =====================================================
   RENDER PLAYER CARD
   ===================================================== */
function renderPlayerCard(player) {
  const danger = getDanger(player.score, state.target);

  // Card element
  const card = document.getElementById('player-card-' + player.id);
  if (card) {
    card.className = 'player-card rank-' + player.rank + ' ' + danger.cls;
  }

  // Rank badge
  const rankEl = document.getElementById('card-rank-' + player.id);
  if (rankEl) rankEl.textContent = RANK_EMOJIS[(player.rank - 1)] || String(player.rank);

  // Badges
  const badgesEl = document.getElementById('card-badges-' + player.id);
  if (badgesEl) {
    badgesEl.innerHTML = '';
    if (player.isInRecoveryMode) {
      const rb = document.createElement('span');
      rb.className = 'badge badge-recovery';
      rb.textContent = '🔄 Recovery';
      badgesEl.appendChild(rb);
    }
    const db = document.createElement('span');
    db.className = 'badge ' + danger.badge;
    db.textContent = danger.label;
    badgesEl.appendChild(db);
  }

  // Name
  const nameEl = document.getElementById('card-name-' + player.id);
  if (nameEl) nameEl.textContent = player.name;

  // Score
  const scoreEl = document.getElementById('card-score-' + player.id);
  if (scoreEl) {
    if (player.score < 0) {
      scoreEl.className = 'player-score minus';
      scoreEl.innerHTML = player.score + ' <span class="minus-icon">👎</span>';
    } else {
      scoreEl.className = 'player-score';
      scoreEl.textContent = player.score;
    }
  }

  // Stars
  const starsEl = document.getElementById('card-stars-' + player.id);
  if (starsEl) starsEl.textContent = (player.stars || 0) > 0 ? '⭐'.repeat(player.stars) : '';

  // Rank text
  const rankTextEl = document.getElementById('card-ranktext-' + player.id);
  if (rankTextEl) rankTextEl.textContent = 'Peringkat #' + player.rank;

  // Input label name
  const labelNameEl = document.getElementById('input-label-name-' + player.id);
  if (labelNameEl) labelNameEl.textContent = player.name;
}

/* =====================================================
   RENDER GAME PAGE
   ===================================================== */
function renderGamePage() {
  // Info bar
  const rEl = document.getElementById('info-ronde');
  const pEl = document.getElementById('info-puteran');
  const tEl = document.getElementById('info-target');
  if (rEl) rEl.textContent = state.ronde;
  if (pEl) pEl.textContent = state.puteran;
  if (tEl) tEl.textContent = state.target;

  // Player cards
  state.players.forEach(p => renderPlayerCard(p));

  // Tabs
  renderRankingTab();
  renderHistoryTab();
  renderAchievementTab();
  renderStatsTab();
  renderArchiveTab();
  // Chart rendered on tab switch
}

/* =====================================================
   RENDER TABS
   ===================================================== */
function renderRankingTab() {
  const list = document.getElementById('ranking-list');
  if (!list) return;
  const sorted = [...state.players].sort((a,b) => b.score - a.score);
  list.innerHTML = '';
  sorted.forEach((p, i) => {
    const item = document.createElement('div');
    item.className = 'ranking-item rank-' + (i+1);
    const scoreCls = p.score < 0 ? 'minus' : '';
    const recBadge = p.isInRecoveryMode ? ' <span class="badge badge-recovery" style="font-size:10px;">🔄</span>' : '';
    item.innerHTML =
      '<div class="rank-number">' + (RANK_EMOJIS[i] || (i+1)) + '</div>' +
      '<div class="rank-player-info">' +
        '<div class="rank-player-name">' + escH(p.name) + recBadge + '</div>' +
        '<div class="rank-player-score ' + scoreCls + '">' + p.score + '</div>' +
        '<div class="rank-player-meta">🔥 Burns: ' + (p.burns||0) + ' | 💀 Terbakar: ' + (p.burned||0) + '</div>' +
      '</div>' +
      '<div class="rank-stars">' + (p.stars > 0 ? '⭐'.repeat(p.stars) : '') + '</div>';
    list.appendChild(item);
  });
}

function renderHistoryTab() {
  const list = document.getElementById('history-list');
  if (!list) return;
  if (state.history.length === 0) {
    list.innerHTML = '<div style="color:var(--silver);text-align:center;padding:24px 0;">Belum ada history puteran</div>';
    return;
  }
  list.innerHTML = '';
  state.history.forEach(entry => {
    const item = document.createElement('div');
    item.className = 'history-item';
    const scoresHtml = state.players.map(p => {
      const delta = entry.scores ? (entry.scores[p.id] !== undefined ? entry.scores[p.id] : 0) : 0;
      const total = entry.totals ? (entry.totals[p.id] !== undefined ? entry.totals[p.id] : 0) : 0;
      const cls   = delta > 0 ? 'positive' : (delta < 0 ? 'negative' : '');
      const sign  = delta > 0 ? '+' : '';
      return '<span class="history-score-item ' + cls + '">' + escH(p.name) + ': ' + sign + delta + ' (' + total + ')</span>';
    }).join('');
    const burnsHtml = (entry.burns||[]).map(b =>
      '<div class="history-burn-item">🔥 ' + escH(b.burnerName) + ' membakar ' + escH(b.victimName) + '</div>'
    ).join('');
    item.innerHTML =
      '<div class="history-turn">Ronde ' + entry.ronde + ' · Puteran ' + entry.puteran + '</div>' +
      '<div class="history-scores">' + scoresHtml + '</div>' +
      (burnsHtml ? '<div class="history-burn-line">' + burnsHtml + '</div>' : '');
    list.appendChild(item);
  });
}

function renderAchievementTab() {
  const grid = document.getElementById('achievement-grid');
  if (!grid) return;
  grid.innerHTML = '';
  state.players.forEach(p => {
    const playerAch = (state.achievements && state.achievements[p.id]) ? state.achievements[p.id] : { unlocked: [] };
    const secTitle = document.createElement('div');
    secTitle.className = 'player-stats-name';
    secTitle.textContent = '🏆 ' + p.name;
    grid.appendChild(secTitle);
    ACH_DEFS.forEach(def => {
      const unlocked = playerAch.unlocked.includes(def.id);
      const item = document.createElement('div');
      item.className = 'achievement-item' + (unlocked ? ' unlocked' : '');
      item.innerHTML =
        '<div class="achievement-icon">' + (unlocked ? def.icon : '🔒') + '</div>' +
        '<div class="achievement-info">' +
          '<div class="achievement-name">' + def.name + '</div>' +
          '<div class="achievement-desc">' + def.desc + '</div>' +
        '</div>' +
        '<div class="achievement-badge ' + (unlocked?'unlocked':'locked') + '">' + (unlocked?'UNLOCK':'LOCKED') + '</div>';
      grid.appendChild(item);
    });
  });
}

function renderStatsTab() {
  const c = document.getElementById('stats-container');
  if (!c) return;
  c.innerHTML = '';
  state.players.forEach(p => {
    const sec = document.createElement('div');
    sec.className = 'player-stats-section';
    sec.innerHTML =
      '<div class="player-stats-name">📊 ' + escH(p.name) + '</div>' +
      '<div class="stats-grid">' +
        '<div class="stat-card"><div class="stat-value">' + p.score + '</div><div class="stat-label">Skor Saat Ini</div></div>' +
        '<div class="stat-card"><div class="stat-value">' + (p.highestScore||0) + '</div><div class="stat-label">Skor Tertinggi</div></div>' +
        '<div class="stat-card"><div class="stat-value">⭐ ' + (p.stars||0) + '</div><div class="stat-label">Bintang</div></div>' +
        '<div class="stat-card"><div class="stat-value">🔥 ' + (p.burns||0) + '</div><div class="stat-label">Total Burns</div></div>' +
        '<div class="stat-card"><div class="stat-value">💀 ' + (p.burned||0) + '</div><div class="stat-label">Terbakar</div></div>' +
        '<div class="stat-card"><div class="stat-value">💥 ' + (p.tripleBurn||0) + '</div><div class="stat-label">Triple Burn</div></div>' +
      '</div>';
    c.appendChild(sec);
  });
}

function renderArchiveTab() {
  const list = document.getElementById('archive-list');
  if (!list) return;
  const entries = Object.entries(state.archive || {});
  if (entries.length === 0) {
    list.innerHTML = '<div style="color:var(--silver);text-align:center;padding:24px 0;">Belum ada data arsip pemain</div>';
    return;
  }
  list.innerHTML = '';
  entries.forEach(([name, data]) => {
    const item = document.createElement('div');
    item.className = 'archive-item';
    item.innerHTML =
      '<div class="archive-name">👤 ' + escH(name) + '</div>' +
      '<div class="archive-stats">' +
        '<div class="archive-stat">⭐ Bintang: <span>' + (data.stars||0) + '</span></div>' +
        '<div class="archive-stat">🔥 Burns: <span>' + (data.burns||0) + '</span></div>' +
        '<div class="archive-stat">💀 Terbakar: <span>' + (data.burned||0) + '</span></div>' +
        '<div class="archive-stat">💥 Triple: <span>' + (data.tripleBurn||0) + '</span></div>' +
        '<div class="archive-stat">🏆 Max Skor: <span>' + (data.highestScore||0) + '</span></div>' +
      '</div>';
    list.appendChild(item);
  });
}

/* =====================================================
   CHART RENDERING
   ===================================================== */
function renderChart() {
  const canvas = document.getElementById('score-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0) return;
  canvas.width  = rect.width  * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const W  = rect.width;
  const H  = rect.height;
  const PL = 46, PR = 16, PT = 16, PB = 28;
  const CW = W - PL - PR;
  const CH = H - PT - PB;

  ctx.clearRect(0, 0, W, H);

  const players = state.players;
  const dataByPlayer = players.map(p => state.chartData[p.id] || [0]);
  const maxPts = Math.max(...dataByPlayer.map(d => d.length), 2);

  // Find min/max
  let minS = 0, maxS = state.target;
  dataByPlayer.forEach(d => d.forEach(s => {
    if (s < minS) minS = s;
    if (s > maxS) maxS = s;
  }));
  const range = maxS - minS || 1;

  function toX(i) { return PL + (i / (maxPts - 1)) * CW; }
  function toY(s) { return PT + CH - ((s - minS) / range) * CH; }

  // Background grid
  const gridCount = 5;
  for (let g = 0; g <= gridCount; g++) {
    const y = PT + (g / gridCount) * CH;
    const val = Math.round(maxS - (g / gridCount) * range);
    ctx.strokeStyle = 'rgba(201,168,76,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PL, y); ctx.lineTo(PL + CW, y); ctx.stroke();
    ctx.fillStyle = 'rgba(176,184,193,0.65)';
    ctx.font = '10px Arial';
    ctx.textAlign = 'right';
    ctx.fillText(val, PL - 4, y + 4);
  }

  // Target line
  const tY = toY(state.target);
  if (tY >= PT && tY <= PT + CH) {
    ctx.strokeStyle = 'rgba(201,168,76,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(PL, tY); ctx.lineTo(PL + CW, tY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(201,168,76,0.8)';
    ctx.font = '10px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('🎯 ' + state.target, PL + 4, tY - 4);
  }

  // Zero line (if min < 0)
  if (minS < 0) {
    const zY = toY(0);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PL, zY); ctx.lineTo(PL + CW, zY); ctx.stroke();
  }

  // Player lines
  players.forEach((p, idx) => {
    const data  = state.chartData[p.id] || [0];
    const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    data.forEach((s, i) => {
      const x = toX(i), y = toY(s);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Dots
    data.forEach((s, i) => {
      const x = toX(i), y = toY(s);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#0a0a0a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  });

  // X-axis labels
  const step = Math.max(1, Math.floor(maxPts / 6));
  for (let i = 0; i < maxPts; i += step) {
    ctx.fillStyle = 'rgba(176,184,193,0.55)';
    ctx.font = '10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('P' + i, toX(i), PT + CH + 18);
  }

  renderChartLegend();
}

function renderChartLegend() {
  const legend = document.getElementById('chart-legend');
  if (!legend) return;
  legend.innerHTML = '';
  state.players.forEach((p, idx) => {
    const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = '<div class="legend-dot" style="background:' + color + '"></div><span>' + escH(p.name) + '</span>';
    legend.appendChild(item);
  });
}

/* =====================================================
   SETUP PAGE
   ===================================================== */
function setTarget(val) {
  state.target = val;
  document.querySelectorAll('.target-preset-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.val, 10) === val);
  });
  const customEl = document.getElementById('setup-target-custom');
  if (customEl) { customEl.value = ''; customEl.placeholder = String(val); }
}

function startGame() {
  const names = [];
  for (let i = 1; i <= 4; i++) {
    const el = document.getElementById('setup-player-' + i);
    const n = el ? el.value.trim() : '';
    if (!n) { showToast('Nama pemain ' + i + ' tidak boleh kosong!', 'error'); return; }
    names.push(n);
  }

  // Determine target
  const customEl = document.getElementById('setup-target-custom');
  const customVal = customEl ? parseInt(customEl.value, 10) : NaN;
  const target = (!isNaN(customVal) && customVal > 0) ? customVal : state.target;
  if (!target || target <= 0) { showToast('Target tidak valid!', 'error'); return; }

  state.ronde               = 1;
  state.puteran             = 1;
  state.target              = target;
  state.history             = [];
  state.burnHistory         = [];
  state.pendingBurnCandidates = [];
  state.chaseMap            = {};
  state.sameRoundExRecovery = [];
  state.snapshots           = [];
  state.lastAiComment       = '';

  state.players = names.map((name, i) => {
    const arch = state.archive[name] || {};
    return {
      id:                   genId(),
      name:                 name,
      score:                0,
      stars:                arch.stars        || 0,
      burns:                arch.burns        || 0,
      burned:               arch.burned       || 0,
      tripleBurn:           arch.tripleBurn   || 0,
      highestScore:         arch.highestScore || 0,
      isInRecoveryMode:     false,
      recoveryStartPuteran: null,
      rank:                 i + 1,
      prevRank:             i + 1,
      burnedBy:             [],
    };
  });

  if (!state.achievements) state.achievements = {};
  state.players.forEach(p => {
    if (!state.achievements[p.id]) state.achievements[p.id] = { unlocked: [] };
    updateArchive(p);
  });

  state.gameActive = true;
  initChartData();
  applyRanks(state.players);
  saveState();

  buildGameUI();
  showPage('page-game');
  renderGamePage();
  showToast('🎮 Permainan dimulai! Target: ' + target, 'success');
}

/* =====================================================
   LOADING SCREEN
   ===================================================== */
function runLoadingScreen(onComplete) {
  const bar    = document.querySelector('.loading-bar');
  const status = document.querySelector('.loading-status');
  const steps  = [
    { pct: 15,  txt: 'Memuat aset...' },
    { pct: 35,  txt: 'Membaca LocalStorage...' },
    { pct: 55,  txt: 'Memulihkan save game...' },
    { pct: 75,  txt: 'Menyiapkan antarmuka...' },
    { pct: 95,  txt: 'Hampir selesai...' },
    { pct: 100, txt: 'Siap!' },
  ];
  let i = 0;
  function next() {
    if (i >= steps.length) {
      setTimeout(function() {
        const screen = document.getElementById('loading-screen');
        if (screen) screen.classList.add('fade-out');
        setTimeout(onComplete, 800);
      }, 400);
      return;
    }
    const step = steps[i++];
    if (bar) bar.style.width = step.pct + '%';
    if (status) status.textContent = step.txt;
    setTimeout(next, 380);
  }
  next();
}

/* =====================================================
   INIT APP
   ===================================================== */
function initApp() {
  // Init audio
  initAudio();

  // Load theme
  const savedTheme = localStorage.getItem('scoreCekih_theme');
  if (savedTheme === 'light') {
    document.body.classList.add('light-mode');
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = '🌙';
  }

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function() {
      navigator.serviceWorker.register('sw.js').catch(function(e) {
        console.warn('SW registration failed:', e);
      });
    });
  }

  // Edit name enter key
  const editInput = document.getElementById('edit-name-input');
  if (editInput) {
    editInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') saveEditName();
    });
  }

  // Setup target inputs
  document.querySelectorAll('.target-preset-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.val, 10) === state.target);
  });

  // Custom target input
  const customTarget = document.getElementById('setup-target-custom');
  if (customTarget) {
    customTarget.addEventListener('input', function() {
      const v = parseInt(this.value, 10);
      if (!isNaN(v) && v > 0) {
        state.target = v;
        document.querySelectorAll('.target-preset-btn').forEach(b => b.classList.remove('active'));
      }
    });
  }

  // New round target default
  const nrTarget = document.getElementById('new-round-target');
  if (nrTarget) {
    nrTarget.addEventListener('focus', function() {
      if (!this.value) this.value = state.target;
    });
  }

  // Run loading screen
  runLoadingScreen(function() {
    const loaded = loadState();

    if (loaded && state.gameActive && state.players && state.players.length > 0) {
      // Restore game session
      state.sameRoundExRecovery = state.sameRoundExRecovery || [];
      if (!state.achievements) state.achievements = {};
      state.players.forEach(p => {
        if (!state.achievements[p.id]) state.achievements[p.id] = { unlocked: [] };
      });

      buildGameUI();
      showPage('page-game');
      renderGamePage();
      renderBurnSection();

      // Restore AI comment
      const aiEl = document.getElementById('ai-comment-text');
      if (aiEl && state.lastAiComment) aiEl.textContent = state.lastAiComment;
    } else {
      showPage('page-setup');
    }
  });
}

/* =====================================================
   RESIZE HANDLER
   ===================================================== */
let _resizeTimer = null;
window.addEventListener('resize', function() {
  clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(renderChart, 300);
});

/* =====================================================
   DOM READY
   ===================================================== */
document.addEventListener('DOMContentLoaded', initApp);

/* game.js — Final Dev Mode
   - Restart (Option A) => resets progress but keeps BEST + leaderboard
   - Hard Reset (Option B) => clears BEST, leaderboard, XP, achievements, targets (preserves themes/settings)
   - Full settings: themes, tile styles, emoji packs, sound packs
   - Arrow keys only + U=undo + R=restart
   - Toasts / Particles / Confetti / AudioEngine
*/

/* eslint-disable no-console */
document.addEventListener('DOMContentLoaded', () => {

  /* ==========================================
     DOM references
  ========================================== */
  const startScreen = document.getElementById('startScreen');
  const startBtn = document.getElementById('startBtn');
  const openLevelFromStart = document.getElementById('openLevelFromStart');
  const openSettingsStart = document.getElementById('openSettingsStart');

  const levelModal = document.getElementById('levelModal');
  const closeLevel = document.getElementById('closeLevel');
  const customApply = document.getElementById('customApply');

  const mainContainer = document.getElementById('mainContainer');
  const board = document.getElementById('board');
  const tileLayer = document.getElementById('tileLayer');
  const boardWrap = document.getElementById('boardWrap');

  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const xpInfo = document.getElementById('xpInfo');
  const xpBar = document.getElementById('xpBar');
  const timerPill = document.getElementById('timerPill');
  const playerName = document.getElementById('playerName');

  const settingsBtn = document.getElementById('settingsBtn');
  const settingsDrawer = document.getElementById('settingsDrawer');
  const settingsClose = document.getElementById('settingsClose');
  const settingsCloseTop = document.getElementById('settingsCloseTop');

  const themeRow = document.getElementById('themeRow');
  const tileRow = document.getElementById('tileRow');
  const emojiRow = document.getElementById('emojiRow');
  const soundRow = document.getElementById('soundRow');

  const undoBtn = document.getElementById('undoBtn');
  const newBtn = document.getElementById('newBtn');
  const restartBtn = document.getElementById('restartBtn');
  const muteBtn = document.getElementById('muteBtn');

  const hintBtn = document.getElementById('hintBtn');
  const demoBtn = document.getElementById('demoBtn');
  const shareBtn = document.getElementById('shareBtn');
  const leaderBtn = document.getElementById('leaderBtn');

  const targetLabel = document.getElementById('targetLabel');
  const currentMax = document.getElementById('currentMax');

  const targetStatusEl = document.getElementById('targetStatus');
  const achList = document.getElementById('achList');
  const leaderboardList = document.getElementById('leaderboardList');

  const particlesCanvas = document.getElementById('bgParticles');
  const confettiCanvas = document.getElementById('confetti');
  const toastWrap = document.getElementById('toastWrap');

  const hardResetBtn = document.getElementById('hardResetBtn');

  /* ==========================================
     State & Constants
  ========================================== */
  let SIZE = 4;
  let grid = [];
  let score = 0;
  let best = parseInt(localStorage.getItem('nf_best') || '0', 10) || 0;
  let xp = parseInt(localStorage.getItem('nf_xp') || '0', 10) || 0;
  let prevState = null; // single-level undo
  let startTime = null;
  let timerInterval = null;
  let demoInterval = null;

  let tileStyle = localStorage.getItem('nf_tileStyle') || 'glossy';
  let emojiPack = localStorage.getItem('nf_emoji') || 'default';
  let soundPack = localStorage.getItem('nf_sound') || 'hybrid';
  let muted = localStorage.getItem('nf_muted') === '1';

  const TARGETS = [128, 256, 512, 1024, 2048];
  const reached = new Set(JSON.parse(localStorage.getItem('nf_reached') || '[]'));

  /* ==========================================
     Utilities: Toast, escapeHtml
  ========================================== */
  function toast(txt, ttl = 1200) {
    if (!toastWrap) return;
    const el = document.createElement('div');
    el.className = 'toastItem';
    el.textContent = txt;
    el.style.transition = 'opacity .25s, transform .25s';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    toastWrap.appendChild(el);
    requestAnimationFrame(() => {
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
    });
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 300);
    }, ttl);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ==========================================
     AudioEngine — layered WebAudio
     Provides: moveSfx, spawnSfx, mergeSfx, milestoneSfx, undoSfx, clickSfx
     plus setMuted and setPack
  ========================================== */
  const AudioEngine = (function () {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.connect(ctx.destination); master.gain.value = 0.9;
    let mutedLocal = muted;

    function resume() { if (ctx.state === 'suspended') ctx.resume().catch(() => { }); }

    function osc(freq, time = 0.06, type = 'sine', gain = 0.5) {
      if (mutedLocal) return;
      resume();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.value = 0;
      o.connect(g); g.connect(master);
      const t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + time);
      o.start(t0); o.stop(t0 + time + 0.02);
    }

    function noiseBurst(duration = 0.04, vol = 0.05) {
      if (mutedLocal) return;
      resume();
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize / 6));
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const g = ctx.createGain(); g.gain.value = vol;
      src.connect(g); g.connect(master); src.start();
    }

    function moveSfx() {
      if (soundPack === 'water') { osc(360, 0.04, 'sine', 0.06); noiseBurst(0.04, 0.05); }
      else if (soundPack === 'bubble') { osc(420, 0.05, 'triangle', 0.06); noiseBurst(0.03, 0.04); }
      else if (soundPack === 'magic') { osc(720, 0.06, 'sine', 0.08); noiseBurst(0.04, 0.05); }
      else { osc(420, 0.04, 'triangle', 0.08); noiseBurst(0.04, 0.06); }
    }
    function spawnSfx() { osc(620, 0.06, 'sine', 0.12); noiseBurst(0.035, 0.05); }
    function mergeSfx() { osc(520, 0.14, 'sine', 0.28); osc(760, 0.12, 'sine', 0.16); noiseBurst(0.06, 0.08); }
    function milestoneSfx() { osc(920, 0.25, 'sine', 0.36); osc(1180, 0.18, 'sine', 0.18); }
    function undoSfx() { osc(300, 0.10, 'triangle', 0.18); }
    function clickSfx() { osc(440, 0.06, 'triangle', 0.08); }

    function setMuted(v) { mutedLocal = !!v; localStorage.setItem('nf_muted', mutedLocal ? '1' : '0'); }
    function setPack(p) { soundPack = p; localStorage.setItem('nf_sound', p); }

    return { moveSfx, spawnSfx, mergeSfx, milestoneSfx, undoSfx, clickSfx, setMuted, setPack, resume };
  })();

  // ensure UI mute reflects state
  if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';
  AudioEngine.setMuted && AudioEngine.setMuted(muted);

  /* ==========================================
     Particles background (subtle)
  ========================================== */
  if (particlesCanvas && particlesCanvas.getContext) {
    const ctx = particlesCanvas.getContext('2d');
    function resizeParticles() { particlesCanvas.width = window.innerWidth; particlesCanvas.height = window.innerHeight; }
    window.addEventListener('resize', resizeParticles); resizeParticles();
    const parts = Array.from({ length: 30 }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: 6 + Math.random() * 18, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3, hue: Math.random() * 360 }));
    (function loop() {
      ctx.clearRect(0, 0, particlesCanvas.width, particlesCanvas.height);
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < -50) p.x = innerWidth + 50; if (p.x > innerWidth + 50) p.x = -50;
        if (p.y < -50) p.y = innerHeight + 50; if (p.y > innerHeight + 50) p.y = -50;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `hsla(${p.hue},80%,80%,0.12)`); g.addColorStop(1, `hsla(${p.hue},70%,88%,0.02)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(loop);
    })();
  }

  /* ==========================================
     Confetti utility
  ========================================== */
  let confettiAnim = null;
  if (confettiCanvas && confettiCanvas.getContext) {
    const ctx = confettiCanvas.getContext('2d');
    function resizeConf() { confettiCanvas.width = innerWidth; confettiCanvas.height = innerHeight; }
    window.addEventListener('resize', resizeConf); resizeConf();
    function startConfetti(kind = 'mini') {
      const w = confettiCanvas.width, h = confettiCanvas.height;
      const count = kind === 'mini' ? 36 : (kind === 'medium' ? 80 : 160);
      const pieces = Array.from({ length: count }, () => ({ x: Math.random() * w, y: -Math.random() * h, vx: (Math.random() - 0.5) * (kind === 'full' ? 6 : 3), vy: Math.random() * (kind === 'full' ? 6 : 3) + 2, sz: 6 + Math.random() * (kind === 'full' ? 12 : 6), rot: Math.random() * 360, color: `hsl(${Math.random() * 360},80%,60%)` }));
      let t0 = null;
      function step(ts) {
        if (!t0) t0 = ts;
        ctx.clearRect(0, 0, w, h);
        for (const p of pieces) {
          p.x += p.vx; p.y += p.vy; p.rot += 8;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot * Math.PI / 180);
          ctx.fillStyle = p.color; ctx.fillRect(-p.sz / 2, -p.sz / 2, p.sz, p.sz * 0.6);
          ctx.restore();
          if (p.y > h + 80) { p.y = -40; p.x = Math.random() * w; }
        }
        confettiAnim = requestAnimationFrame(step);
      }
      if (confettiAnim) cancelAnimationFrame(confettiAnim);
      confettiAnim = requestAnimationFrame(step);
      setTimeout(() => { if (confettiAnim) cancelAnimationFrame(confettiAnim); confettiAnim = null; ctx.clearRect(0, 0, w, h); }, kind === 'full' ? 4200 : (kind === 'medium' ? 3200 : 2200));
    }
    window.startConfetti = startConfetti;
  }

  /* ==========================================
     Emoji packs (many options)
  ========================================== */
  const EMOJI_PACKS = {
    default: { name: 'Education', map: { 2: '👶', 4: '📚', 8: '💻', 16: '📖', 32: '📝', 64: '🧠', 128: '🔬', 256: '🧩', 512: '📡', 1024: '🔭', 2048: '🎓' } },
    glossy: { name: 'Glossy', map: { 2: '✨', 4: '🌟', 8: '🎉', 16: '💫', 32: '🎊', 64: '🌈', 128: '🪄', 256: '🔥', 512: '🚀', 1024: '🏆', 2048: '👑' } },
    animals: { name: 'Animals', map: { 2: '🐣', 4: '🐶', 8: '🐱', 16: '🐵', 32: '🦊', 64: '🦁', 128: '🐯', 256: '🐼', 512: '🐨', 1024: '🐸', 2048: '🦄' } },
    tools: { name: 'Tools', map: { 2: '⚙', 4: '🔧', 8: '🛠', 16: '🔩', 32: '🔨', 64: '🪛', 128: '🧰', 256: '📡', 512: '🖥', 1024: '📡', 2048: '🔭' } },
    colors: { name: 'Colors', map: { 2: '🔴', 4: '🔵', 8: '🟢', 16: '🟣', 32: '🟡', 64: '🟠', 128: '⚪', 256: '⚫', 512: '🔺', 1024: '🔻', 2048: '⭐' } },
    science: { name: 'Science', map: { 2: '🔬', 4: '🧪', 8: '⚗', 16: '🧫', 32: '🧬', 64: '🔭', 128: '🧲', 256: '🧴', 512: '🧾', 1024: '📡', 2048: '🧪' } },
    gaming: { name: 'Gaming', map: { 2: '🎮', 4: '🕹', 8: '🎯', 16: '🏆', 32: '🧩', 64: '🔋', 128: '💎', 256: '🪙', 512: '🛡', 1024: '⚔', 2048: '👾' } },
    candy: { name: 'Candy', map: { 2: '🍬', 4: '🍭', 8: '🍫', 16: '🍩', 32: '🍪', 64: '🧁', 128: '🥧', 256: '🍰', 512: '🍯', 1024: '🍦', 2048: '🍒' } },
    crystal: { name: 'Crystal', map: { 2: '🔹', 4: '🔸', 8: '🔷', 16: '🔶', 32: '🔔', 64: '💠', 128: '💎', 256: '🔰', 512: '🔱', 1024: '🔯', 2048: '💠' } }
  };

  function emojiFor(val) {
    const pack = EMOJI_PACKS[emojiPack] || EMOJI_PACKS.default;
    return pack.map && pack.map[val] ? pack.map[val] : String(val);
  }

  /* ==========================================
     Grid helpers & rendering
  ========================================== */
  function resetGrid() { grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(0)); }
  function cloneGrid(g) { return g.map(r => r.slice()); }

  function tileSizePx() { return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--tile-size')) || 92; }
  function gapPx() { return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--gap')) || 12; }

  function renderBoardCells() {
    if (!board) return;
    board.innerHTML = '';
    board.style.gridTemplateColumns = `repeat(${SIZE}, var(--tile-size))`;
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div'); cell.className = 'cell';
      board.appendChild(cell);
    }
    if (tileLayer) tileLayer.innerHTML = '';
  }

  function posPx(r, c) {
    const ts = tileSizePx(), g = gapPx();
    return { left: c * (ts + g), top: r * (ts + g) };
  }

  function createTileEl(r, c, val, opts = { pop: false }) {
    if (!tileLayer) return null;
    const el = document.createElement('div');
    el.className = `tile ${tileStyle}`;
    el.dataset.r = String(r); el.dataset.c = String(c); el.dataset.v = String(val);
    const emoji = emojiFor(val);
    el.innerHTML = `<div class="emoji">${emoji}</div><div class="num">${val}</div>`;
    const p = posPx(r, c); el.style.left = p.left + 'px'; el.style.top = p.top + 'px';
    if (opts.pop) { el.style.transform = 'scale(1.06)'; setTimeout(() => { el.style.transform = 'scale(1)'; }, 300); }
    tileLayer.appendChild(el);
    return el;
  }

  function renderAll(pops = []) {
    if (tileLayer) tileLayer.innerHTML = '';
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (grid[r][c] !== 0) {
      const shouldPop = pops.some(p => p[0] === r && p[1] === c);
      createTileEl(r, c, grid[r][c], { pop: shouldPop });
    }
    if (scoreEl) scoreEl.textContent = String(score);
    if (bestEl) bestEl.textContent = String(best);
    if (currentMax) currentMax.textContent = String(Math.max(...grid.flat(), 2));
    updateXPUI();
    updateTargetStatusUI();
    updateAchievementsUI();
  }

  function empties() { const es = []; for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (grid[r][c] === 0) es.push([r, c]); return es; }

  function addRandomTile() {
    const e = empties(); if (!e.length) return false;
    const [r, c] = e[Math.floor(Math.random() * e.length)];
    grid[r][c] = Math.random() < 0.1 ? 4 : 2;
    AudioEngine.spawnSfx();
    return [r, c];
  }

  function compressRow(row) { const a = row.filter(v => v !== 0); while (a.length < row.length) a.push(0); return a; }

  function mergeRow(row) {
    for (let i = 0; i < row.length - 1; i++) {
      if (row[i] !== 0 && row[i] === row[i + 1]) {
        row[i] *= 2; row[i + 1] = 0;
        score += row[i];
        if (row[i] < 128) xp += 1; else if (row[i] < 512) xp += 5; else xp += 15;
        AudioEngine.mergeSfx();
      }
    }
    localStorage.setItem('nf_xp', String(xp));
    return { row };
  }

  function transpose(m) { return m[0].map((_, i) => m.map(r => r[i])); }

  function canMove() {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] === 0) return true;
      if (c + 1 < SIZE && grid[r][c] === grid[r][c + 1]) return true;
      if (r + 1 < SIZE && grid[r][c] === grid[r + 1][c]) return true;
    }
    return false;
  }

  /* ==========================================
     Milestones / popups
  ========================================== */
  function showMilestonePopup(target) {
    if (reached.has(target)) return;
    reached.add(target); localStorage.setItem('nf_reached', JSON.stringify([...reached]));
    const prev = document.body.className;
    document.body.className = 'theme-milestone';
    AudioEngine.milestoneSfx(); if (window.startConfetti) startConfetti('medium');

    const root = document.createElement('div');
    root.style.position = 'fixed'; root.style.inset = '0'; root.style.display = 'flex'; root.style.alignItems = 'center'; root.style.justifyContent = 'center'; root.style.zIndex = '7000';
    root.innerHTML = `<div style="min-width:300px;background:linear-gradient(180deg,rgba(255,255,255,0.95),rgba(245,248,255,0.92));padding:18px;border-radius:12px;box-shadow:0 30px 80px rgba(0,0,0,0.4);text-align:center">
      <div style="font-size:44px">🎉</div>
      <h3>Reached ${target}!</h3>
      <p style="opacity:.85">Nice — keep going.</p>
      <div style="display:flex;gap:12px;justify-content:center;margin-top:12px">
        <button id="ms_ok" class="btn big btn-blue">OK</button>
        <button id="ms_restart" class="btn big btn-outline">Restart</button>
      </div>
    </div>`;
    document.body.appendChild(root);
    document.getElementById('ms_ok').addEventListener('click', () => { root.remove(); document.body.className = prev; });
    document.getElementById('ms_restart').addEventListener('click', () => { root.remove(); document.body.className = prev; // call restart full progress reset behavior
      performRestart(); });
  }

  function checkMilestones() {
    const max = Math.max(...grid.flat(), 0);
    for (const t of TARGETS) if (max >= t && !reached.has(t)) { showMilestonePopup(t); break; }
  }

  /* ==========================================
     Undo snapshot
  ========================================== */
  function saveUndoSnapshot() {
    prevState = { grid: cloneGrid(grid), score, xp, best, elapsed: startTime ? Math.floor((Date.now() - startTime) / 1000) : 0 };
    if (undoBtn) undoBtn.disabled = false;
  }

  function restoreUndo() {
    if (!prevState) { toast('Nothing to undo'); return; }
    grid = cloneGrid(prevState.grid);
    score = prevState.score;
    xp = prevState.xp;
    best = prevState.best;
    const elapsedSec = prevState.elapsed || 0;
    startTime = Date.now() - (elapsedSec * 1000);
    renderAll();
    prevState = null;
    if (undoBtn) undoBtn.disabled = true;
    AudioEngine.undoSfx();
  }

  /* ==========================================
     Moves
  ========================================== */
  function applyMove(direction) {
    // Store snapshot
    saveUndoSnapshot();
    AudioEngine.moveSfx();
    let moved = false;
    const before = JSON.stringify(grid);

    if (direction === 'left' || direction === 'right') {
      for (let r = 0; r < SIZE; r++) {
        let row = grid[r].slice();
        if (direction === 'right') row.reverse();
        row = compressRow(row);
        const res = mergeRow(row);
        row = compressRow(res.row);
        if (direction === 'right') row.reverse();
        if (grid[r].toString() !== row.toString()) moved = true;
        grid[r] = row;
      }
    } else {
      let t = transpose(grid);
      if (direction === 'down') t = t.map(r => r.slice().reverse());
      for (let r = 0; r < SIZE; r++) {
        let row = t[r].slice();
        row = compressRow(row);
        const res = mergeRow(row);
        row = compressRow(res.row);
        if (direction === 'down') row = row.reverse();
        t[r] = row;
      }
      grid = transpose(t);
      if (JSON.stringify(grid) !== before) moved = true;
    }

    if (!moved) { prevState = null; if (undoBtn) undoBtn.disabled = true; return; }

    addRandomTile();

    // pops
    const pops = [];
    if (prevState && prevState.grid) {
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        const b = prevState.grid[r] ? prevState.grid[r][c] : 0;
        const a = grid[r][c];
        if (a !== 0 && a !== b) pops.push([r, c]);
      }
    }

    renderAll(pops);
    checkMilestones();

    if (!canMove()) { toast('No moves left — Game Over', 2000); stopTimer(); saveScore(); }
  }

  /* ==========================================
     Timer
  ========================================== */
  function startTimer() {
    stopTimer();
    startTime = Date.now();
    if (timerPill) timerPill.textContent = '⏱ 00:00:00';
    timerInterval = setInterval(() => {
      const s = Math.floor((Date.now() - startTime) / 1000);
      const hh = String(Math.floor(s / 3600)).padStart(2, '0');
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      if (timerPill) timerPill.textContent = `⏱ ${hh}:${mm}:${ss}`;
    }, 300);
  }
  function stopTimer() { if (timerInterval) { clearInterval(timerInterval); timerInterval = null; } }

  /* ==========================================
     Leaderboard
  ========================================== */
  function saveScore() {
    try {
      const key = 'nf_leader';
      const arr = JSON.parse(localStorage.getItem(key) || '[]');
      const bestTile = Math.max(...grid.flat(), 0);
      const elapsed = startTime ? Math.floor((Date.now() - startTime) / 1000) : 0;
      const entry = { name: (playerName && playerName.value) ? playerName.value : 'Anonymous', score, bestTile, time: elapsed, xp, level: Math.floor(xp / 100), ts: Date.now() };
      arr.push(entry); arr.sort((a, b) => b.score - a.score);
      localStorage.setItem(key, JSON.stringify(arr.slice(0, 20)));
      // best remains (we don't change best here unless player wants)
      best = Math.max(best, score);
      localStorage.setItem('nf_best', String(best));
      renderLeaderboard();
    } catch (e) { console.error(e); }
  }

  function renderLeaderboard() {
    try {
      const arr = JSON.parse(localStorage.getItem('nf_leader') || '[]') || [];
      if (!leaderboardList) return;
      if (!arr.length) { leaderboardList.innerHTML = '<div class="muted tiny">No scores yet</div>'; return; }
      leaderboardList.innerHTML = arr.map((it, i) => `<div class="item">${i + 1}. ${escapeHtml(it.name)} — ${it.score} <span style="float:right;color:var(--muted)">${it.bestTile} • ${formatTime(it.time)} • Lv ${it.level}</span></div>`).join('');
    } catch (e) { console.error(e); }
  }

  function formatTime(s) { const hh = String(Math.floor(s / 3600)).padStart(2, '0'); const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'); const ss = String(s % 60).padStart(2, '0'); return `${hh}:${mm}:${ss}`; }

  /* ==========================================
     XP/Level UI
  ========================================== */
  function levelFromXP(x) { return Math.floor(x / 100); }
  function updateXPUI() {
    const lvl = levelFromXP(xp);
    if (xpInfo) xpInfo.textContent = `Lv ${lvl} • ${xp} XP`;
    const curLevelXP = lvl * 100;
    const progress = Math.min(100, Math.round(((xp - curLevelXP) / 100) * 100));
    if (xpBar) xpBar.style.width = progress + '%';
  }

  /* ==========================================
     Targets & Achievements UI
  ========================================== */
  function updateTargetStatusUI() {
    if (!targetStatusEl) return;
    const html = TARGETS.map(t => {
      const reachedFlag = grid.some(r => r.some(v => v >= t)) || reached.has(t);
      return `<div class="targetItem" style="display:flex;justify-content:space-between;padding:10px;border-radius:10px;margin-bottom:8px;background:linear-gradient(180deg,rgba(255,255,255,0.94),rgba(248,250,255,0.9))"><div>${t}</div><div style="color:${reachedFlag ? '#16a34a' : '#ef4444'}">${reachedFlag ? 'Reached' : 'Not Reached'}</div></div>`;
    }).join('');
    targetStatusEl.innerHTML = html;
  }

  function updateAchievementsUI() {
    if (!achList) return;
    const items = TARGETS.map(t => ({ t, ok: grid.some(r => r.some(v => v >= t)) || reached.has(t) }));
    achList.innerHTML = items.map(it => `<div class="achItem" style="display:flex;justify-content:space-between;padding:10px;border-radius:10px;margin-bottom:8px;background:linear-gradient(180deg,rgba(255,255,255,0.94),rgba(248,250,255,0.9))"><div>${it.t}</div><div>${it.ok ? '<strong style="color:var(--accent1)">✓</strong>' : '<span style="opacity:.6">locked</span>'}</div></div>`).join('');
  }

  /* ==========================================
     Keyboard (Arrow keys only) + U,R
  ========================================== */
  function handleKey(e) {
    const k = e.key;
    if (k === 'ArrowLeft') applyMove('left');
    if (k === 'ArrowRight') applyMove('right');
    if (k === 'ArrowUp') applyMove('up');
    if (k === 'ArrowDown') applyMove('down');
    if (k === 'u' || k === 'U') restoreUndo();
    if (k === 'r' || k === 'R') performRestart();
  }
  window.addEventListener('keydown', handleKey);

  /* ==========================================
     Swipe support (mobile)
  ========================================== */
  (function attachSwipe() {
    if (!boardWrap) return;
    let start = null;
    boardWrap.addEventListener('touchstart', e => { const t = e.touches[0]; start = { x: t.clientX, y: t.clientY, t: Date.now() }; }, { passive: true });
    boardWrap.addEventListener('touchend', e => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x, dy = t.clientY - start.y, dt = Date.now() - start.t;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24 || dt > 900) { start = null; return; }
      if (Math.abs(dx) > Math.abs(dy)) { if (dx > 0) applyMove('right'); else applyMove('left'); } else { if (dy > 0) applyMove('down'); else applyMove('up'); }
      start = null;
    }, { passive: true });
  })();

  /* ==========================================
     Settings Drawer: open / close / categories
  ========================================== */
  function openSettings() { if (!settingsDrawer) return; settingsDrawer.classList.add('open'); settingsDrawer.style.right = '0'; settingsDrawer.setAttribute('aria-hidden', 'false'); AudioEngine.clickSfx(); }
  function closeSettings() { if (!settingsDrawer) return; settingsDrawer.classList.remove('open'); settingsDrawer.style.right = ''; settingsDrawer.setAttribute('aria-hidden', 'true'); AudioEngine.clickSfx(); }

  if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
  if (openSettingsStart) openSettingsStart.addEventListener('click', openSettings);
  if (settingsClose) settingsClose.addEventListener('click', closeSettings);
  if (settingsCloseTop) settingsCloseTop.addEventListener('click', closeSettings);

  // vertical category handling
  document.querySelectorAll('.catBtn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.catBtn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      const cat = btn.dataset.cat;
      document.querySelectorAll('.panel').forEach(p => p.style.display = 'none');
      const p = document.getElementById('panel-' + cat);
      if (p) p.style.display = 'block';
    });
  });

  /* ==========================================
     Theme / Tile / Emoji / Sound creation
  ========================================== */
  const THEMES = [
    { id: 'theme-game-neon', name: 'Neon Dark' },
    { id: 'theme-game-pastel', name: 'Pastel Light' },
    { id: 'theme-game-cyberpunk', name: 'Cyberpunk' },
    { id: 'theme-game-darkglass', name: 'Dark Glass' },
    { id: 'theme-frosted-white', name: 'Frosted White' },
    { id: 'theme-aqua-blue', name: 'Aqua Blue' },
    { id: 'theme-candy-soft', name: 'Candy Soft' },
    { id: 'theme-sunrise-peach', name: 'Sunrise Peach' },
    { id: 'theme-galaxy-space', name: 'Galaxy Space' }
  ];

  function applyThemeById(id) {
    // assign className exactly to avoid collision with other classes
    document.body.className = id;
    localStorage.setItem('nf_theme', id);
  }

  function createThemeButtons() {
    if (!themeRow) return;
    themeRow.innerHTML = '';
    THEMES.forEach(t => {
      const b = document.createElement('button'); b.className = 'btn big'; b.textContent = t.name; b.dataset.id = t.id;
      b.addEventListener('click', () => { applyThemeById(t.id); highlightSelected(themeRow, b); toast('Theme: ' + t.name); });
      themeRow.appendChild(b);
      // pre-select if stored
      const saved = localStorage.getItem('nf_theme') || 'theme-game-neon';
      if (saved === t.id) { highlightSelected(themeRow, b); document.body.className = saved; }
    });
  }

  const TILE_STYLES = ['glossy', 'neon', 'soft', 'gradient', 'matte', 'white', 'glass'];
  function createTileButtons() {
    if (!tileRow) return;
    tileRow.innerHTML = '';
    TILE_STYLES.forEach(s => {
      const b = document.createElement('button'); b.className = 'btn big'; b.textContent = s.toUpperCase();
      b.addEventListener('click', () => { tileStyle = s; localStorage.setItem('nf_tileStyle', s); highlightSelected(tileRow, b); renderAll(); toast('Tile style: ' + s); });
      tileRow.appendChild(b);
      if (localStorage.getItem('nf_tileStyle') === s) highlightSelected(tileRow, b);
    });
  }

  const SOUND_PACKS = ['hybrid', 'water', 'bubble', 'magic', 'wave', 'pop', 'clicky'];
  function createSoundButtons() {
    if (!soundRow) return;
    soundRow.innerHTML = '';
    SOUND_PACKS.forEach(p => {
      const b = document.createElement('button'); b.className = 'btn big'; b.textContent = p.toUpperCase();
      b.addEventListener('click', () => { soundPack = p; localStorage.setItem('nf_sound', p); AudioEngine.setPack && AudioEngine.setPack(p); highlightSelected(soundRow, b); toast('Sound: ' + p); });
      soundRow.appendChild(b);
      if (localStorage.getItem('nf_sound') === p) highlightSelected(soundRow, b);
    });
  }

  function createEmojiButtons() {
    if (!emojiRow) return;
    emojiRow.innerHTML = '';
    Object.keys(EMOJI_PACKS).forEach(k => {
      const b = document.createElement('button'); b.className = 'btn big'; b.textContent = EMOJI_PACKS[k].name;
      b.addEventListener('click', () => { emojiPack = k; localStorage.setItem('nf_emoji', k); highlightSelected(emojiRow, b); renderAll(); toast('Emoji: ' + EMOJI_PACKS[k].name); });
      emojiRow.appendChild(b);
      if (localStorage.getItem('nf_emoji') === k) highlightSelected(emojiRow, b);
    });
  }

  function highlightSelected(container, el) {
    container.querySelectorAll('button').forEach(b => b.classList.remove('selected'));
    el.classList.add('selected');
  }

  /* ==========================================
     Demo / Hint / Share / Leader wiring
  ========================================== */
  demoBtn && demoBtn.addEventListener('click', () => {
    if (demoInterval) { clearInterval(demoInterval); demoInterval = null; demoBtn.textContent = 'Demo'; return; }
    demoInterval = setInterval(() => { const r = Math.random(); if (r < 0.45) applyMove('left'); else if (r < 0.7) applyMove('up'); else if (r < 0.9) applyMove('right'); else applyMove('down'); }, 420);
    demoBtn.textContent = 'Stop';
  });

  hintBtn && hintBtn.addEventListener('click', () => toast('Hint: Keep your biggest tile in a corner.'));
  shareBtn && shareBtn.addEventListener('click', () => toast('Share coming soon'));
  leaderBtn && leaderBtn.addEventListener('click', () => { renderLeaderboard(); toast('Leaderboard refreshed'); });

  /* ==========================================
     Mute toggle
  ========================================== */
  function setMuted(v) {
    muted = !!v;
    localStorage.setItem('nf_muted', muted ? '1' : '0');
    if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';
    AudioEngine.setMuted && AudioEngine.setMuted(muted);
    toast(muted ? 'Muted' : 'Sound On');
  }
  if (muteBtn) muteBtn.addEventListener('click', () => setMuted(!muted));
  // initialize mute state
  setMuted(muted);

  /* ==========================================
     Restart (Option A) - normal reset
     - Clears score, xp, achievements, targets, undo
     - Keeps BEST and leaderboard intact
  ========================================== */
  function performRestart() {
    if (!confirm('Restart the game and reset current progress?')) return;

    // Reset in-memory state
    score = 0;
    xp = 0;
    prevState = null;
    reached.clear();

    // Persist xp & reached (achievements) reset
    localStorage.setItem('nf_xp', '0');
    localStorage.setItem('nf_reached', JSON.stringify([...reached]));

    // UI resets
    if (xpInfo) xpInfo.textContent = 'Lv 0 • 0 XP';
    if (xpBar) xpBar.style.width = '0%';
    if (targetStatusEl) targetStatusEl.innerHTML = '';
    if (achList) achList.innerHTML = '';
    if (undoBtn) undoBtn.disabled = true;

    // new game with same target and board size
    const target = parseInt((targetLabel && targetLabel.textContent) || '2048', 10) || 2048;
    newGame({ target, board: SIZE });

    toast('Progress reset (best & leaderboard retained)');
  }

  if (restartBtn) restartBtn.addEventListener('click', performRestart);

  /* ==========================================
     Hard Reset (Option B)
     - Clears BEST, leaderboard, XP, achievements, targets
     - PRESERVES theme/tile/emoji/sound/muted settings per Option B
  ========================================== */
  if (hardResetBtn) {
    hardResetBtn.addEventListener('click', () => {
      const ok = confirm('⚠ This will clear BEST score, leaderboard, XP, achievements and progress. Your theme & appearance settings will remain. Continue?');
      if (!ok) return;

      // Keys to remove for progress (but preserve nf_theme, nf_tileStyle, nf_emoji, nf_sound, nf_muted)
      const preserve = new Set(['nf_theme', 'nf_tileStyle', 'nf_emoji', 'nf_sound', 'nf_muted']);
      // Copy preserve values
      const preservedValues = {};
      preserve.forEach(k => { const v = localStorage.getItem(k); if (v !== null) preservedValues[k] = v; });

      // Clear localStorage entirely then restore preserved keys
      localStorage.clear();
      Object.keys(preservedValues).forEach(k => localStorage.setItem(k, preservedValues[k]));

      // In-memory resets
      best = 0;
      score = 0;
      xp = 0;
      prevState = null;
      reached.clear();

      // UI resets
      if (bestEl) bestEl.textContent = '0';
      if (scoreEl) scoreEl.textContent = '0';
      if (xpInfo) xpInfo.textContent = 'Lv 0 • 0 XP';
      if (xpBar) xpBar.style.width = '0%';
      if (targetStatusEl) targetStatusEl.innerHTML = '';
      if (achList) achList.innerHTML = '';
      if (undoBtn) undoBtn.disabled = true;

      toast('All progress cleared. Reloading…', 900);

      setTimeout(() => {
        // Keep theme & settings but reload page to apply clean state
        window.location.reload();
      }, 800);
    });
  }

  /* ==========================================
     Undo / New / Restart wiring
  ========================================== */
  if (undoBtn) undoBtn.addEventListener('click', restoreUndo);
  if (newBtn) newBtn.addEventListener('click', () => {
    if (!confirm('Start a new game? Current progress will be lost.')) return;
    const target = parseInt((targetLabel && targetLabel.textContent) || '2048', 10) || 2048;
    newGame({ target, board: SIZE });
  });

  /* ==========================================
     Level modal wiring
  ========================================== */
  document.querySelectorAll('.levelBtn').forEach(b => b.addEventListener('click', () => {
    const t = parseInt(b.dataset.target || '2048', 10); if (levelModal) levelModal.style.display = 'none'; if (startScreen) startScreen.style.display = 'none'; if (mainContainer) mainContainer.style.display = 'grid';
    newGame({ target: t, board: SIZE });
  }));
  if (openLevelFromStart) openLevelFromStart.addEventListener('click', () => { if (levelModal) levelModal.style.display = 'flex'; });
  if (closeLevel) closeLevel.addEventListener('click', () => { if (levelModal) levelModal.style.display = 'none'; });
  if (customApply) customApply.addEventListener('click', () => {
    const t = parseInt((document.getElementById('customTarget') && document.getElementById('customTarget').value) || '2048', 10);
    const b = Math.max(3, Math.min(6, parseInt((document.getElementById('customBoard') && document.getElementById('customBoard').value) || '4', 10)));
    if (levelModal) levelModal.style.display = 'none'; if (startScreen) startScreen.style.display = 'none'; if (mainContainer) mainContainer.style.display = 'grid';
    newGame({ target: t, board: b });
  });

  /* ==========================================
     Start button wiring
  ========================================== */
  if (startBtn) startBtn.addEventListener('click', () => { if (startScreen) startScreen.style.display = 'none'; if (mainContainer) mainContainer.style.display = 'grid'; newGame({ target: 2048, board: SIZE }); });

  /* ==========================================
     New Game lifecycle
  ========================================== */
  function newGame(opts = { target: 2048, board: 4, emoji: null }) {
    stopTimer();
    // apply saved theme or default gameplay theme
    const savedTheme = localStorage.getItem('nf_theme') || 'theme-game-neon';
    document.body.className = savedTheme;

    SIZE = Math.max(3, Math.min(6, parseInt(opts.board || 4, 10)));
    resetGrid(); renderBoardCells();
    score = 0; prevState = null; if (undoBtn) undoBtn.disabled = true;
    if (opts.emoji) { emojiPack = opts.emoji; localStorage.setItem('nf_emoji', emojiPack); }
    addRandomTile(); addRandomTile();
    renderAll();
    startTimer();
    if (targetLabel) targetLabel.textContent = String(opts.target || 2048);
  }

  /* ==========================================
     Bootstrap / initial UI state
  ========================================== */
  (function bootstrap() {
    if (mainContainer) mainContainer.style.display = 'none';
    resetGrid(); renderBoardCells(); renderAll();
    if (bestEl) bestEl.textContent = String(best);
    createThemeButtons(); createTileButtons(); createEmojiButtons(); createSoundButtons();
    renderLeaderboard(); updateXPUI(); updateTargetStatusUI(); updateAchievementsUI();
    if (settingsDrawer) settingsDrawer.style.right = '-420px';
    // restore theme/tile/emoji/sound
    const sTheme = localStorage.getItem('nf_theme'); if (sTheme) document.body.className = sTheme;
    const sTile = localStorage.getItem('nf_tileStyle'); if (sTile) tileStyle = sTile;
    const sEmoji = localStorage.getItem('nf_emoji'); if (sEmoji) emojiPack = sEmoji;
    const sSound = localStorage.getItem('nf_sound'); if (sSound) soundPack = sSound;
  })();

  /* ==========================================
     Utility helpers
  ========================================== */
  // formatTime defined earlier

  // Expose for debugging
  window._numPuzzle = { newGame, applyMove, renderAll, grid, saveScore, renderLeaderboard };

}); // end DOMContentLoaded

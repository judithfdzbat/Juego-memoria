(() => {
  'use strict';

  // ===== Utilidades =====
  const $ = (sel, ctx=document) => ctx.querySelector(sel);
  const $$ = (sel, ctx=document) => Array.from(ctx.querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, '0');
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  const now = () => performance.now();
  const fmtTime = (ms) => {
    const sec = Math.floor(ms / 1000), m = Math.floor(sec / 60), s = sec % 60;
    return `${pad(m)}:${pad(s)}`;
  };

  // Persistencia
  const store = {
    get(k, def=null){ try{ return JSON.parse(localStorage.getItem(k)) ?? def }catch{return def} },
    set(k, v){ localStorage.setItem(k, JSON.stringify(v)) }
  };

  // ===== Estado =====
  const state = {
    startedAt: 0,
    pausedAt: 0,
    timerId: null,
    moves: 0,
    matches: 0,
    totalPairs: 0,
    firstCard: null,
    secondCard: null,
    locked: false,
    paused: false,
    settings: {
      difficulty: 'normal',
      theme: 'aurora',
      sound: false
    },
    icons: []
  };

  // Iconos 
  const ICON_SETS = [ 
    '🍎','🍌','🍇','🍉','🍓','🍑','🍍','🥝','🥑','🍒','🥥','🍆','🌶️','🥕','🌽','🥦',
    '🧀','🥨','🍩','🍪','🍰','🧁','🍫','🍬','🍭','🍿','🥤','☕','🍺','🍕','🍔','🌭','🍣','🍤','🥟'
  ];

  // DOM
  const boardEl = $('#board');
  const timeEl = $('#time');
  const movesEl = $('#moves');
  const pairsEl = $('#pairs');
  const bestEl = $('#best');
  const newBtn = $('#newGameBtn');
  const pauseBtn = $('#pauseBtn');
  const helpBtn = $('#helpBtn');
  const settingsBtn = $('#settingsBtn');
  const winModal = $('#winModal');
  const helpModal = $('#helpModal');
  const settingsModal = $('#settingsModal');
  const playAgainBtn = $('#playAgainBtn');
  const summaryEl = $('#summary');
  const form = $('#gameForm');
  const diffSel = $('#difficulty');
  const themeSel = $('#theme');
  const soundChk = $('#sound');

  // ===== Sonidos simples =====
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let ac = null;
  function beep(freq=600, len=0.06, type='sine', vol=0.05){
    if(!state.settings.sound) return;
    if(!ac) ac = new AudioCtx();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g).connect(ac.destination);
    o.start();
    setTimeout(()=>o.stop(), len*1000);
  }

  // ===== Inicialización =====
  function loadSettings(){
    const saved = store.get('mmpro:settings');
    if (saved) Object.assign(state.settings, saved);
    diffSel.value = state.settings.difficulty;
    themeSel.value = state.settings.theme;
    soundChk.checked = state.settings.sound;
    document.documentElement.setAttribute('data-theme', state.settings.theme);
  }

  function saveSettings(){
    state.settings.difficulty = diffSel.value;
    state.settings.theme = themeSel.value;
    state.settings.sound = soundChk.checked;
    store.set('mmpro:settings', state.settings);
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    updateBest();
  }

  function bestKey(){ return `mmpro:best:${state.settings.difficulty}` }
  function updateBest(){
    const best = store.get(bestKey());
    bestEl.textContent = best ? `${fmtTime(best.time)} · ${best.moves} mov` : '—';
  }

  function pairsFor(diff){
    return diff === 'easy' ? 8 : diff === 'hard' ? 12 : 10;
  }

  function buildDeck(){
    const pairs = pairsFor(state.settings.difficulty);
    state.totalPairs = pairs;
    const selected = shuffle([...ICON_SETS]).slice(0, pairs);
    state.icons = shuffle([...selected, ...selected]);
    boardEl.style.setProperty('--cols', Math.ceil(Math.sqrt(pairs*2)));
    pairsEl.textContent = `0/${state.totalPairs}`;
  }

  function createCard(icon, index){
    const btn = document.createElement('button');
    btn.className = 'card';
    btn.type = 'button';
    btn.setAttribute('data-icon', icon);
    btn.setAttribute('data-idx', index);
    btn.setAttribute('aria-label', 'Carta sin voltear');
    btn.innerHTML = `
      <div class="card-inner">
        <div class="face front">M</div>
        <div class="face back" aria-hidden="true">${icon}</div>
      </div>
    `;
    btn.addEventListener('click', () => onFlip(btn));
    return btn;
  }

  function renderBoard(){
    boardEl.innerHTML = '';
    state.icons.forEach((icon, i) => boardEl.appendChild(createCard(icon, i)));
    // Foco inicial
    const first = $('.card', boardEl);
    first && first.focus();
  }

  function startGame(){
    state.moves = 0;
    state.matches = 0;
    state.firstCard = null; state.secondCard = null;
    state.locked = false; state.paused = false;
    movesEl.textContent = '0';
    pairsEl.textContent = `0/${state.totalPairs}`;
    if (state.timerId) clearInterval(state.timerId);
    state.startedAt = now();
    timeEl.textContent = '00:00';
    state.timerId = setInterval(updateTimer, 200);
    pauseBtn.setAttribute('aria-pressed', 'false');
    pauseBtn.textContent = 'Pausa';
  }

  function updateTimer(){
    if (state.paused) return;
    const elapsed = now() - state.startedAt;
    timeEl.textContent = fmtTime(elapsed);
  }

  function togglePause(){
    if (state.paused){
      // reanudar
      state.paused = false;
      state.startedAt += (now() - state.pausedAt);
      pauseBtn.textContent = 'Pausa';
      pauseBtn.setAttribute('aria-pressed', 'false');
      boardEl.removeAttribute('inert');
    } else {
      state.paused = true;
      state.pausedAt = now();
      pauseBtn.textContent = 'Reanudar';
      pauseBtn.setAttribute('aria-pressed', 'true');
      boardEl.setAttribute('inert', '');
    }
  }

  function onFlip(card){
    if (state.locked || state.paused) return;
    if (card.classList.contains('flipped')) return;

    card.classList.add('flipped');
    card.setAttribute('aria-label', `Carta ${card.dataset.icon}`);
    beep(700, .05, 'triangle', .03);

    if (!state.firstCard){
      state.firstCard = card;
      return;
    }

    state.secondCard = card;
    state.locked = true;
    state.moves++;
    movesEl.textContent = String(state.moves);

    const match = state.firstCard.dataset.icon === state.secondCard.dataset.icon;

    if (match){
      state.matches++;
      pairsEl.textContent = `${state.matches}/${state.totalPairs}`;
      state.firstCard.classList.add('match');
      state.secondCard.classList.add('match');
      state.firstCard.setAttribute('disabled', 'true');
      state.secondCard.setAttribute('disabled', 'true');
      beep(900, .06, 'sine', .05);
      resetPick();
      if (state.matches === state.totalPairs) win();
    } else {
      beep(240, .06, 'sawtooth', .04);
      setTimeout(() => {
        state.firstCard.classList.remove('flipped');
        state.secondCard.classList.remove('flipped');
        resetPick();
      }, 650);
    }
  }

  function resetPick(){
    state.firstCard = null;
    state.secondCard = null;
    state.locked = false;
  }

  function score(){
    const elapsed = Math.floor((now() - state.startedAt)/1000);
    // Heurística: tiempo y movimientos penalizan; más bajo es mejor
    return Math.max(1, state.totalPairs * 100 - (elapsed * 2 + state.moves * 3));
  }

  function win(){
    clearInterval(state.timerId);
    const elapsed = now() - state.startedAt;
    const s = score();
    const summary = `Tiempo: ${fmtTime(elapsed)} · Movimientos: ${state.moves} · Puntuación: ${s}`;
    summaryEl.textContent = summary;

    // Guardar récord si es mejor (menor tiempo y/o menos movimientos)
    const key = bestKey();
    const best = store.get(key);
    const current = { time: Math.floor(elapsed), moves: state.moves };
    if (!best || current.time < best.time || (current.time === best.time && current.moves < best.moves)){
      store.set(key, current);
    }
    updateBest();

    if (typeof winModal.showModal === 'function') winModal.showModal();
    beep(1040, .1, 'square', .06);
  }

  function newGame(){
    buildDeck();
    renderBoard();
    startGame();
  }

  // Teclado
  function onKey(e){
    const cards = $$('.card', boardEl);
    if (!cards.length) return;

    const current = document.activeElement;
    const idx = Math.max(0, cards.indexOf(current));
    const cols = parseInt(getComputedStyle(boardEl).getPropertyValue('--cols'), 10) || 4;

    switch(e.key){
      case 'n': case 'N': e.preventDefault(); newGame(); break;
      case 'p': case 'P': e.preventDefault(); togglePause(); break;
      case 'ArrowLeft': e.preventDefault(); (cards[idx-1]||cards[0]).focus(); break;
      case 'ArrowRight': e.preventDefault(); (cards[idx+1]||cards[cards.length-1]).focus(); break;
      case 'ArrowUp': e.preventDefault(); (cards[idx-cols]||cards[0]).focus(); break;
      case 'ArrowDown': e.preventDefault(); (cards[idx+cols]||cards[cards.length-1]).focus(); break;
      case 'Enter': case ' ': if(current?.classList.contains('card')) { e.preventDefault(); current.click(); } break;
    }
  }

  // Eventos UI
  newBtn.addEventListener('click', newGame);
  pauseBtn.addEventListener('click', togglePause);
  helpBtn.addEventListener('click', () => helpModal.showModal());
  settingsBtn.addEventListener('click', () => settingsModal.showModal());
  playAgainBtn.addEventListener('click', (e) => { e.preventDefault(); winModal.close(); newGame(); });

  form.addEventListener('change', () => saveSettings());
  $('#applyBtn').addEventListener('click', () => { saveSettings(); newGame(); });

  document.addEventListener('keydown', onKey);

  // Boot
  loadSettings();
  updateBest();
  buildDeck();
  renderBoard();
  // Espera al primer gesto del usuario para activar audio en móviles
  window.addEventListener('pointerdown', () => { if(state.settings.sound){ try{ if(!ac) ac = new (window.AudioContext||window.webkitAudioContext)(); }catch{} } }, { once:true });
  startGame();
})();
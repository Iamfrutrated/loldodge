(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const field = byId('field');
  const layer = byId('targets');
  const padBox = field.querySelector('.pads');
  const pads = { D: byId('pad-D'), F: byId('pad-F') };
  const action = byId('action');
  const duration = byId('duration');
  const dialog = byId('skills');
  const library = byId('library');
  const overlay = byId('overlay') || field.appendChild(document.createElement('div'));
  overlay.id = 'overlay';

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  const feedback = message => text(byId('feedback'), message);

  // Modules own their drill parameters; the selector and session use the same registry.
  const skills = [{
    id: 'cognitive', name: 'Cognitive', description: 'Dual-task drill',
    speeds: [56, 76, 98, 122], cueWindow: 1800
  }];
  let skill = skills[0];
  const targets = ['Q', 'W', 'E', 'R'].map((key, i) => {
    const node = document.createElement('div');
    node.className = 'target';
    node.dataset.key = key;
    node.textContent = key;
    node.style.width = node.style.height = '44px';
    layer.appendChild(node);
    return { key, node, i, u: [0.53, 0.39, 0.71, 0.68][i],
      v: [0.69, 0.47, 0.77, 0.51][i], since: 0 };
  });

  let state = 'ready';
  let sessionMs, elapsed = 0, startedAt = 0, saved = 0, frame;
  let stats, cue, nextCue, nextKey;
  let pointer = null, soundOn = false, audio;
  const cueGap = () => 1900 + Math.random() * 1700;
  const freshStats = () => ({ hits: 0, attempts: 0, streak: 0, best: 0,
    signals: 0, answered: 0, expired: 0, reactionSum: 0, fastest: Infinity });

  function initRound() {
    const seconds = Number(duration.value);
    sessionMs = ([30, 45, 60].includes(seconds) ? seconds : 45) * 1000;
    elapsed = saved = 0;
    stats = freshStats();
    clearCue();
    nextKey = Math.random() < 0.5 ? 'D' : 'F';
    nextCue = cueGap();
  }

  function hud() {
    const sec = Math.max(0, Math.ceil((sessionMs - elapsed) / 1000));
    const two = n => String(n).padStart(2, '0');
    text(byId('time'), `${two(Math.floor(sec / 60))}:${two(sec % 60)}`);
    text(byId('hits'), String(stats.hits));
    text(byId('accuracy'), stats.attempts ? `${Math.round(stats.hits * 100 / stats.attempts)}%` : '—');
    text(byId('streak'), String(stats.streak));
  }

  function renderState() {
    field.dataset.state = state;
    const labels = {
      ready: ['Ready', 'Start session'], running: ['Live', 'Pause session'],
      paused: ['Paused', 'Resume session'], finished: ['Complete', 'Play again']
    };
    text(byId('hud-state'), labels[state][0]);
    text(action, labels[state][1]);
    duration.disabled = state === 'running' || state === 'paused';
    Object.values(pads).forEach(pad => { pad.disabled = state !== 'running'; });
    overlay.hidden = state !== 'paused' && state !== 'finished';
    if (!overlay.hidden) {
      const title = document.createElement('h2');
      title.tabIndex = -1;
      title.textContent = state === 'paused' ? 'Session paused' : 'Session complete';
      const summary = document.createElement(state === 'paused' ? 'p' : 'dl');
      if (state === 'paused') summary.textContent = 'Your timer and targets are on hold.';
      else {
        summary.className = 'scorecard';
        for (const [label, value] of [
          ['Hits', stats.hits], ['Accuracy', byId('accuracy').textContent], ['Best streak', stats.best],
          ['Pads answered', `${stats.answered}/${stats.signals}`],
          ['Mean response', stats.answered ? `${Math.round(stats.reactionSum / stats.answered)} ms` : '—'],
          ['Fastest pad', stats.answered ? `${stats.fastest} ms` : '—']
        ]) {
          const cell = document.createElement('div'), term = document.createElement('dt'), metric = document.createElement('dd');
          term.textContent = label;
          metric.textContent = value;
          cell.append(term, metric);
          summary.append(cell);
        }
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = labels[state][1];
      button.addEventListener('click', () => { act(); action.focus(); });
      overlay.replaceChildren(title, summary, button);
      if (state === 'finished') title.focus({ preventScroll: true });
    }
  }

  // Disjoint movement cells guarantee separation, even between animation frames.
  // Shorten only columns that intersect the real pad block.
  function measure() {
    const arena = layer.getBoundingClientRect();
    const block = padBox.getBoundingClientRect();
    const colWidth = arena.width / 2;
    for (const t of targets) {
      const x = (t.i % 2) * colWidth;
      const constrained = block.width && x < block.right - arena.left + 5 &&
        x + colWidth > block.left - arena.left - 5;
      const height = constrained ? Math.min(arena.height, block.top - arena.top - 5) : arena.height;
      const rowHeight = height / 2;
      const y = Math.floor(t.i / 2) * rowHeight;
      const insetX = Math.min(30, colWidth / 2);
      const insetY = Math.min(28, rowHeight / 2);
      t.bounds = { x: x + insetX, y: y + insetY,
        w: Math.max(0, colWidth - 2 * insetX), h: Math.max(0, rowHeight - 2 * insetY) };
    }
    position();
  }

  // Reflect a linear path at either wall; no drift or tunneling on slow frames.
  function reflect(offset, span) {
    if (!span) return 0;
    const phase = ((offset % (2 * span)) + 2 * span) % (2 * span);
    return span - Math.abs(span - phase);
  }
  function position() {
    for (const t of targets) {
      if (!t.bounds) continue;
      const { x, y, w, h } = t.bounds;
      const distance = (elapsed - t.since) * skill.speeds[t.i] / 1000;
      const angle = [0.62, 2.45, -0.75, -2.63][t.i];
      t.node.style.left = `${x + reflect(w * t.u + distance * Math.cos(angle), w)}px`;
      t.node.style.top = `${y + reflect(h * t.v + distance * Math.sin(angle), h)}px`;
    }
  }
  function clearCue() {
    cue = null;
    Object.values(pads).forEach(pad => pad.classList.remove('cued'));
  }
  function tick(now) {
    if (state !== 'running') return false;
    elapsed = Math.min(sessionMs, saved + now - startedAt);
    if (cue && elapsed >= cue.until) {
      feedback(`${cue.key} signal expired.`);
      stats.expired++;
      stats.streak = 0;
      clearCue();
      nextCue = elapsed + cueGap();
    }
    hud();
    if (elapsed >= sessionMs) {
      state = 'finished';
      clearCue();
      cancelAnimationFrame(frame);
      renderState();
      feedback(`Session complete. ${stats.hits} hits. Best streak: ${stats.best}.`);
      return false;
    }
    if (!cue && elapsed >= nextCue && elapsed + skill.cueWindow <= sessionMs) {
      cue = { key: nextKey, start: elapsed, until: elapsed + skill.cueWindow };
      nextKey = nextKey === 'D' ? 'F' : 'D';
      pads[cue.key].classList.add('cued');
      stats.signals++;
      feedback(`${cue.key} signal! Click the pad or press ${cue.key}.`);
    }
    return true;
  }
  function animate(now) {
    if (tick(now)) {
      position();
      frame = requestAnimationFrame(animate);
    }
  }
  function pause() {
    if (!tick(performance.now())) return;
    saved = elapsed;
    state = 'paused';
    cancelAnimationFrame(frame);
    renderState();
    feedback('Session paused.');
  }
  function act() {
    if (dialog.open) return;
    if (state === 'running') { pause(); return; }
    const resume = state === 'paused';
    if (!resume) {
      initRound();
      targets.forEach(t => { t.since = 0; t.u = Math.random(); t.v = Math.random(); });
    }
    state = 'running';
    startedAt = performance.now();
    measure();
    renderState();
    feedback(resume && cue ? `Resumed. ${cue.key} signal is active.` : 'Track a target and press its letter.');
    animate(startedAt);
  }

  function tone(hit) {
    if (!soundOn || !audio || audio.state !== 'running') return;
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.frequency.value = hit ? 720 : 185;
    const now = audio.currentTime;
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(now);
    oscillator.stop(now + 0.08);
  }
  function score(hit, message) {
    stats.attempts++;
    if (hit) { stats.hits++; stats.streak++; } else stats.streak = 0;
    stats.best = Math.max(stats.best, stats.streak);
    hud();
    feedback(message);
    tone(hit);
  }
  function signal(key) {
    if (!tick(performance.now())) return;
    if (!cue || cue.key !== key) { score(false, `${key} miss — pad not cued.`); return; }
    const ms = Math.round(elapsed - cue.start);
    stats.answered++;
    stats.reactionSum += ms;
    stats.fastest = Math.min(stats.fastest, ms);
    clearCue();
    nextCue = elapsed + cueGap();
    score(true, `${key} signal hit · ${ms} ms`);
  }
  function within(rect) {
    return pointer && pointer.x >= rect.left && pointer.x < rect.right &&
      pointer.y >= rect.top && pointer.y < rect.bottom;
  }
  function strike(t) {
    if (!tick(performance.now())) return;
    // Test the displayed target now, not a stale pointerenter/hover flag.
    const r = t.node.getBoundingClientRect();
    const hit = within(r) && !within(padBox.getBoundingClientRect()) &&
      Math.hypot((pointer.x - r.left) / r.width - 0.5,
        (pointer.y - r.top) / r.height - 0.5) <= 0.5;
    if (hit) {
      // Start a new tracking challenge in this cell.
      t.since = elapsed;
      t.u = Math.random(); t.v = Math.random();
      position();
    }
    score(hit, hit ? `${t.key} target hit.` : `${t.key} miss — aim at the matching target.`);
  }

  const remember = e => { pointer = { x: e.clientX, y: e.clientY }; };
  document.addEventListener('pointermove', remember);
  document.addEventListener('pointerdown', remember);
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) pointer = null; });
  document.addEventListener('pointercancel', () => { pointer = null; });
  document.addEventListener('keydown', e => {
    if (state !== 'running' || dialog.open || e.repeat || e.isComposing ||
      e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented ||
      e.target.isContentEditable || e.target.closest?.('input,select,textarea')) return;
    const key = e.key.toUpperCase();
    const t = targets.find(item => item.key === key);
    if (!t && key !== 'D' && key !== 'F') return;
    e.preventDefault();
    if (t) strike(t); else signal(key);
  });
  Object.entries(pads).forEach(([key, pad]) => {
    pad.addEventListener('click', e => {
      if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !dialog.open) signal(key);
    });
  });
  action.addEventListener('click', act);
  window.addEventListener('blur', () => { pointer = null; pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pointer = null; pause(); } });
  duration.addEventListener('change', () => {
    if (state !== 'ready' && state !== 'finished') return;
    state = 'ready';
    initRound();
    targets.forEach(t => { t.since = 0; });
    position(); hud(); renderState();
    feedback('Arena ready. Start when you’re set.');
  });

  const closeLibrary = () => { if (dialog.open) dialog.close(); };
  for (const item of skills) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'skill-option';
    option.dataset.skill = item.id;
    option.textContent = `${item.name} · ${item.description}`;
    option.setAttribute('aria-pressed', String(item === skill));
    option.addEventListener('click', () => {
      skill = item;
      for (const button of byId('skill-list').children)
        button.setAttribute('aria-pressed', String(button === option));
      closeLibrary();
    });
    byId('skill-list').appendChild(option);
  }
  library.setAttribute('aria-haspopup', 'dialog');
  library.setAttribute('aria-controls', 'skills');
  library.setAttribute('aria-expanded', 'false');
  library.addEventListener('click', () => {
    if (dialog.open) { closeLibrary(); return; }
    pause();
    dialog.showModal();
    library.setAttribute('aria-expanded', 'true');
  });
  byId('close-library').addEventListener('click', closeLibrary);
  dialog.addEventListener('close', () => {
    library.setAttribute('aria-expanded', 'false');
    library.focus();
  });
  dialog.addEventListener('click', e => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right ||
      e.clientY < r.top || e.clientY > r.bottom)) closeLibrary();
  });

  function showSound() {
    byId('sound').setAttribute('aria-pressed', String(soundOn));
    text(byId('sound-label'), soundOn ? 'Sound on' : 'Sound off');
  }
  byId('sound').addEventListener('click', async () => {
    if (soundOn) { soundOn = false; showSound(); return; }
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      audio = audio || new Context();
      soundOn = true; showSound();
      await audio.resume();
      tone(true);
    } catch {
      soundOn = false; showSound();
      feedback('Audio is unavailable in this browser.');
    }
  });

  initRound(); measure(); hud(); renderState(); showSound();
  window.addEventListener('resize', measure);
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    observer.observe(padBox);
  }
})();

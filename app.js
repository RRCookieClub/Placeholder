// Stack Tracker PWA — offline fallback. No frameworks, no network, no accounts.
const LS_SCHEDULE = 'pwa_schedule_v1';
const LS_LOGS = 'pwa_logs_v1';

const todayKey = () => new Date().toISOString().slice(0, 10);
const loadLogs = () => JSON.parse(localStorage.getItem(LS_LOGS) || '{}');
const saveLogs = (l) => localStorage.setItem(LS_LOGS, JSON.stringify(l));

async function getSchedule() {
  const cached = localStorage.getItem(LS_SCHEDULE);
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  try {
    const r = await fetch('schedule.json', { cache: 'no-store' });
    return await r.json();
  } catch (e) {
    return { blocks: [] };
  }
}

function statusFor(itemId) {
  const logs = loadLogs();
  return (logs[todayKey()] || {})[itemId] || null; // 'taken' | 'skipped' | null
}
function setStatus(itemId, status) {
  const logs = loadLogs();
  const day = todayKey();
  logs[day] = logs[day] || {};
  if (status) logs[day][itemId] = status; else delete logs[day][itemId];
  saveLogs(logs);
}
function cycle(itemId) {
  const cur = statusFor(itemId);
  setStatus(itemId, cur === null ? 'taken' : cur === 'taken' ? 'skipped' : null);
}

function render(schedule) {
  document.getElementById('dateLabel').textContent =
    new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

  const app = document.getElementById('app');
  app.innerHTML = '';
  if (!schedule.blocks || !schedule.blocks.length) {
    app.innerHTML = '<p class="loading">No schedule yet. Open the menu (⋯) and import the file from the native app.</p>';
    return;
  }

  for (const block of schedule.blocks) {
    const loggable = (block.items || []).filter(i => i.loggable !== false);
    const notes = (block.items || []).filter(i => i.loggable === false);
    const el = document.createElement('section');
    el.className = 'block';
    el.innerHTML = `<h2>${block.title}</h2><p class="time">${block.time}</p>`;

    loggable.forEach(item => {
      const st = statusFor(item.id);
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML =
        `<button class="dot ${st || ''}" data-id="${item.id}">${st === 'taken' ? '✓' : st === 'skipped' ? '–' : ''}</button>
         <div class="name"><span class="n">${item.name}${item.rx ? '<span class="rx">Rx</span>' : ''}</span><div class="d">${item.dose || ''}</div></div>`;
      row.querySelector('.dot').addEventListener('click', () => { cycle(item.id); render(schedule); });
      el.appendChild(row);
    });

    notes.forEach(item => {
      const n = document.createElement('div');
      n.className = 'note';
      n.textContent = `${item.name} — ${item.dose || ''} (timing only, not logged)`;
      el.appendChild(n);
    });

    if (loggable.length) {
      const done = loggable.every(i => statusFor(i.id) === 'taken');
      const btn = document.createElement('button');
      btn.className = 'takeall' + (done ? ' done' : '');
      btn.textContent = done ? 'All logged ✓' : `Take all (${loggable.length})`;
      btn.addEventListener('click', () => { loggable.forEach(i => setStatus(i.id, 'taken')); render(schedule); });
      el.appendChild(btn);
    }
    app.appendChild(el);
  }
}

function wireMenu(getSched, setSched) {
  const sheet = document.getElementById('sheet');
  const show = () => sheet.classList.remove('hidden');
  const hide = () => sheet.classList.add('hidden');
  document.getElementById('menuBtn').addEventListener('click', show);
  document.getElementById('closeSheet').addEventListener('click', hide);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) hide(); });

  document.getElementById('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data.blocks) throw new Error('bad file');
        localStorage.setItem(LS_SCHEDULE, JSON.stringify(data));
        setSched(data); render(data); hide();
        setStatusMsg('Imported ✓ — schedule updated.');
      } catch (err) { setStatusMsg('That file did not look like a Stack Tracker export.'); }
    };
    reader.readAsText(file);
  });

  document.getElementById('exportLog').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), logs: loadLogs() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `stacktracker-pwa-log-${todayKey()}.json`;
    a.click();
    setStatusMsg('Log exported. (Reconcile manually with the native app.)');
  });

  document.getElementById('resetDefault').addEventListener('click', async () => {
    localStorage.removeItem(LS_SCHEDULE);
    const s = await getSched(true); render(s);
    setStatusMsg('Reset to built-in schedule.');
  });
}
function setStatusMsg(m) { document.getElementById('status').textContent = m; }

(async function init() {
  let schedule = await getSchedule();
  render(schedule);
  wireMenu(async (fresh) => { if (fresh) { schedule = await (await fetch('schedule.json', { cache: 'no-store' })).json(); } return schedule; },
           (s) => { schedule = s; });
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('service-worker.js'); } catch (e) {}
  }
})();

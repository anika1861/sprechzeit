/* Отдельное приложение: доступ к Claude по своему ключу, микрофон браузера, установка, синхронизация через приватный репозиторий GitHub. */
(() => {
const LS = localStorage, enc = encodeURIComponent;
let SZ = null, cfg = {key: '', model: 'claude-sonnet-5-6', repo: '', token: '', use: {}};
try { Object.assign(cfg, JSON.parse(LS.getItem('sz.cfg')) || {}); } catch {}
const keep = () => LS.setItem('sz.cfg', JSON.stringify(cfg));
/* цены за миллион токенов, декабрь 2026 */
const MODELS = {'claude-sonnet-5-6': ['Sonnet 5.6, рекомендую', 2, 10], 'claude-haiku-5-5': ['Haiku 5.5, самая дешёвая', .1, .5], 'claude-opus-5-6': ['Opus 5.6, самая сильная', 4, 20]};
/* на GitHub Pages имя владельца видно из адреса: подставляем репозиторий с прогрессом */
const guess = (location.hostname.match(/^([\w-]+)\.github\.io$/) || [])[1];
const month = () => new Date().toISOString().slice(0, 7);

/* ---------- Claude API ---------- */
async function call(input, o = {}) {
  if (!cfg.key) throw {code: 'no_key'};
  const messages = (typeof input === 'string' ? [{role: 'user', content: input}] : input).map(m => ({role: m.role, content: m.content}));
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {method: 'POST', headers: {'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'},
      body: JSON.stringify({model: MODELS[cfg.model] ? cfg.model : 'claude-sonnet-5-6', max_tokens: 8000, messages, output_config: {effort: o.effort || 'medium'}})});
  } catch { throw {code: navigator.onLine === false ? 'offline' : 'upstream_error'}; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = (j.error && j.error.message) || '', t = (j.error && j.error.type) || '';
    throw {code: /credit balance|billing/i.test(m) || t === 'billing_error' ? 'no_money' : r.status === 401 || r.status === 403 ? 'bad_key' : r.status === 404 ? 'bad_model' : r.status === 429 ? 'rate_limited' : 'upstream_error', message: m};
  }
  const u = j.usage || {}, p = MODELS[cfg.model] || MODELS['claude-sonnet-5-6'];
  if (cfg.use.m !== month()) cfg.use = {m: month(), usd: 0, n: 0};
  cfg.use.usd += ((u.input_tokens || 0) * p[1] + (u.output_tokens || 0) * p[2]) / 1e6; cfg.use.n++; keep();
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  if (!text) throw {code: 'empty_completion'};
  return {text, truncated: j.stop_reason === 'max_tokens'};
}
const sample = (i, o) => call(i, o);
sample.json = async (i, o) => {
  const {text} = await call(i, o), tries = [text, (text.match(/```(?:json)?\s*([\s\S]*?)```/) || [])[1]];
  const a = text.search(/[{[]/), b = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries) if (t) try { return JSON.parse(t); } catch {}
  throw {code: 'invalid_json'};
};

/* ---------- диктовка: паузы её не обрывают ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const dictation = !SR || LS.getItem('sz.nosr') ? null : (() => {
  let rec, want = false, state = 'idle', lang = 'de-DE', any = false, quick = 0, net = 0, t0 = 0, why = '', ok, no;
  const P = [], F = [], S = [], tell = (a, x) => a.forEach(f => f(x));
  const set = (s, reason) => { state = s; tell(S, reason ? {state: s, reason} : {state: s}); };
  const open = () => {
    rec = new SR(); rec.lang = lang; rec.continuous = true; rec.interimResults = true; t0 = Date.now();
    rec.onstart = () => { if (state !== 'listening') set('listening'); if (ok) { ok(); ok = no = null; } };
    rec.onresult = e => { net = 0;
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], t = r[0].transcript.trim();
        if (r.isFinal) { if (t && r[0].confidence !== 0) { tell(F, {text: (any ? ' ' : '') + t}); any = true; } } else live += (live ? ' ' : '') + t;
      }
      tell(P, {text: live ? (any ? ' ' : '') + live : ''});
    };
    rec.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      want = false; why = e.error === 'not-allowed' ? 'not_granted' : 'unavailable';
      if (e.error === 'service-not-allowed' || e.error === 'language-not-supported' || (e.error === 'network' && navigator.onLine && ++net > 1)) { LS.setItem('sz.nosr', '1'); setTimeout(() => SZ && SZ.noDict(), 50); }
      if (no) { no({code: why}); ok = no = null; }
    };
    rec.onend = () => {
      if (want) { quick = Date.now() - t0 < 500 ? quick + 1 : 0; if (quick < 5) return open(); why = 'unavailable'; want = false; }
      set('idle', why || 'stopped');
    };
    rec.start();
  };
  return {
    start(o = {}) { if (state !== 'idle') return Promise.resolve(); lang = o.language === 'ru' ? 'ru-RU' : 'de-DE'; want = true; any = false; quick = 0; why = ''; set('starting');
      return new Promise((y, n) => { ok = y; no = n; try { open(); } catch { want = false; set('idle', 'upstream_error'); n({code: 'upstream_error'}); } }); },
    stop() { if (state === 'idle') return Promise.resolve(); want = false; return new Promise(y => { const h = e => { if (e.state === 'idle') { S.splice(S.indexOf(h), 1); y(); } }; S.push(h); try { rec.stop(); } catch { set('idle', 'stopped'); } setTimeout(() => { if (state !== 'idle') set('idle', 'stopped'); }, 2500); }); },
    active: () => state !== 'idle', onPartial: f => P.push(f), onFinal: f => F.push(f), onState: f => S.push(f)
  };
})();

const downloads = {save: async ({filename, data}) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type: 'application/json'})); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return {status: 'saved'}; }};
window.claude = {use: async n => ({sample, dictation, downloads})[n] || null};

/* ---------- синхронизация ---------- */
let at = {}, sha = null, st = '', busy = false, again = false, timer, ready = false;
try { at = JSON.parse(LS.getItem('sz.at')) || {}; } catch {}
const keepAt = () => LS.setItem('sz.at', JSON.stringify(at));
const on = () => !!(cfg.repo && cfg.token);
const get = k => { const [c, id] = k.split('/'); return c === 'main' ? SZ.mem.main : SZ.mem[c][id]; };
const put = (k, v) => { const [c, id] = k.split('/'); if (c === 'main') SZ.mem.main = v || {}; else if (!SZ.mem[c]) return; else if (v === undefined) delete SZ.mem[c][id]; else SZ.mem[c][id] = v; };
const keys = () => ['main', ...['cards', 'sessions', 'diag'].flatMap(c => Object.keys(SZ.mem[c]).map(id => c + '/' + id))];
const b64 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o); };
const un64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
async function gh(path, o = {}) {
  let r;
  try { r = await fetch('https://api.github.com/repos/' + cfg.repo + path, Object.assign({cache: 'no-store'}, o, {headers: Object.assign({authorization: 'Bearer ' + cfg.token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28'}, o.headers)})); }
  catch { throw {code: 'offline'}; }
  return r;
}
async function pull() {
  const r = await gh('/contents/sprechzeit.json');
  if (r.status === 401) throw {code: 'gh_token'};
  if (r.status === 404) { const q = await gh(''); if (!q.ok) throw {code: 'gh_repo'}; if (!(await q.json()).private) throw {code: 'gh_public'}; sha = null; return null; }
  if (!r.ok) throw {code: r.status === 403 ? 'gh_token' : 'gh'};
  const j = await r.json(); sha = j.sha;
  const raw = j.content ? un64(j.content) : await (await gh('/contents/sprechzeit.json', {headers: {accept: 'application/vnd.github.raw+json'}})).text();
  return JSON.parse(raw);
}
/* по каждой записи побеждает более позднее изменение */
function merge(f) {
  let changed = false, ahead = !f; const ra = (f && f.at) || {}, rd = (f && f.data) || {};
  for (const k of new Set([...Object.keys(ra), ...Object.keys(at)])) {
    const l = at[k] || 0, r = ra[k] || 0;
    if (r > l) { put(k, rd[k]); at[k] = r; changed = true; } else if (l > r) ahead = true;
  }
  if (changed) { SZ.mirror(); keepAt(); }
  return {changed, ahead};
}
async function sync() {
  if (!on() || !ready) return; if (busy) { again = true; return; }
  busy = true; clearTimeout(timer);
  try {
    for (let n = 0; n < 3; n++) {
      const m = merge(await pull()); if (m.changed) SZ.soft();
      if (!m.ahead) break;
      const data = {}; keys().forEach(k => { if (at[k]) data[k] = get(k); });
      const r = await gh('/contents/sprechzeit.json', {method: 'PUT', body: JSON.stringify(Object.assign({message: 'Прогресс', content: b64(JSON.stringify({app: 'Sprechzeit', v: 1, at, data}))}, sha ? {sha} : {}))});
      if (r.ok) { sha = (await r.json()).content.sha; break; }
      if (r.status !== 409 && r.status !== 422) throw {code: r.status === 401 || r.status === 403 || r.status === 404 ? 'gh_write' : 'gh'};
    }
    st = 'ok';
  } catch (e) { st = (e && e.code) || 'gh'; }
  busy = false; paint(); if (again) { again = false; sync(); }
}
const later = () => { clearTimeout(timer); timer = setTimeout(sync, 4000); };
const GH = {offline: 'Нет сети. Прогресс сохранён здесь и отправится позже.', gh_token: 'GitHub не принял токен. Проверь его и срок действия.', gh_repo: 'Репозиторий не найден. Проверь имя и доступ токена к нему.', gh_public: 'Этот репозиторий публичный: твой прогресс увидели бы все. Сделай его приватным.', gh_write: 'Токен не может записывать в репозиторий. Нужно право Contents: Read and write.', gh: 'Синхронизация не прошла. Попробую ещё раз позже.'};
const paint = () => { const e = document.getElementById('st'); if (e) e.innerHTML = stText(); const g = document.getElementById('ghst'); if (g) g.textContent = ghText(); };
const ghText = () => !on() ? '' : st === 'ok' ? 'Синхронизация работает.' : st ? GH[st] || GH.gh : 'Проверяю…';
const stText = () => !on() ? 'Прогресс хранится только на этом устройстве. Синхронизация включается в настройках.' : st === 'ok' || !st ? 'Прогресс хранится здесь и в твоём приватном репозитории.' : GH[st] || GH.gh;

/* ---------- установка ---------- */
let prompt = null; const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; if (SZ) SZ.soft(); });
addEventListener('appinstalled', () => { prompt = null; if (SZ) SZ.soft(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- настройки ---------- */
let keyMsg = '', qr = '', codeMsg = '';
const v = id => (document.getElementById(id) || {}).value || '';
const X = {
  changed(k) { at[k] = Date.now(); keepAt(); if (on()) { later(); } },
  key: () => !!cfg.key, synced: () => on() && (st === 'ok' || !st), stText, why: c => ({no_key: 'Нужен ключ Claude API. Добавь его в разделе «Настройки».', bad_key: 'Claude не принял ключ. Проверь его в настройках.', no_money: 'На счёте Claude API закончились деньги. Пополни его в консоли Claude.', bad_model: 'Эта модель недоступна для твоего ключа. Выбери другую в настройках.', offline: 'Нет сети. Карточки и диалоги работают и так.', none: 'Нужен ключ Claude API. Добавь его в разделе «Настройки».'})[c] || '',
  start(api) { SZ = api; for (const k of keys()) if (!at[k] && (k !== 'main' || Object.keys(SZ.mem.main).length)) at[k] = 1; keepAt(); ready = true; sync(); },
  banner: () => cfg.key ? (prompt && !installed() ? '<div class="box x"><h3>Поставь как приложение</h3><p>Откроется в своём окне и будет запускаться с рабочего стола.</p><div class="row"><button data-a="xinstall">Установить</button></div></div>' : '') : '<div class="box x"><h3>Сначала добавь ключ Claude</h3><p>Без него работают только карточки и аудиодиалоги. Разговоры и разбор идут через твой ключ.</p><div class="row"><button class="go" data-a="tab" data-v="check">Открыть настройки</button></div></div>',
  settings() {
    const e = SZ.esc, u = cfg.use.m === month() ? cfg.use : {usd: 0, n: 0};
    return `<div class="stackd"><h2>Ключ Claude</h2><p>Создай ключ в <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">консоли Claude</a> и там же поставь месячный лимит расходов. Ключ хранится только на этом устройстве и отправляется только в Anthropic.</p>
      <input id="xkey" type="password" autocomplete="off" spellcheck="false" placeholder="${cfg.key ? 'Ключ сохранён. Вставь новый, чтобы заменить' : 'sk-ant-…'}" aria-label="Ключ Claude API">
      <label class="stackd" style="gap:4px"><span class="small mute">Модель</span><select id="xmodel">${Object.entries(MODELS).map(([k, m]) => `<option value="${k}"${k === cfg.model ? ' selected' : ''}>${m[0]}</option>`).join('')}</select></label>
      <div class="row"><button class="go" data-a="xkey">Сохранить и проверить</button>${cfg.key ? '<button class="txt" data-a="xforget">Удалить ключ</button>' : ''}</div>${keyMsg ? `<p>${e(keyMsg)}</p>` : ''}<p class="small mute">В этом месяце на этом устройстве: ${u.n} запросов, примерно ${u.usd.toFixed(2).replace('.', ',')} $.</p></div>
    <div class="stackd"><h2>Ноутбук и телефон вместе</h2><p>Прогресс лежит в твоём приватном репозитории GitHub. Подключи его на обоих устройствах.</p><ol style="margin:0;padding-left:20px">${guess ? '' : '<li>Создай на GitHub приватный репозиторий, например sprechzeit-data.</li>'}<li>Открой <a href="https://github.com/settings/personal-access-tokens/new?name=Sprechzeit&contents=write&expires_in=365" target="_blank" rel="noopener">страницу нового токена</a>. В «Repository access» выбери «Only select repositories» и репозиторий sprechzeit-data. Право «Contents: Read and write» уже отмечено.</li><li>Нажми «Generate token» и вставь токен ниже.</li></ol>
      <input id="xrepo" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="имя/sprechzeit-data" value="${e(cfg.repo || (guess ? guess + '/sprechzeit-data' : ''))}" aria-label="Репозиторий GitHub"><input id="xtoken" type="password" autocomplete="off" spellcheck="false" placeholder="${cfg.token ? 'Токен сохранён' : 'github_pat_…'}" aria-label="Токен GitHub">
      <div class="row"><button class="go" data-a="xsync">${on() ? 'Сохранить и синхронизировать' : 'Подключить'}</button>${on() ? '<button class="txt" data-a="xunsync">Отключить</button>' : ''}</div><p id="ghst" role="status">${e(ghText())}</p></div>
    <div class="stackd"><h2>Перенести настройки на телефон</h2>${qr ? `<div style="background:#fff;padding:12px;max-width:300px;border-radius:6px">${qr}</div><p class="small">Наведи камеру телефона, скопируй текст и вставь его в приложении на телефоне. В коде твой ключ: не показывай его никому.</p><div class="row"><button data-a="xqr">Скрыть код</button></div>` : `<p>Чтобы не набирать ключ на телефоне: покажи код здесь, а там вставь его текст.</p><div class="row">${cfg.key ? '<button data-a="xqr">Показать код</button>' : ''}</div><input id="xcode" autocomplete="off" placeholder="Вставь текст кода: SZ1:…" aria-label="Текст кода с другого устройства"><div class="row"><button data-a="xcode">Применить</button></div>${codeMsg ? `<p>${e(codeMsg)}</p>` : ''}`}</div>
    <div class="stackd"><h2>Перенести историю</h2><p>Файл JSON из версии в Claude: «Прогресс» → «Скачать JSON».</p><input id="xfile" type="file" accept=".json,application/json" aria-label="Файл с историей"><div class="row"><button data-a="ximport">Загрузить историю</button></div></div>
    <div class="stackd"><h2>Установка</h2>${installed() ? '<p>Приложение установлено.</p>' : prompt ? '<div class="row"><button data-a="xinstall">Установить приложение</button></div>' : '<p>Открой меню браузера и выбери «Установить приложение» или «Добавить на главный экран».</p>'}</div>
    ${LS.getItem('sz.nosr') ? '<div class="stackd"><h2>Микрофон</h2><p>Этот браузер не распознаёт речь сам. Диктуй через клавиатуру или попробуй ещё раз.</p><div class="row"><button data-a="xsr">Включить микрофон снова</button></div></div>' : ''}`;
  },
  actions: {
    async xkey() { const k = v('xkey').trim(); cfg.model = v('xmodel') || cfg.model; if (k) cfg.key = k; keep(); if (!cfg.key) { keyMsg = 'Вставь ключ.'; return SZ.render(); } keyMsg = 'Проверяю…'; SZ.render(); try { await call('Antworte nur mit: ok', {effort: 'low'}); keyMsg = 'Работает: ' + MODELS[cfg.model][0].split(',')[0] + '.'; } catch (e) { keyMsg = X.why(e.code) || 'Не получилось проверить. Попробуй ещё раз.'; } SZ.render(); },
    xforget() { cfg.key = ''; keep(); keyMsg = 'Ключ удалён с этого устройства.'; SZ.render(); },
    async xsync() { const r = v('xrepo').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, ''), t = v('xtoken').trim(); if (!/^[\w.-]+\/[\w.-]+$/.test(r)) return SZ.toast('Имя репозитория выглядит так: имя/sprechzeit-data'); cfg.repo = r; if (t) cfg.token = t; keep(); if (!cfg.token) return SZ.toast('Вставь токен'); st = ''; SZ.render(); await sync(); SZ.render(); },
    xunsync() { cfg.token = ''; keep(); st = ''; SZ.render(); },
    xqr() { if (qr) qr = ''; else { const q = qrcode(0, 'L'); q.addData('SZ1:' + btoa(JSON.stringify({key: cfg.key, model: cfg.model, repo: cfg.repo, token: cfg.token})), 'Byte'); q.make(); qr = q.createSvgTag({cellSize: 4, margin: 8, scalable: true}); } SZ.render(); },
    async xcode() { try { const o = JSON.parse(atob(v('xcode').trim().replace(/^SZ1:/, ''))); ['key', 'model', 'repo', 'token'].forEach(k => { if (typeof o[k] === 'string' && o[k]) cfg[k] = o[k]; }); keep(); codeMsg = 'Настройки перенесены.'; } catch { codeMsg = 'Код не читается. Скопируй его целиком, от SZ1 до конца.'; return SZ.render(); } st = ''; SZ.render(); await sync(); SZ.render(); },
    async ximport() { const f = (document.getElementById('xfile').files || [])[0]; if (!f) return SZ.toast('Сначала выбери файл'); try { const j = JSON.parse(await f.text()); if (j.app !== 'Sprechzeit' || !Array.isArray(j.cards)) throw 0; const n = Date.now(), set = (k, x) => { put(k, x); at[k] = n; }; set('main', j.main || {}); j.cards.forEach(c => c && c.id && set('cards/' + c.id, c)); (j.sessions || []).forEach(s => s && s.id && set('sessions/' + s.id, s)); Object.entries(j.diagnostics || {}).forEach(([k, d]) => set('diag/' + k, d)); SZ.mirror(); keepAt(); later(); SZ.render(); SZ.toast('История загружена: карточек ' + j.cards.length); } catch { SZ.toast('Это не файл истории Sprechzeit'); } },
    async xinstall() { if (!prompt) return; prompt.prompt(); await prompt.userChoice.catch(() => {}); prompt = null; SZ.render(); },
    xsr() { LS.removeItem('sz.nosr'); location.reload(); }
  }
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' || (on() && timer)) sync(); });
addEventListener('online', sync);
window.SZX = X;
})();

// Public-page renderers — pulls content from Firestore and injects into existing pages.
import { db } from './supabase-init.js';
import { collection, getDocs, query, orderBy, doc, getDoc } from "./content.js";

async function fetchAll(name, orderField='createdAt', dir='desc') {
  try {
    const q = { ...query(collection(db, name), orderBy(orderField, dir)), published: true };
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch {
    try {
      const snap = await getDocs({ ...collection(db, name), published: true });
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch { return []; }
  }
}
function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

// ── Time helpers ──
const FIVE_MIN_MS = 5 * 60 * 1000;
function num(v){ const n = Number(v); return isFinite(n) ? n : 0; }
// Decide a fixture's live state from startAt/endAt (millis). Falls back to manual `status` field.
function statusForFixture(it, now=Date.now()) {
  const start = num(it.startAt), end = num(it.endAt);
  if (start || end) {
    if (end && now >= end) return 'concluded';
    if (start && now >= start) return 'live';
    return 'upcoming';
  }
  return (it.status || 'upcoming').toLowerCase();
}
// Should the fixture be hidden from the public view? (concluded for >= 5 min)
function shouldHideFixture(it, now=Date.now()) {
  const end = num(it.endAt);
  return end > 0 && now >= end + FIVE_MIN_MS;
}

// ── NEWS — index.html cards (max 3 newest items) ──
export async function loadNewsForIndex(containerSelector, maxCards = 3) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const items = await fetchAll('news');
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const a = document.createElement('a');
    a.href = `blog.html?fid=${it.id}`;
    a.className = 'news-card';
    a.style.cssText = 'text-decoration:none; color:inherit;';
    a.innerHTML = `
      <div class="news-img-box"><img loading="lazy" decoding="async" src="${escapeHtml(it.image)}" alt="${escapeHtml(it.title)}"></div>
      <div class="news-body">
        <p class="news-cat" style="color:var(--gold); font-weight:bold; font-size:12px;">${escapeHtml((it.category||'').toUpperCase())}</p>
        <h3 class="news-title">${escapeHtml(it.title)}</h3>
        <p>${escapeHtml(it.summary||'')}</p>
      </div>`;
    frag.appendChild(a);
  });
  container.prepend(frag);
  // Cap landing-page news at maxCards (newest first); extra cards are removed
  while (container.children.length > maxCards) {
    container.removeChild(container.lastElementChild);
  }
}

// ── NEWS — news.html cards ──
export async function loadNewsForNewsPage(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const items = await fetchAll('news');
  if (!items.length) return;
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const a = document.createElement('a');
    a.href = `blog.html?fid=${it.id}`;
    a.className = 'news-card';
    a.style.cssText = 'text-decoration:none; color:inherit;';
    a.innerHTML = `
      <div class="news-img-box">
        <span class="news-cat-overlay">${escapeHtml(it.category||'')}</span>
        <img loading="lazy" decoding="async" src="${escapeHtml(it.image)}" alt="${escapeHtml(it.title)}">
      </div>
      <div class="news-body">
        <h3 class="news-title">${escapeHtml(it.title)}</h3>
        <p>${escapeHtml(it.summary||'')}</p>
        <span class="read-more">Read Full Story</span>
      </div>`;
    frag.appendChild(a);
  });
  container.prepend(frag);
}

// ── BLOG ARTICLE — blog.html?fid=... ──
export async function loadBlogArticle(fid) {
  try {
    const ref = doc(db, 'news', fid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      document.getElementById('article-title').innerText = 'Article Not Found';
      document.getElementById('article-content').innerHTML = "<a href='index.html'>Click here to go back.</a>";
      return false;
    }
    const data = snap.data();
    document.getElementById('article-title').innerText = data.title || '';
    document.getElementById('article-cat').innerText = data.category || '';
    document.getElementById('article-img').src = data.image || '';
    document.getElementById('article-date').innerText = data.date || '';
    document.getElementById('article-content').innerHTML = data.content || '';
    document.title = (data.title || 'News') + ' | RUNSA News';
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

// ── FIXTURES — index.html table rows (upcoming + live, auto-hide concluded+5min) ──
export async function loadFixturesForIndex(tbodySelector) {
  const tbody = document.querySelector(tbodySelector);
  if (!tbody) return;
  const now = Date.now();
  const items = (await fetchAll('fixtures'))
    .filter(f => (f.status||'upcoming') !== 'completed')
    ;
  const section = document.getElementById('fixtures');
  if (!items.length) {
    if (section) section.hidden = true;
    return;
  }
  if (section) section.hidden = false;
  // Remove the "No matches added yet" placeholder row when real items exist.
  const empty = document.getElementById('fixtures-empty-row');
  if (empty) empty.remove();
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const tr = document.createElement('tr');
    tr.dataset.fid = it.id;
    if (it.startAt) tr.dataset.startAt = it.startAt;
    if (it.endAt) tr.dataset.endAt = it.endAt;
    const status = statusForFixture(it, now);
    const hasScore = it.homeScore !== undefined || it.awayScore !== undefined;
    tr.innerHTML = `
      <td>${escapeHtml(it.sport||'')}</td>
      <td>${escapeHtml(it.matchup||'')}${hasScore?`<br><strong>${escapeHtml(it.homeScore??'—')} : ${escapeHtml(it.awayScore??'—')}</strong>`:''}</td>
      <td>${escapeHtml(it.date||'')}</td>
      <td>${escapeHtml(it.time||'')}${it.endTime?' – '+escapeHtml(it.endTime):''}</td>
      <td><span class="status-badge" data-status-badge style="background:${badgeBg(status)}">${badgeLabel(status)}</span></td>`;
    frag.appendChild(tr);
  });
  tbody.prepend(frag);
}
function badgeBg(s){ return s==='live' ? '#ff3b30' : s==='concluded' ? '#6b7280' : '#5cfd2b'; }
function badgeLabel(s){ return s==='live' ? 'LIVE' : s==='concluded' ? 'CONCLUDED' : 'UPCOMING'; }

// ── FIXTURES — fixtures.html match cards (auto status + auto-hide concluded+5min) ──
export async function loadFixtureCards(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const now = Date.now();
  const items = await fetchAll('fixtures');
  if (!items.length) return;
  // Remove the "No matches added yet" placeholder once real fixtures exist.
  const emptyMsg = document.getElementById('fixtures-empty-msg');
  if (emptyMsg) emptyMsg.remove();
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const sportKey = (it.sport||'').toLowerCase().split(' ').pop();
    const card = document.createElement('div');
    card.className = 'match-card reveal';
    card.dataset.sport = sportKey;
    card.dataset.fid = it.id;
    if (it.startAt) card.dataset.startAt = it.startAt;
    if (it.endAt) card.dataset.endAt = it.endAt;
    const status = statusForFixture(it, now);
    const hasScore = it.homeScore !== undefined || it.awayScore !== undefined;
    const matchup = (it.matchup||'').split(/\s+vs\s+/i);
    const home = it.homeTeam || it.home || matchup[0] || it.matchup || '';
    const away = it.awayTeam || it.away || matchup[1] || '';
    const homeImage = it.homeLogo ? `<img loading="lazy" decoding="async" src="${escapeHtml(it.homeLogo)}" alt="">` : '';
    const awayImage = it.awayLogo ? `<img loading="lazy" decoding="async" src="${escapeHtml(it.awayLogo)}" alt="">` : '';
    if (it.event && !it.homeTeam && !it.awayTeam) {
      card.classList.add('single-event');
      card.innerHTML = `
        <div class="team" style="grid-column:1 / -1;grid-row:1"><h3>${escapeHtml(it.event)}</h3></div>
        <div class="match-info" style="grid-column:1 / -1;grid-row:2">
          <span class="match-time">${escapeHtml(it.date||'')} ${escapeHtml(it.time||'')}${it.endTime?' – '+escapeHtml(it.endTime):''}</span>
          <span class="match-venue">${escapeHtml(it.venue||'')}</span><br>
          <span class="status ${status}" data-status-pill>${statusPillText(status)}</span>
        </div>`;
      frag.appendChild(card);
      return;
    }
    card.innerHTML = `
      <div class="team">
        ${homeImage}
        <h3>${escapeHtml(home)}</h3>
      </div>
      <div class="vs-circle">VS</div>
      <div class="match-info">
        ${hasScore?`<strong class="match-score">${escapeHtml(it.homeScore??'—')} : ${escapeHtml(it.awayScore??'—')}</strong>`:''}
        <span class="match-time">${escapeHtml(it.date||'')} ${escapeHtml(it.time||'')}${it.endTime?' – '+escapeHtml(it.endTime):''}</span>
        <span class="match-venue">${escapeHtml(it.venue||'')}</span><br>
        <span class="status ${status}" data-status-pill>${statusPillText(status)}</span>
      </div>
      <div class="team">
        ${awayImage}
        <h3>${escapeHtml(away)}</h3>
      </div>`;
    frag.appendChild(card);
  });
  container.prepend(frag);
}
function statusPillText(s){ return s==='live' ? '● LIVE' : s==='concluded' ? 'CONCLUDED' : 'UPCOMING'; }

// ── RESULTS — fixtures.html (completed match cards) ──
export async function loadResultsForFixturesPage(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const items = await fetchAll('results');
  if (!items.length) return;
  const emptyMsg = document.getElementById('fixtures-empty-msg');
  if (emptyMsg) emptyMsg.remove();
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const sportKey = (it.sport||'').toLowerCase().split(' ').pop();
    const card = document.createElement('div');
    card.className = 'match-card reveal';
    card.dataset.sport = sportKey;
    const homeImage = it.homeLogo ? `<img loading="lazy" decoding="async" src="${escapeHtml(it.homeLogo)}" alt="">` : '';
    const awayImage = it.awayLogo ? `<img loading="lazy" decoding="async" src="${escapeHtml(it.awayLogo)}" alt="">` : '';
    card.innerHTML = `
      <div class="team">
        ${homeImage}
        <h3>${escapeHtml(it.home||'')}</h3>
      </div>
      <div class="vs-circle">FT</div>
      <div class="match-info">
        <span class="match-time">${escapeHtml(it.homeScore)} : ${escapeHtml(it.awayScore)}</span>
        <span class="match-venue">${escapeHtml(it.venue||it.date||'')}</span><br>
        <span class="status" style="background:#0a2540; color:#fff; padding:4px 10px; border-radius:6px; font-size:12px;">FULL TIME</span>
      </div>
      <div class="team">
        ${awayImage}
        <h3>${escapeHtml(it.away||'')}</h3>
      </div>`;
    frag.appendChild(card);
  });
  container.prepend(frag);
}

// ── TRACK & FIELD — index.html upcoming events list ──
export async function loadTrackFixturesForIndex(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const items = (await fetchAll('track_fixtures')).filter(f => (f.status||'upcoming') !== 'completed');
  container.innerHTML = '';
  // Hide the entire "Track & Field — Upcoming Events" section until the admin adds an event.
  const section = document.getElementById('track-fixtures');
  if (!items.length) {
    if (section) section.style.display = 'none';
    return;
  }
  if (section) section.style.display = '';
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const isLive = (it.status||'').toLowerCase() === 'live';
    const card = document.createElement('div');
    card.className = 'track-event-card';
    card.innerHTML = `
      <div class="track-event-date">
        <span class="track-date-label">Event date</span>
        <strong>${escapeHtml(it.date||'Date to be announced')}</strong>
      </div>
      <div class="track-event-body">
        ${it.category?'<p class="track-event-cat">'+escapeHtml(it.category)+'</p>':''}
        <h3>${escapeHtml(it.event||'Track & Field Event')}</h3>
        <p class="track-event-meta">${[it.time ? 'Time: '+escapeHtml(it.time) : '', it.venue ? 'Venue: '+escapeHtml(it.venue) : ''].filter(Boolean).join(' · ')}</p>
        ${it.notes?'<p class="track-event-notes">'+escapeHtml(it.notes)+'</p>':''}
      </div>
      <span class="track-event-status ${isLive?'live':'upcoming'}">${isLive?'LIVE':'UPCOMING'}</span>`;
    frag.appendChild(card);
  });
  container.appendChild(frag);
}

// ── TRACK & FIELD — fixtures.html results podium cards ──
export async function loadTrackResultsForFixturesPage(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const items = await fetchAll('track_results');
  container.innerHTML = '';
  // Hide the entire "Track & Field Results" section until the admin records results.
  // dataset.empty is read by the fixtures-page tab filter so it never re-shows an empty section.
  const section = document.getElementById('track-results-section');
  if (!items.length) {
    if (section) { section.style.display = 'none'; section.dataset.empty = 'true'; }
    return;
  }
  if (section) { section.style.display = ''; delete section.dataset.empty; }
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const card = document.createElement('div');
    card.className = 'track-result-card';
    const podium = (medal, name, mark) => name ? `
      <div class="podium-row">
        <span class="podium-medal">${medal}</span>
        <div class="podium-info">
          <strong>${escapeHtml(name)}</strong>
          ${mark?`<span>${escapeHtml(mark)}</span>`:''}
        </div>
      </div>` : '';
    card.innerHTML = `
      <div class="track-result-head">
        <h3>${escapeHtml(it.event||'')}</h3>
        <span class="track-result-cat">${escapeHtml(it.category||'')}</span>
      </div>
      <p class="track-result-meta">${escapeHtml(it.date||'')}${it.venue?' · '+escapeHtml(it.venue):''}</p>
      <div class="track-podium">
        ${podium('🥇', it.first, it.firstMark)}
        ${podium('🥈', it.second, it.secondMark)}
        ${podium('🥉', it.third, it.thirdMark)}
      </div>
      ${it.notes?`<p class="track-result-notes">${escapeHtml(it.notes)}</p>`:''}`;
    frag.appendChild(card);
  });
  container.appendChild(frag);
}

// ── GALLERY — photos.html ──
export async function loadGallery(gridSelector) {
  const grid = document.querySelector(gridSelector);
  if (!grid) return;
  const items = await fetchAll('gallery');
  if (!items.length) return;
  const frag = document.createDocumentFragment();
  const activeFilter = document.querySelector('.filter-btn.active')?.getAttribute('data-filter') || 'all';
  items.forEach(it => {
    const div = document.createElement('div');
    div.className = 'gallery-item';
    div.dataset.category = String(it.category || 'football').trim().toLowerCase().replace(/\s+/g, '-');
    if (activeFilter !== 'all' && activeFilter !== div.dataset.category) {
      div.classList.add('hide');
      div.style.display = 'none';
    }
    div.innerHTML = `
      <img loading="lazy" decoding="async" src="${escapeHtml(it.image)}" alt="${escapeHtml(it.caption||'')}">`;
    frag.appendChild(div);
  });
  grid.prepend(frag);
}

// ── ATHLETES — index.html ──
export async function loadAthletes(gridSelector) {
  const grid = document.querySelector(gridSelector);
  if (!grid) return;
  try {
    const [items, meta] = await Promise.all([fetchAll('athletes', 'order', 'asc'), fetchAll('meta')]);
    const managed = meta.some(item => item.id === 'people-sections-managed');
    if (!managed) return;
    if (!items.length) { grid.replaceChildren(); return; }
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const card = document.createElement('div');
    card.className = 'athlete-card';
    card.innerHTML = `
      <img loading="lazy" decoding="async" src="${escapeHtml(it.image)}" alt="${escapeHtml(it.name)}">
      <div class="athlete-info">
        <h3>${escapeHtml(it.name)}</h3>
        <p style="color:var(--gold)">${escapeHtml(it.title||'')}</p>
      </div>`;
    frag.appendChild(card);
  });
    grid.replaceChildren(frag);
  } finally {
    grid.classList.remove('people-data-loading');
  }
}

// ── EXECUTIVES — index.html ──
export async function loadExecutives(gridSelector) {
  const grid = document.querySelector(gridSelector);
  if (!grid) return;
  try {
    const [items, meta] = await Promise.all([fetchAll('executives', 'order', 'asc'), fetchAll('meta')]);
    const managed = meta.some(item => item.id === 'people-sections-managed');
    if (!managed) return;
    if (!items.length) { grid.replaceChildren(); return; }
  const frag = document.createDocumentFragment();
  items.forEach(it => {
    const card = document.createElement('div');
    card.className = 'exec-card';
    card.innerHTML = `
      <div class="exec-img-container">
        <img loading="lazy" decoding="async" src="${escapeHtml(it.image)}" alt="${escapeHtml(it.name)}">
      </div>
      <div class="exec-info">
        <h4>${escapeHtml(it.name)}</h4>
        <p class="exec-role">${escapeHtml(it.role||'')}</p>
      </div>`;
    frag.appendChild(card);
  });
    grid.replaceChildren(frag);
  } finally {
    grid.classList.remove('people-data-loading');
  }
}

// ── NEXT BIG MATCH (singleton meta/nextBigMatch) ──
// Document fields: { label, startAt (millis), endAt (millis|null) }
// Renders into a hero region with: a label element, .next-match-timer, #days/#hours/#mins,
// and an optional element to swap to LIVE.
let _bigMatchTickerHandle = null;
export async function loadNextBigMatch({
  labelSelector = '#next-big-match-label',
  timerSelector = '.next-match-timer',
  liveSelector = '#next-big-match-live'
} = {}) {
  let data = null;
  try {
    const snap = await getDoc(doc(db, 'meta', 'nextBigMatch'));
    if (snap.exists()) data = snap.data();
  } catch (_) { /* ignore */ }

  const labelEl = document.querySelector(labelSelector);
  const timerEl = document.querySelector(timerSelector);
  const liveEl = document.querySelector(liveSelector);
  if (!data || !data.startAt) {
    // Nothing configured — keep static fallback content visible.
    return;
  }
  if (labelEl) labelEl.textContent = data.label || '';

  const startAt = num(data.startAt);
  const endAt = num(data.endAt);
  const daysEl = document.getElementById('days');
  const hoursEl = document.getElementById('hours');
  const minsEl = document.getElementById('mins');
  const pad = n => String(Math.max(0, Math.floor(n))).padStart(2, '0');

  function tick() {
    const now = Date.now();
    // Concluded → hide entirely
    if (endAt && now >= endAt) {
      if (timerEl) timerEl.style.display = 'none';
      if (liveEl) { liveEl.style.display = 'inline-block'; liveEl.textContent = 'CONCLUDED'; liveEl.style.background = '#6b7280'; }
      clearInterval(_bigMatchTickerHandle);
      _bigMatchTickerHandle = null;
      return;
    }
    // LIVE
    if (now >= startAt) {
      if (timerEl) timerEl.style.display = 'none';
      if (liveEl) { liveEl.style.display = 'inline-block'; liveEl.textContent = '● LIVE NOW'; liveEl.style.background = '#f44336'; }
      return;
    }
    // Countdown
    if (timerEl) timerEl.style.display = '';
    if (liveEl) liveEl.style.display = 'none';
    let diff = startAt - now;
    const d = Math.floor(diff / 86400000); diff -= d * 86400000;
    const h = Math.floor(diff / 3600000); diff -= h * 3600000;
    const m = Math.floor(diff / 60000);
    if (daysEl) daysEl.textContent = pad(d);
    if (hoursEl) hoursEl.textContent = pad(h);
    if (minsEl) minsEl.textContent = pad(m);
  }
  tick();
  if (_bigMatchTickerHandle) clearInterval(_bigMatchTickerHandle);
  _bigMatchTickerHandle = setInterval(tick, 1000);
}

// ── LIVE STATUS TICKER ──
// Re-evaluates fixture cards / table rows every second based on data-start-at / data-end-at.
// Removes elements whose endAt+5min has passed.
let _fixtureTickerHandle = null;
export function startFixtureLiveTicker() {
  if (_fixtureTickerHandle) clearInterval(_fixtureTickerHandle);
  function tick() {
    const now = Date.now();
    // Match cards (fixtures.html)
    document.querySelectorAll('.match-card[data-fid]').forEach(card => {
      const start = num(card.dataset.startAt);
      const end = num(card.dataset.endAt);
      if (!start && !end) return;
      if (end && now >= end + FIVE_MIN_MS) { card.remove(); return; }
      const status = end && now >= end ? 'concluded' : (start && now >= start ? 'live' : 'upcoming');
      const pill = card.querySelector('[data-status-pill]');
      if (pill) {
        pill.className = 'status ' + status;
        pill.textContent = statusPillText(status);
      }
    });
    // Table rows (index.html)
    document.querySelectorAll('tr[data-fid]').forEach(tr => {
      const start = num(tr.dataset.startAt);
      const end = num(tr.dataset.endAt);
      if (!start && !end) return;
      if (end && now >= end + FIVE_MIN_MS) { tr.remove(); return; }
      const status = end && now >= end ? 'concluded' : (start && now >= start ? 'live' : 'upcoming');
      const badge = tr.querySelector('[data-status-badge]');
      if (badge) {
        badge.style.background = badgeBg(status);
        badge.textContent = badgeLabel(status);
      }
    });
  }
  tick();
  _fixtureTickerHandle = setInterval(tick, 1000);
}

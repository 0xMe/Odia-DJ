/*
 * app.js - views, data loading and UI events
 * Discovery rails, result rendering, view switching and event wiring.
 */

'use strict';

const FALLBACK_SITES = [
    { domain: 'odishadjs.net', name: 'Odisha DJs', flag: '🌐' },
    { domain: 'remixodia.net', name: 'Remix Odia', flag: '🎶' },
    { domain: 'shareclub.in', name: 'Share Club', flag: '🔊' },
    { domain: 'odiabazar.in', name: 'Odia Bazar', flag: '🎼' },
    { domain: 'odisharemix.com', name: 'Odisha Remix', flag: '🎵' },
    { domain: 'mixdunia.in', name: 'Mix Dunia', flag: '🥁' },
    { domain: 'djliku.com', name: 'Dj Liku', flag: '🎧' },
    { domain: 'djgita.com', name: 'Dj Gita', flag: '🎤' },
];

let currentData = null;
let currentMode = 'browse';
let currentQuery = '';
let activeRequest = null;

let sites = [];

function restorePrefs() {
    const prefs = loadPrefs();
    const systemLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
    applyTheme(prefs.theme || (systemLight ? 'light' : 'dark'), false);
    if (['10', '20', '50', '100'].includes(String(prefs.limit))) $('limitSelector').value = String(prefs.limit);
    if (prefs.minScore !== undefined) {
        $('minScore').value = prefs.minScore;
        $('minScoreValue').textContent = prefs.minScore;
    }
    if (prefs.site) $('siteSelector').value = prefs.site;
}

async function loadSites() {
    sites = [...FALLBACK_SITES];
    try {
        const data = await apiRequest('/sites');
        const list = Array.isArray(data.supported_sites) ? data.supported_sites : [];
        const known = new Set(FALLBACK_SITES.map((site) => site.domain));
        list.forEach((site) => {
            if (site?.domain && !known.has(site.domain) && !DISABLED_SITES.has(site.domain)) {
                sites.push({ domain: site.domain, name: site.name || site.domain });
                known.add(site.domain);
            }
        });
    } catch (_) {
        // The verified local list is already in place.
    }
    renderSources();
}

function renderSources() {
    const selector = $('siteSelector');
    const chips = $('sourceChips');
    if (!selector || !chips) return;

    selector.innerHTML = '';
    chips.innerHTML = '';

    sites.forEach((site) => {
        const option = document.createElement('option');
        option.value = site.domain;
        option.textContent = site.name || site.domain;
        selector.appendChild(option);

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.dataset.site = site.domain;
        chip.innerHTML = `<span class="chip-dot"></span>${escapeHtml(site.name || site.domain)}`;
        chips.appendChild(chip);
    });

    $('sourceCount').textContent = `${sites.length} sources`;
    const preferred = loadPrefs().site;
    const selected = preferred && sites.some((s) => s.domain === preferred) ? preferred : sites[0]?.domain;
    if (selected) {
        selector.value = selected;
        highlightSite(selected);
    }
}

function highlightSite(domain) {
    document.querySelectorAll('.chip[data-site]').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.site === domain);
    });
}

// ---------------------------------------------------------------------
// Rails: most downloaded + newest
// ---------------------------------------------------------------------
async function fetchTopTracks(site, limit) {
    try {
        const data = await apiRequest('/top-downloads', { site, limit }, null, { quiet: true });
        if (data.data?.length) return { data, fallback: false };
    } catch (_) {
        // Older deployments do not expose this endpoint.
    }
    const browse = await apiRequest('/browse', { site, page: 1, limit }, null, { quiet: true });
    return {
        data: {
            ...browse,
            data: (browse.data || []).slice(0, limit).map((track, index) => ({
                ...track,
                rank: index + 1,
                title: getTrackTitle(track),
            })),
        },
        fallback: true,
    };
}

async function fetchNewestTracks(limit) {
    try {
        const data = await apiRequest('/newest', { limit }, null, { quiet: true });
        if (data.data?.length) return { data, fallback: false };
    } catch (_) {
        // Older deployments do not expose this endpoint.
    }
    const browse = await apiRequest('/browse', { page: 1, limit: 50 }, null, { quiet: true });
    const sorted = (browse.data || [])
        .slice()
        .sort((a, b) => new Date(b.last_modified || 0) - new Date(a.last_modified || 0))
        .slice(0, limit);
    return {
        data: { ...browse, data: sorted },
        fallback: true,
    };
}

async function loadRails() {
    const site = $('siteSelector').value;
    try {
        const top = await fetchTopTracks(site, 6);
        renderRail($('topRail'), top.data.data || [], 'top');
        const label = document.querySelector('.panel.wide .link-action');
        if (label) label.innerHTML = top.fallback
            ? 'Latest ranked uploads <i class="fa-solid fa-arrow-right"></i>'
            : 'All-time high <i class="fa-solid fa-arrow-right"></i>';
    } catch (_) {
        renderRail($('topRail'), [], 'top');
    }

    try {
        const newest = await fetchNewestTracks(6);
        renderRail($('newestRail'), newest.data.data || [], 'newest');
    } catch (_) {
        renderRail($('newestRail'), [], 'newest');
    }
}

function renderRail(container, items, kind) {
    if (!container) return;
    container.innerHTML = '';
    if (!items.length) {
        container.innerHTML = '<div class="rail-skeleton"></div><div class="rail-skeleton"></div>';
        return;
    }
    items.forEach((track, index) => {
        const trackId = parseTrackId(track.url);
        const title = getTrackTitle(track);
        const domain = track.domain || $('siteSelector').value;
        const downloadUrl = buildDownloadUrl(track, domain);
        const play = trackId && downloadUrl
            ? `<button class="icon-button" type="button" data-action="play" data-track-id="${escapeHtml(trackId)}" data-url="${escapeHtml(downloadUrl)}" data-name="${escapeHtml(title)}" data-site="${escapeHtml(domain)}" aria-label="Play ${escapeHtml(title)}"><i class="fa-solid fa-play"></i></button>`
            : '';
        const download = downloadUrl
            ? `<a class="icon-button" href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Download ${escapeHtml(title)}"><i class="fa-solid fa-download"></i></a>`
            : '';

        const row = document.createElement('div');
        if (kind === 'newest') {
            row.className = 'mini-row';
            row.innerHTML = `
                <div class="rank-info"><strong title="${escapeHtml(title)}">${escapeHtml(title)}</strong><span>${escapeHtml(relativeTime(track.published || track.last_modified))} · ${escapeHtml(domain)}</span></div>
                ${play}`;
        } else {
            row.className = 'rank-row';
            row.innerHTML = `
                <div class="rank-left">
                    <span class="rank-number">${String(track.rank || index + 1).padStart(2, '0')}</span>
                    <div class="rank-info"><strong title="${escapeHtml(title)}">${escapeHtml(title)}</strong><span>${escapeHtml(kind === 'newest-full' ? relativeTime(track.published || track.last_modified) : domain)}</span></div>
                </div>
                <div class="rank-actions">${play}${download}</div>`;
        }
        container.appendChild(row);
    });
}

// ---------------------------------------------------------------------
// Result loading
// ---------------------------------------------------------------------
function currentSite() {
    return $('siteSelector').value;
}

function reloadCurrentView() {
    if (currentMode === 'search' && currentQuery) loadSearchData(currentQuery, 1);
    else if (currentMode === 'top') loadTopData();
    else if (currentMode === 'newest') loadNewestData();
    else loadBrowseData(1);
}

async function loadBrowseData(page = 1) {
    cancelActiveRequest();
    const controller = new AbortController();
    activeRequest = controller;
    showLoading('Discover tracks');
    $('searchBtn').classList.add('loading');
    const params = { site: currentSite(), page, limit: $('limitSelector').value };
    savePrefs({ site: params.site, limit: params.limit });
    try {
        const data = await apiRequest('/browse', params, controller);
        if (!controller.signal.aborted) applyResults(data, 'browse', page);
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message);
    } finally {
        $('searchBtn').classList.remove('loading');
    }
}

async function loadSearchData(query, page = 1) {
    cancelActiveRequest();
    const controller = new AbortController();
    activeRequest = controller;
    currentQuery = query;
    showLoading(`Search results for “${query}”`);
    $('searchBtn').classList.add('loading');
    const params = {
        q: query,
        site: currentSite(),
        page,
        limit: $('limitSelector').value,
        min_score: $('minScore').value,
    };
    savePrefs({ site: params.site, limit: params.limit, minScore: params.min_score });
    try {
        const data = await apiRequest('/search', params, controller);
        if (!controller.signal.aborted) applyResults(data, 'search', page);
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message);
    } finally {
        $('searchBtn').classList.remove('loading');
    }
}

async function loadTopData() {
    cancelActiveRequest();
    const controller = new AbortController();
    activeRequest = controller;
    showLoading('Most downloaded tracks');
    $('topFull').innerHTML = '<div class="rail-skeleton skeleton"></div>'.repeat(4);
    const site = currentSite();
    try {
        const result = await fetchTopTracks(site, 100);
        if (controller.signal.aborted) return;
        renderRail($('topFull'), (result.data.data || []).slice(0, 20), 'top');
        const label = $('topSiteLabel');
        if (label) label.textContent = result.fallback ? `${site} · recent` : site;
        applyResults(result.data, 'top', 1);
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message);
    }
}

async function loadNewestData() {
    cancelActiveRequest();
    const controller = new AbortController();
    activeRequest = controller;
    showLoading('Newest uploads');
    $('newestFull').innerHTML = '<div class="rail-skeleton skeleton"></div>'.repeat(4);
    try {
        const result = await fetchNewestTracks(100);
        if (controller.signal.aborted) return;
        renderRail($('newestFull'), (result.data.data || []).slice(0, 30), 'newest-full');
        applyResults(result.data, 'newest', 1);
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message);
    }
}

async function loadRandomTrack() {
    cancelActiveRequest();
    const controller = new AbortController();
    activeRequest = controller;
    showLoading('Finding a random track…');
    const site = currentSite();
    try {
        const data = await apiRequest('/browse', { site, page: 1, limit: 100 }, controller);
        if (!data.data?.length) return showError('No tracks available for this source.');
        const track = data.data[Math.floor(Math.random() * data.data.length)];
        currentData = { ...data, data: [track] };
        setPlaylist([track]);
        displayResults(currentData, 'random');
        updateResultsMeta(currentData, 'Random pick');
        $('pagination').classList.add('hidden');

        const trackId = parseTrackId(track.url);
        const url = buildDownloadUrl(track, currentData.metadata?.domain);
        if (trackId && url) playAudio(trackId, url, getTrackTitle(track), site);
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message);
    }
}

function applyResults(data, mode, page) {
    currentData = data;
    currentMode = mode;
    setPlaylist(data.data || []);
    displayResults(data, mode);
    updateResultsMeta(data, mode);
    if (data.pagination && (mode === 'browse' || mode === 'search')) {
        setupPagination(data.pagination, page);
    } else {
        $('pagination').classList.add('hidden');
    }
}

// ---------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------

function updateResultsMeta(data, mode) {
    const meta = $('resultsMeta');
    if (!meta) return;
    const pagination = data.pagination;
    if (pagination) {
        const { page = 1, limit = 20, total = 0 } = pagination;
        const start = total ? (page - 1) * limit + 1 : 0;
        const end = Math.min(page * limit, total);
        meta.textContent = `Showing ${start}–${end} of ${total.toLocaleString()} tracks`;
    } else {
        const count = (data.data || []).length;
        const label = mode === 'top' ? 'Top downloads' : mode === 'newest' ? 'Newest uploads' : 'Tracks';
        meta.textContent = `${label} · ${count} tracks across sources`;
    }
    const heading = $('resultsHeading');
    if (heading) {
        heading.textContent = mode === 'search' ? 'Search results'
            : mode === 'top' ? 'Most downloaded'
            : mode === 'newest' ? 'Newest drops'
            : 'Discover tracks';
    }
}

function displayResults(data, mode = 'browse') {
    const container = $('resultsContainer');
    if (!container) return;
    container.innerHTML = '';

    if (!data.data || !data.data.length) {
        container.innerHTML = `<tr><td colspan="5" class="empty-cell"><h3>No tracks found</h3><p>Try another source, lower the minimum match, or browse all tracks.</p></td></tr>`;
        return;
    }

    const page = data.pagination?.page || 1;
    const limit = data.pagination?.limit || data.data.length;
    const fallbackDomain = data.metadata?.domain || currentSite();

    data.data.forEach((track, index) => {
        const trackId = parseTrackId(track.url);
        const title = getTrackTitle(track);
        const domain = track.domain || fallbackDomain;
        const downloadUrl = buildDownloadUrl(track, domain);
        const playing = Boolean(trackId) && currentlyPlaying === trackId;
        const number = (page - 1) * limit + index + 1;

        const row = document.createElement('tr');
        row.className = playing ? 'playing' : '';
        row.id = `card-${trackId || `x-${index}`}`;
        row.innerHTML = `
            <td class="track-index">${String(number).padStart(2, '0')}</td>
            <td>
                <div class="track-name" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
                <div class="track-artist">${escapeHtml(domain)}${track.rank ? ` · #${escapeHtml(track.rank)} top download` : ''}</div>
            </td>
            <td class="hide-sm"><span class="portal-tag accent">${escapeHtml(domain)}</span></td>
            <td class="hide-sm"><span class="mono dim">${escapeHtml(formatDate(track.last_modified))}</span></td>
            <td><div class="row-actions">
                ${trackId && downloadUrl ? `<button class="icon-button" type="button" data-action="play" data-track-id="${escapeHtml(trackId)}" data-url="${escapeHtml(downloadUrl)}" data-name="${escapeHtml(title)}" data-site="${escapeHtml(domain)}" aria-label="Play ${escapeHtml(title)}"><i class="fa-solid fa-${playing ? 'pause' : 'play'}"></i></button>` : ''}
                ${downloadUrl ? `<a class="icon-button" href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Download ${escapeHtml(title)}"><i class="fa-solid fa-download"></i></a>` : ''}
                ${downloadUrl ? `<button class="icon-button" type="button" data-action="copy" data-url="${escapeHtml(downloadUrl)}" aria-label="Copy link" title="Copy link"><i class="fa-solid fa-link"></i></button>` : ''}
            </div></td>`;
        container.appendChild(row);
    });
}

function setupPagination(pagination, currentPage) {
    const wrapper = $('pagination');
    $('pageNumbers').innerHTML = '';
    if (!pagination || (pagination.pages || 0) <= 1) {
        wrapper.classList.add('hidden');
        return;
    }
    wrapper.classList.remove('hidden');
    $('prevBtn').disabled = !pagination.has_prev;
    $('nextBtn').disabled = !pagination.has_next;
    $('prevBtn').onclick = () => goToPage(currentPage - 1);
    $('nextBtn').onclick = () => goToPage(currentPage + 1);

    const pages = pagination.pages;
    let start = Math.max(1, currentPage - 2);
    let end = Math.min(pages, start + 4);
    if (end - start < 4) start = Math.max(1, end - 4);

    for (let i = start; i <= end; i += 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `page-number${i === currentPage ? ' active' : ''}`;
        button.textContent = i;
        button.setAttribute('aria-label', `Page ${i}`);
        button.onclick = () => goToPage(i);
        $('pageNumbers').appendChild(button);
    }
}

function goToPage(page) {
    if (page < 1) return;
    if (currentMode === 'search') loadSearchData(currentQuery, page);
    else loadBrowseData(page);
}

function showLoading(heading = 'Loading tracks…') {
    $('resultsMeta').textContent = heading;
    const container = $('resultsContainer');
    container.innerHTML = '';
    for (let i = 0; i < 6; i += 1) {
        const row = document.createElement('tr');
        row.className = 'skeleton-row';
        row.innerHTML = '<td class="track-index">—</td><td><div class="skeleton-line"></div></td><td class="hide-sm"><div class="skeleton-line"></div></td><td class="hide-sm"><div class="skeleton-line"></div></td><td></td>';
        container.appendChild(row);
    }
}

function showError(message) {
    $('resultsMeta').textContent = 'Error';
    $('resultsContainer').innerHTML = `
        <tr><td colspan="5" class="empty-cell">
            <i class="fa-solid fa-triangle-exclamation" style="color:var(--secondary);font-size:24px"></i>
            <h3>Could not load this view</h3>
            <p>${escapeHtml(message)}</p>
            <p>Try another source in the top bar, or retry in a moment.</p>
        </td></tr>`;
    $('pagination').classList.add('hidden');
}

function setModeState(mode) {
    currentMode = mode;
    document.querySelectorAll('.tab').forEach((tab) => {
        const active = tab.dataset.mode === mode;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.rail-link, .bottom-link').forEach((item) => {
        const active = (mode === 'browse' || mode === 'search') ? item.dataset.view === 'home' : item.dataset.view === mode;
        item.classList.toggle('active', active);
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });
}

function showView(view) {
    document.querySelectorAll('.view').forEach((el) => el.classList.toggle('active', el.id === `view-${view}`));
    const host = document.getElementById(`view-${view}`);
    if (host) host.appendChild($('browseSection'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setMode(mode) {
    const view = mode === 'browse' || mode === 'search' ? 'home' : mode;
    showView(view);
    setModeState(mode);
    if (mode === 'top') loadTopData();
    else if (mode === 'newest') loadNewestData();
    else loadBrowseData(1);
}

// ---------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------
function setupEventListeners() {
    $('searchBtn').addEventListener('click', () => {
        const query = $('searchInput').value.trim();
        if (query) {
            showView('home');
            currentMode = 'search';
            setModeState('search');
            loadSearchData(query, 1);
        } else setMode('browse');
    });
    $('searchInput').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') $('searchBtn').click();
    });

    $('siteSelector').addEventListener('change', (event) => {
        savePrefs({ site: event.target.value });
        highlightSite(event.target.value);
        reloadCurrentView();
        loadRails();
    });

    $('sourceChips').addEventListener('click', (event) => {
        const chip = event.target.closest('[data-site]');
        if (!chip) return;
        $('siteSelector').value = chip.dataset.site;
        savePrefs({ site: chip.dataset.site });
        highlightSite(chip.dataset.site);
        reloadCurrentView();
        loadRails();
    });

    $('themeToggle').addEventListener('click', () => {
        applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    });

    $('limitSelector').addEventListener('change', (event) => {
        savePrefs({ limit: event.target.value });
        reloadCurrentView();
    });
    $('minScore').addEventListener('input', (event) => {
        $('minScoreValue').textContent = event.target.value;
        savePrefs({ minScore: event.target.value });
    });

    $('filterToggle').addEventListener('click', () => {
        const panel = $('filterPanel');
        const open = panel.classList.toggle('open');
        $('filterToggle').setAttribute('aria-expanded', String(open));
    });

    $('clearSearch').addEventListener('click', () => {
        $('searchInput').value = '';
        $('minScore').value = 80;
        $('minScoreValue').textContent = '80';
        setMode('browse');
    });

    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
    document.querySelectorAll('.rail-link, .bottom-link').forEach((item) => item.addEventListener('click', () => {
        if (item.dataset.view === 'settings') {
            $('filterPanel').classList.add('open');
            $('filterToggle').setAttribute('aria-expanded', 'true');
            $('filterPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else setMode(item.dataset.view === 'home' ? 'browse' : item.dataset.view);
    }));

    $('randomBtn').addEventListener('click', loadRandomTrack);
    $('exploreBtn').addEventListener('click', () => $('browseSection').scrollIntoView({ behavior: 'smooth' }));
    $('toTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    $('topViewAll').addEventListener('click', () => setMode('top'));
    $('newestViewAll').addEventListener('click', () => setMode('newest'));
    const playHandler = async (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        if (button.dataset.action === 'play') {
            togglePreview(button.dataset.trackId, button.dataset.url, button.dataset.name, button.dataset.site);
        } else if (button.dataset.action === 'copy') {
            copyText(button.dataset.url);
        }
    };
    $('resultsContainer').addEventListener('click', playHandler);
    $('topRail').addEventListener('click', playHandler);
    $('newestRail').addEventListener('click', playHandler);
    $('topFull').addEventListener('click', playHandler);
    $('newestFull').addEventListener('click', playHandler);

    document.addEventListener('keydown', (event) => {
        const tag = document.activeElement?.tagName;
        const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag);
        if (event.key === '/' && !typing) {
            event.preventDefault();
            $('searchInput').focus();
        } else if (event.key === 'Escape' && document.activeElement === $('searchInput')) {
            $('searchInput').blur();
        }
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    initializeMusicPlayer();
    restorePrefs();
    setupEventListeners();
    await loadSites();
    loadRails();
    loadBrowseData(1);
});

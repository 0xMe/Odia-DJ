/*
 * api.js - shared API, state helpers and utilities
 * Shared API client, preferences, status and formatting helpers.
 */

'use strict';

const SERVERS = [
    { name: 'Cloudflare Workers', url: 'https://odia-dj-music.priyabrataghadai66.workers.dev/api' },
];

// Verified dead on 27 Nov 2026 — never offer them, even if an older API lists them.
const DISABLED_SITES = new Set(['jbclub.in', 'swagatamobile.in', 'odiasongz.com']);

const STORAGE_KEY = 'odia-dj-prefs';
const REQUEST_TIMEOUT_MS = 20000;

let API_BASE = SERVERS[0].url;

const $ = (id) => document.getElementById(id);

let toastTimer = null;

function loadPrefs() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch (_) {
        return {};
    }
}

function savePrefs(patch) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadPrefs(), ...patch }));
    } catch (_) {
        // Storage may be unavailable; preferences are optional.
    }
}

function applyTheme(theme, save = true) {
    document.documentElement.dataset.theme = theme;
    const button = $('themeToggle');
    if (button) {
        button.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
        button.title = theme === 'light' ? 'Dark theme' : 'Light theme';
    }
    if (save) savePrefs({ theme });
}

function setApiStatus(state, message) {
    const badge = $('apiStatus');
    const label = $('apiStatusText');
    if (label) label.textContent = message;
    if (badge) {
        badge.className = `status-line ${state}`;
        badge.title = message;
    }
}

// ---------------------------------------------------------------------
// API access with server fallback
// ---------------------------------------------------------------------
function serverName(url) {
    return SERVERS.find((s) => s.url === url)?.name || 'Custom API';
}

async function apiRequest(endpoint, params = {}, controller = null, options = {}) {
    const active = controller || new AbortController();
    const timer = setTimeout(() => active.abort(), REQUEST_TIMEOUT_MS);
    const servers = [API_BASE, ...SERVERS.map((s) => s.url).filter((url) => url !== API_BASE)];
    let lastError = null;

    try {
        for (let index = 0; index < servers.length; index += 1) {
            const base = servers[index];
            try {
                const url = new URL(`${base}${endpoint}`);
                Object.entries(params).forEach(([key, value]) => {
                    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
                });
                const response = await fetch(url, { signal: active.signal });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = await response.json();
                if (!data || typeof data !== 'object') throw new Error('Invalid API response');
                if (!options.quiet) setApiStatus('online', `${serverName(base)} · online`);
                return data;
            } catch (error) {
                lastError = error;
                if (error.name === 'AbortError') {
                    lastError = new Error('Request timed out');
                    break;
                }
            }
        }
        if (!options.quiet) setApiStatus('offline', 'API unreachable');
        throw lastError || new Error('All API servers failed');
    } finally {
        clearTimeout(timer);
    }
}

function cancelActiveRequest() {
    if (activeRequest) activeRequest.abort();
    activeRequest = null;
}

// ---------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseTrackId(url) {
    const value = String(url || '');
    return value.match(/\/download\/(\d+)\//)?.[1]
        || value.match(/\/download\/\d+\/(\d+)\.html/)?.[1]
        || value.match(/\/dl\/(\d+)(?:\/|$)/)?.[1]
        || null;
}

function extractTrackName(url) {
    const last = String(url || '').split('/').pop().replace(/\.html$/, '');
    try {
        return decodeURIComponent(last)
            .replace(/[\u2000-\u200f\u202f]/g, ' ')
            .replace(/\+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .split('-')
            .filter(Boolean)
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ') || 'Unknown Track';
    } catch (_) {
        return last.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }
}

function getTrackTitle(track) {
    if (track?.title) return track.title;
    if (track?.filename && !/^\d+$/.test(track.filename)) {
        return track.filename.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return extractTrackName(track?.url);
}

function buildDownloadUrl(track, domain) {
    const id = parseTrackId(track?.url);
    const host = track?.domain || domain;
    return id && host ? `https://${host}/files/download/id/${id}` : null;
}

function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function relativeTime(value) {
    if (!value) return 'Recently';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Recently';
    const mins = Math.round((Date.now() - date.getTime()) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    return days < 30 ? `${days}d ago` : formatDate(value);
}

function containerFor(text) {
    // Solid M3 container roles. No hue gradients in the chrome.
    const colors = [
        'var(--md-sys-color-primary-container)',
        'var(--md-sys-color-secondary-container)',
        'var(--md-sys-color-tertiary-container)',
    ];
    let hash = 0;
    for (const char of String(text)) hash = (hash * 31 + char.charCodeAt(0)) % 997;
    return colors[hash % colors.length];
}

function showToast(message) {
    const toast = $('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        showToast('Download link copied');
    } catch (_) {
        showToast('Could not copy the link');
    }
}

/*
 * handleMusicPlayer.js - playback and the persistent player bar.
 * Uses helpers (parseTrackId, getTrackTitle, buildDownloadUrl, containerFor,
 * showToast) defined in app.js.
 */

'use strict';

let currentlyPlaying = null;
let playlist = [];
let currentTrackIndex = -1;
let audioElement = null;
let playPromise = null;
let currentTrackInfo = null;
let lastTitle = '';
let audioCtx = null;
let analyser = null;
let sourceNode = null;
let freqData = null;
let barHeights = [];

function initializeMusicPlayer() {
    if (audioElement) return;
    audioElement = new Audio();
    audioElement.preload = 'none';
    audioElement.crossOrigin = 'anonymous';
    audioElement.addEventListener('ended', handleAudioEnded);
    audioElement.addEventListener('timeupdate', handleTimeUpdate);
    audioElement.addEventListener('loadedmetadata', () => {
        updateTimeLabels();
        paintWave(audioElement.duration ? audioElement.currentTime / audioElement.duration : 0);
    });
    audioElement.addEventListener('waiting', () => setPlayerLoading(true));
    audioElement.addEventListener('playing', () => setPlayerLoading(false));
    audioElement.addEventListener('canplay', () => setPlayerLoading(false));
    audioElement.addEventListener('error', handleAudioError);
    audioElement.addEventListener('play', syncPlayingUI);
    audioElement.addEventListener('pause', syncPausedUI);

    document.getElementById('playerPlayPause')?.addEventListener('click', toggleNowPlaying);
    document.getElementById('playerPrev')?.addEventListener('click', playPreviousTrack);
    document.getElementById('playerNext')?.addEventListener('click', playNextTrack);
    document.getElementById('playerClose')?.addEventListener('click', closePlayer);
    document.getElementById('playerDownload')?.addEventListener('click', downloadCurrent);

    const wave = document.getElementById('waveProgress');
    if (wave) {
        refreshWave('Odia DJ');
        drawWave();
        let scrubbing = false;
        wave.addEventListener('pointerdown', (event) => {
            scrubbing = true;
            wave.setPointerCapture?.(event.pointerId);
            seekFromPointer(event, wave);
        });
        wave.addEventListener('pointermove', (event) => {
            if (scrubbing) seekFromPointer(event, wave);
        });
        wave.addEventListener('pointerup', (event) => {
            scrubbing = false;
            wave.releasePointerCapture?.(event.pointerId);
        });
        wave.addEventListener('keydown', (event) => {
            if (!Number.isFinite(audioElement.duration) || audioElement.duration <= 0) return;
            if (event.key === 'ArrowRight') audioElement.currentTime = Math.min(audioElement.duration, audioElement.currentTime + 5);
            else if (event.key === 'ArrowLeft') audioElement.currentTime = Math.max(0, audioElement.currentTime - 5);
            else return;
            event.preventDefault();
            paintWave(audioElement.currentTime / audioElement.duration);
            updateTimeLabels();
        });
    }
    startBackgroundWave();
}

function seekFromPointer(event, wave) {
    if (!Number.isFinite(audioElement.duration) || audioElement.duration <= 0) return;
    const rect = wave.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audioElement.currentTime = ratio * audioElement.duration;
    paintWave(ratio);
    updateTimeLabels();
}

function proxyAudioUrl(url) {
    if (!url) return '';
    return `${API_BASE}/proxy-audio?url=${encodeURIComponent(url)}`;
}

function ensureAudioGraph() {
    if (audioCtx || !audioElement) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
        audioCtx = new AudioContextClass();
        sourceNode = audioCtx.createMediaElementSource(audioElement);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.72;
        freqData = new Uint8Array(analyser.frequencyBinCount);
        sourceNode.connect(analyser);
        analyser.connect(audioCtx.destination);
        audioCtx.resume?.();
    } catch (error) {
        console.error('Audio analyser unavailable:', error);
        audioCtx = null;
        analyser = null;
    }
}

function refreshWave(title) {
    let seed = 0;
    for (const char of String(title || '')) seed = (seed * 31 + char.charCodeAt(0)) % 997;
    barHeights = Array.from({ length: 48 }, (_, index) => 4 + ((seed * (index + 7) * 13) % 20));
    document.getElementById('waveProgress')?.setAttribute('aria-valuenow', '0');
}

function paintWave(progress) {
    const value = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
    document.getElementById('waveProgress')?.setAttribute('aria-valuenow', String(Math.round(value * 100)));
}

function drawWave() {
    const canvas = document.getElementById('waveCanvas');
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (analyser && freqData) analyser.getByteFrequencyData(freqData);
    const styles = getComputedStyle(document.documentElement);
    const primary = styles.getPropertyValue('--primary').trim() || '#f2a93b';
    const outline = styles.getPropertyValue('--outline').trim() || '#2a2622';
    const valid = Number.isFinite(audioElement.duration) && audioElement.duration > 0;
    const progress = valid ? audioElement.currentTime / audioElement.duration : 0;
    const count = 48;
    const gap = 2;
    const barWidth = Math.max(1, (rect.width - gap * (count - 1)) / count);

    for (let i = 0; i < count; i += 1) {
        let level;
        if (freqData && analyser) {
            const index = Math.min(freqData.length - 1, Math.floor((i / count) * Math.min(freqData.length, 180)));
            level = freqData[index] / 255;
        } else {
            level = (barHeights[i] || 8) / 24;
        }
        const barHeight = Math.max(2, level * rect.height * 0.92);
        const x = i * (barWidth + gap);
        const y = (rect.height - barHeight) / 2;
        ctx.fillStyle = i / count <= progress ? primary : outline;
        ctx.fillRect(x, y, barWidth, barHeight);
    }
    requestAnimationFrame(drawWave);
}

function setPlayerLoading(loading) {
    document.getElementById('playerPlayPause')?.classList.toggle('loading', loading);
}

// ---------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------
function handleTimeUpdate() {
    const valid = Number.isFinite(audioElement.duration) && audioElement.duration > 0;
    paintWave(valid ? audioElement.currentTime / audioElement.duration : 0);
    updateTimeLabels();
}

function updateTimeLabels() {
    const current = document.getElementById('playerCurrentTime');
    const duration = document.getElementById('playerDuration');
    if (current) current.textContent = formatTime(audioElement.currentTime);
    if (duration) duration.textContent = formatTime(audioElement.duration);
}

function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${secs}`;
}

// ---------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------
function togglePreview(trackId, url, trackName, siteName) {
    if (currentlyPlaying === trackId && isPlaying()) pauseAudio();
    else playAudio(trackId, url, trackName, siteName);
}

async function playAudio(trackId, url, trackName, siteName) {
    if (!trackId || !url) return;
    if (!audioElement) initializeMusicPlayer();

    if (currentlyPlaying && currentlyPlaying !== trackId) updateCardUI(currentlyPlaying, false);
    currentlyPlaying = trackId;
    currentTrackInfo = { title: trackName, site: siteName, url };
    ensureAudioGraph();
    updatePlayerBar(audioElement.paused, trackName, siteName);
    audioElement.pause();
    audioElement.src = proxyAudioUrl(url);
    audioElement.load();

    if (playPromise) {
        try {
            await playPromise;
        } catch (_) {
            // Ignore a rejected play from the previous track.
        }
    }

    setPlayerLoading(true);
    try {
        playPromise = audioElement.play();
        await playPromise;
        currentTrackIndex = playlist.findIndex((track) => parseTrackId(track.url) === trackId);
        syncPlayingUI();
        updatePlayerBar(true, trackName, siteName);
    } catch (error) {
        console.error('Error playing audio:', error);
        updateCardUI(trackId, false);
    } finally {
        setPlayerLoading(false);
        playPromise = null;
    }
}

function pauseAudio() {
    if (audioElement) audioElement.pause();
    updateCardUI(currentlyPlaying, false);
    updatePlayerBar(false);
}

async function toggleNowPlaying() {
    if (!currentlyPlaying || !audioElement) return;
    if (!audioElement.paused) {
        pauseAudio();
        return;
    }
    try {
        if (playPromise) {
            try {
                await playPromise;
            } catch (_) {
                // Ignore previous rejection.
            }
        }
        playPromise = audioElement.play();
        await playPromise;
    } catch (error) {
        console.error('Error resuming audio:', error);
    } finally {
        playPromise = null;
    }
}

function handleAudioError() {
    console.error('Audio source could not be played');
    updateCardUI(currentlyPlaying, false);
    updatePlayerBar(false);
    if (typeof showToast === 'function') showToast('Could not play this track');
}

function closePlayer() {
    if (audioElement) {
        audioElement.pause();
        audioElement.removeAttribute('src');
        audioElement.load();
    }
    updateCardUI(currentlyPlaying, false);
    document.body.classList.remove('is-playing');
    currentlyPlaying = null;
    currentTrackInfo = null;
    currentTrackIndex = -1;
    document.getElementById('playerBar')?.classList.add('hidden');
}

function downloadCurrent() {
    const url = currentTrackInfo?.url || audioElement?.src;
    if (!url) return;
    window.open(url, '_blank', 'noopener');
}

function syncPlayingUI() {
    document.body.classList.toggle('is-playing', Boolean(currentlyPlaying));
    if (currentlyPlaying) updateCardUI(currentlyPlaying, true);
    updatePlayerBar(true, currentTrackInfo?.title || '', currentTrackInfo?.site || '');
}

function syncPausedUI() {
    document.body.classList.remove('is-playing');
    if (currentlyPlaying) updateCardUI(currentlyPlaying, false);
    updatePlayerBar(false, currentTrackInfo?.title || '', currentTrackInfo?.site || '');
}

// ---------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------
function updateCardUI(trackId, playing) {
    if (!trackId) return;
    document.querySelectorAll('[data-action="play"], [data-action="ytplay"]').forEach((button) => {
        if (button.dataset.trackId !== String(trackId)) return;
        const icon = button.querySelector('i');
        const text = button.querySelector('span');
        if (icon) icon.className = `fa-solid fa-${playing ? 'pause' : 'play'}`;
        if (text) text.textContent = playing ? 'Pause' : 'Play';
        button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} track`);
    });
    document.getElementById(`card-${trackId}`)?.classList.toggle('playing', playing);
}

function updatePlayerBar(playing, title = '', site = '') {
    const bar = document.getElementById('playerBar');
    if (!bar) return;
    if (!currentlyPlaying) {
        bar.classList.add('hidden');
        return;
    }
    bar.classList.remove('hidden');

    const art = document.getElementById('playerArt');
    const label = document.getElementById('playerTitle');
    const sub = document.getElementById('playerSite');
    if (title && label && title !== lastTitle) {
        lastTitle = title;
        label.dataset.title = title;
        label.textContent = title;
        label.classList.remove('scrolling');
        requestAnimationFrame(() => {
            if (label.scrollWidth > label.clientWidth + 2) {
                const safe = escapeHtml(title);
                label.innerHTML = `<span class="marquee-track"><span>${safe}</span><span aria-hidden="true">${safe}</span></span>`;
                label.classList.add('scrolling');
            }
        });
        if (art) {
            art.style.background = containerFor(title);
            art.innerHTML = `<span style="font-family:var(--font-head);font-size:18px">${escapeHtml(title.charAt(0))}</span>`;
        }
        refreshWave(title);
        paintWave(0);
    }
    if (site && sub) sub.textContent = site;
    const icon = document.getElementById('playerIcon');
    if (icon) icon.className = `fa-solid fa-${playing ? 'pause' : 'play'}`;
}

// ---------------------------------------------------------------------
// Playlist
// ---------------------------------------------------------------------
function playPreviousTrack() {
    if (!playlist.length) return;
    currentTrackIndex = currentTrackIndex <= 0 ? playlist.length - 1 : currentTrackIndex - 1;
    playTrackByIndex(currentTrackIndex);
}

function playNextTrack() {
    if (!playlist.length) return;
    currentTrackIndex = currentTrackIndex >= playlist.length - 1 ? 0 : currentTrackIndex + 1;
    playTrackByIndex(currentTrackIndex);
}

async function playTrackByIndex(index) {
    const track = playlist[index];
    if (!track) return;
    const site = document.getElementById('siteSelector')?.value;
    currentTrackIndex = index;

    const trackId = parseTrackId(track.url);
    if (!trackId) return;
    const url = buildDownloadUrl(track, track.domain || site);
    if (!url) return;
    playAudio(trackId, url, getTrackTitle(track), site);
}

function setPlaylist(newPlaylist) {
    playlist = Array.isArray(newPlaylist) ? [...newPlaylist] : [];
    currentTrackIndex = currentlyPlaying
        ? playlist.findIndex((track) => parseTrackId(track.url) === currentlyPlaying)
        : -1;
}

function handleAudioEnded() {
    updateCardUI(currentlyPlaying, false);
    playNextTrack();
}

function isPlaying() {
    return Boolean(audioElement && !audioElement.paused);
}

// A quiet waveform in the page background. Audio is routed through the Worker
// with CORS headers, so a real AnalyserNode can drive the amplitude here.
function startBackgroundWave() {
    const canvas = document.getElementById('bgWave');
    if (!canvas || typeof canvas.getContext !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let ratio = 1;
    const resize = () => {
        ratio = window.devicePixelRatio || 1;
        canvas.width = Math.floor(window.innerWidth * ratio);
        canvas.height = Math.floor(window.innerHeight * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let phase = 0;
    const draw = () => {
        const width = canvas.width / ratio;
        const height = canvas.height / ratio;
        ctx.clearRect(0, 0, width, height);
        if (isPlaying()) {
            phase += 0.018;
            let energy = 0;
            if (analyser && freqData) {
                analyser.getByteFrequencyData(freqData);
                const count = Math.min(64, freqData.length);
                for (let i = 0; i < count; i += 1) energy += freqData[i];
                energy /= Math.max(1, count) * 255;
            }
            const amplitude = 0.6 + energy * 3.2;
            const colors = ['rgba(242,169,59,.5)', 'rgba(217,104,70,.35)', 'rgba(143,175,139,.25)'];
            for (let layer = 0; layer < 3; layer += 1) {
                ctx.beginPath();
                ctx.lineWidth = 1;
                ctx.strokeStyle = colors[layer];
                const base = height * (0.3 + layer * 0.17);
                for (let x = 0; x <= width; x += 10) {
                    const y = base
                        + Math.sin(x * 0.011 + phase * (1 + layer * 0.25)) * (16 + layer * 7) * amplitude
                        + Math.sin(x * 0.004 - phase * 0.6) * (9 - layer * 2) * amplitude;
                    if (x === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
        }
        requestAnimationFrame(draw);
    };
    draw();
}

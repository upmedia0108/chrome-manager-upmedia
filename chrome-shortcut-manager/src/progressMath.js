'use strict';

const DEFAULT_DURATION_MS = Object.freeze({
  install: 25000,
  reload: 18000,
  remove: 20000,
  'remove-dups': 25000,
});

function estimateEta({ action, doneDurationsMs, remaining, currentElapsedMs } = {}) {
  const completed = (Array.isArray(doneDurationsMs) ? doneDurationsMs : [])
    .map(Number)
    .filter(ms => Number.isFinite(ms) && ms >= 0);
  const left = Math.max(0, Math.floor(Number(remaining) || 0));
  const elapsed = Math.max(0, Number(currentElapsedMs) || 0);
  const isGuess = completed.length === 0;
  const perChromeMs = isGuess
    ? (DEFAULT_DURATION_MS[action] || DEFAULT_DURATION_MS.install)
    : completed.reduce((sum, ms) => sum + ms, 0) / completed.length;
  const etaMs = left === 0 ? 0 : Math.max(0, perChromeMs - elapsed) + Math.max(0, left - 1) * perChromeMs;
  return { etaMs: Math.round(etaMs), isGuess };
}

function formatDuration(ms) {
  const value = Math.max(0, Number(ms) || 0);
  if (value < 10000) return 'dưới 10 giây';
  const roundedSeconds = Math.ceil(value / 10000) * 10;
  const minutes = Math.floor(roundedSeconds / 60);
  const seconds = roundedSeconds % 60;
  if (!minutes) return `khoảng ${seconds} giây`;
  return `khoảng ${minutes} phút${seconds ? ` ${seconds} giây` : ''}`;
}

module.exports = { DEFAULT_DURATION_MS, estimateEta, formatDuration };

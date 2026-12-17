/**
 * LocalStorage persistence for attempt history and UI theme.
 */

const HISTORY_KEY = "nmt_physics_history_v1";
const THEME_KEY = "nmt_physics_theme_v1";
const MAX_HISTORY_ITEMS = 50;

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAttempt(attempt) {
  const items = loadHistory();
  items.unshift(attempt);
  const trimmed = items.slice(0, MAX_HISTORY_ITEMS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
  return trimmed;
}

export function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export function getNmtStats(history) {
  const nmtAttempts = history.filter((item) => item.type === "nmt");
  if (nmtAttempts.length === 0) {
    return { count: 0, best: null, average: null };
  }
  const scores = nmtAttempts.map((item) => Number(item.nmtScore) || 0);
  const best = Math.max(...scores);
  const average = Math.round(scores.reduce((acc, val) => acc + val, 0) / scores.length);
  return { count: nmtAttempts.length, best, average };
}

export function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

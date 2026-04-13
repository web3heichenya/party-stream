// Centralized constants shared between content/background/popup code.
// Keep this file dependency-free so it can be imported from any entrypoint.

export const PIP_WINDOW = {
  // Resize constraints (px)
  MIN_WIDTH: 260,
  MAX_WIDTH: 960,

  // Safety cap to avoid runaway UI.
  MAX_WINDOWS: 12,

  // Defaults
  DEFAULT_VOLUME: 100, // 0-100 (0 means muted)
} as const;

export const GRID_LAYOUT = {
  GAP: 12,
  MARGIN: 16,
} as const;

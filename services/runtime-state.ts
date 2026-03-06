import type { PipWindow } from '@/types';
import type { PendingCapture, RuntimeStateSnapshot } from '@/types/runtime';
import { RUNTIME_STATE_VERSION } from '@/types/runtime';

const RUNTIME_STATE_KEY = 'runtimeState';

function getRuntimeStorageArea() {
  if ('session' in browser.storage && browser.storage.session) {
    return browser.storage.session;
  }
  return browser.storage.local;
}

export function createEmptyRuntimeState(): RuntimeStateSnapshot {
  return {
    version: RUNTIME_STATE_VERSION,
    updatedAt: Date.now(),
    pendingCaptures: [],
    windows: [],
  };
}

function isValidPendingCapture(value: unknown): value is PendingCapture {
  if (!value || typeof value !== 'object') return false;
  const capture = value as PendingCapture;
  return (
    typeof capture.id === 'string' &&
    typeof capture.sourceTabId === 'number' &&
    !!capture.region &&
    typeof capture.region.x === 'number' &&
    typeof capture.region.y === 'number' &&
    typeof capture.region.width === 'number' &&
    typeof capture.region.height === 'number' &&
    !!capture.streamerInfo &&
    typeof capture.streamerInfo.roomUrl === 'string' &&
    typeof capture.createdAt === 'number'
  );
}

function isValidWindow(value: unknown): value is PipWindow {
  if (!value || typeof value !== 'object') return false;
  const win = value as PipWindow;
  return (
    typeof win.id === 'string' &&
    typeof win.captureId === 'string' &&
    typeof win.sourceTabId === 'number' &&
    typeof win.targetTabId === 'number' &&
    !!win.region &&
    !!win.position &&
    !!win.size &&
    typeof win.createdAt === 'number'
  );
}

function normalizeRuntimeState(raw: unknown): RuntimeStateSnapshot {
  if (!raw || typeof raw !== 'object') return createEmptyRuntimeState();

  const candidate = raw as Partial<RuntimeStateSnapshot>;
  return {
    version: RUNTIME_STATE_VERSION,
    updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : Date.now(),
    pendingCaptures: Array.isArray(candidate.pendingCaptures)
      ? candidate.pendingCaptures.filter(isValidPendingCapture)
      : [],
    windows: Array.isArray(candidate.windows) ? candidate.windows.filter(isValidWindow) : [],
  };
}

export async function loadRuntimeState(): Promise<RuntimeStateSnapshot> {
  try {
    const storageArea = getRuntimeStorageArea();
    const result = await storageArea.get(RUNTIME_STATE_KEY);
    return normalizeRuntimeState(result[RUNTIME_STATE_KEY]);
  } catch (error) {
    console.warn('[Party Stream] Failed to load runtime state:', error);
    return createEmptyRuntimeState();
  }
}

export async function saveRuntimeState(snapshot: RuntimeStateSnapshot): Promise<void> {
  const storageArea = getRuntimeStorageArea();
  const normalized = normalizeRuntimeState(snapshot);
  normalized.updatedAt = Date.now();
  await storageArea.set({ [RUNTIME_STATE_KEY]: normalized });
}

export async function clearRuntimeState(): Promise<void> {
  const storageArea = getRuntimeStorageArea();
  await storageArea.remove(RUNTIME_STATE_KEY);
}

export async function reconcileRuntimeState(
  snapshot: RuntimeStateSnapshot
): Promise<RuntimeStateSnapshot> {
  const normalized = normalizeRuntimeState(snapshot);
  const tabs = await browser.tabs.query({});
  const existingTabIds = new Set<number>(
    tabs.map((tab) => tab.id).filter((id): id is number => !!id)
  );

  normalized.pendingCaptures = normalized.pendingCaptures.filter((capture) =>
    existingTabIds.has(capture.sourceTabId)
  );

  normalized.windows = normalized.windows.filter(
    (win) => existingTabIds.has(win.sourceTabId) && existingTabIds.has(win.targetTabId)
  );

  return normalized;
}

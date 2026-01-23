/**
 * Scene Manager Service
 * Handles scene creation, serialization, and storage
 */
import type { Scene } from '@/types/scene';

/**
 * Generate unique scene ID
 */
export function generateSceneId(): string {
  return `scene-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Convert percentage position to pixels
 */
export function fromPercentagePosition(
  position: { x: string; y: string },
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number } {
  return {
    x: Math.round((parseFloat(position.x) / 100) * viewportWidth),
    y: Math.round((parseFloat(position.y) / 100) * viewportHeight),
  };
}

/**
 * Encode a scene to a shareable string (UTF-8 safe)
 */
export function encodeScene(scene: Scene): string {
  const jsonStr = JSON.stringify(scene);
  // UTF-8 safe base64 encoding
  const bytes = new TextEncoder().encode(jsonStr);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decode a scene from a shareable string (UTF-8 safe)
 */
export function decodeScene(data: string): Scene | null {
  try {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = JSON.parse(new TextDecoder().decode(bytes));
    if (decoded.version === 1 && decoded.id && decoded.sourceStreams) {
      return decoded as Scene;
    }
    return null;
  } catch {
    return null;
  }
}

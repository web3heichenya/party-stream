export type NativePipFailureReason = 'unsupported' | 'disabled' | 'not-found' | 'unknown';

export interface NativePipResult {
  success: boolean;
  reason?: NativePipFailureReason;
  error?: string;
}

export function isNativePictureInPictureSupported() {
  return (
    'pictureInPictureEnabled' in document &&
    document.pictureInPictureEnabled &&
    typeof HTMLVideoElement !== 'undefined' &&
    typeof HTMLVideoElement.prototype.requestPictureInPicture === 'function'
  );
}

export async function openNativePictureInPicture(
  video: HTMLVideoElement | null
): Promise<NativePipResult> {
  if (!video) {
    return { success: false, reason: 'not-found' };
  }

  if (!isNativePictureInPictureSupported()) {
    return { success: false, reason: 'unsupported' };
  }

  if (video.disablePictureInPicture) {
    return { success: false, reason: 'disabled' };
  }

  try {
    if (document.pictureInPictureElement === video) {
      return { success: true };
    }

    await video.requestPictureInPicture();
    return { success: true };
  } catch (error) {
    return {
      success: false,
      reason: 'unknown',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

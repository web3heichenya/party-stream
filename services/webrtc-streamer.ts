/**
 * WebRTC Streamer Service
 * Handle P2P video stream transmission
 */

// Signaling Message Interface
interface SignalMessage {
  type: 'SIGNAL_OFFER' | 'SIGNAL_ANSWER' | 'SIGNAL_CANDIDATE';
  payload: {
    targetTabId: number;
    sourceTabId?: number;
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
    streamId?: string;
  };
}

const CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

/**
 * Video Stream Sender
 */
export class StreamSender {
  private pc: RTCPeerConnection | null = null;
  private streamId: string;
  private targetTabId: number;
  private localStream: MediaStream | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;

  constructor(streamId: string, targetTabId: number) {
    this.streamId = streamId;
    this.targetTabId = targetTabId;
  }

  private closePeerConnection() {
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.pendingCandidates = [];
    this.remoteDescriptionSet = false;
  }

  private async initPeerConnectionWithStream(stream: MediaStream) {
    this.pc = new RTCPeerConnection(CONFIG);

    // Add tracks
    for (const track of stream.getTracks()) {
      const sender = this.pc?.addTrack(track, stream);

      // Force high-quality encoding
      if (sender && track.kind === 'video') {
        const params = sender.getParameters();
        if (!params.encodings) {
          params.encodings = [{}];
        }

        // Get configured bitrate or default to 20Mbps (Ultra)
        let maxBitrate = 5_000_000;
        try {
          const result = await browser.storage.local.get('videoBitrate');
          if (result && typeof result.videoBitrate === 'number') {
            maxBitrate = result.videoBitrate;
          }
        } catch (e) {
          console.warn('[WebrtcStreamer] Failed to load bitrate settings, using default.', e);
        }

        // Keep quiet by default; bitrate changes are not actionable for end users.

        // Set max bitrate
        params.encodings[0].maxBitrate = maxBitrate;
        // Try to disable automatic resolution degradation (although usually defaults to 1.0)
        params.encodings[0].scaleResolutionDownBy = 1.0;

        try {
          await sender.setParameters(params);
        } catch (e) {
          console.warn('[WebrtcStreamer] Failed to set encoding parameters:', e);
        }
      }
    }

    // ICE Candidate Handling
    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal('SIGNAL_CANDIDATE', {
          candidate: event.candidate.toJSON(),
        });
      }
    };
  }

  async start(stream: MediaStream) {
    this.localStream = stream;
    await this.initPeerConnectionWithStream(stream);

    const pc = this.pc;
    if (!pc) {
      console.warn('[WebrtcStreamer] Peer connection not initialized');
      return;
    }

    // Create Offer
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    // Send Offer
    this.sendSignal('SIGNAL_OFFER', {
      sdp: offer,
    });
  }

  /**
   * Refresh without re-capturing tracks: rebuild the PeerConnection and renegotiate
   * using the existing localStream tracks. This avoids calling video.captureStream() again.
   */
  async restartPeerConnection(): Promise<boolean> {
    if (!this.localStream) {
      console.warn('[WebrtcStreamer] No local stream to restart peer connection');
      return false;
    }
    this.closePeerConnection();
    await this.initPeerConnectionWithStream(this.localStream);

    const pc = this.pc;
    if (!pc) {
      console.warn('[WebrtcStreamer] Peer connection not initialized');
      return false;
    }

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal('SIGNAL_OFFER', { sdp: offer });
      return true;
    } catch (e) {
      console.warn('[WebrtcStreamer] Failed to restart peer connection:', e);
      return false;
    }
  }

  async handleAnswer(sdp: RTCSessionDescriptionInit) {
    if (this.pc) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      this.remoteDescriptionSet = true;
      // Process any pending candidates
      await this.processPendingCandidates();
    }
  }

  private async processPendingCandidates() {
    if (!this.pc) return;
    for (const candidate of this.pendingCandidates) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn('[WebrtcStreamer] Failed to add pending ICE candidate:', e);
      }
    }
    this.pendingCandidates = [];
  }

  async handleCandidate(candidate: RTCIceCandidateInit) {
    if (!this.pc) return;

    // Queue candidates if remote description is not yet set
    if (!this.remoteDescriptionSet) {
      this.pendingCandidates.push(candidate);
      return;
    }

    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (e) {
      console.warn('[WebrtcStreamer] Failed to add ICE candidate:', e);
    }
  }

  private sendSignal(
    type: SignalMessage['type'],
    data: Omit<SignalMessage['payload'], 'targetTabId' | 'streamId'>
  ) {
    const message: SignalMessage = {
      type,
      payload: {
        ...data,
        targetTabId: this.targetTabId,
        streamId: this.streamId,
      },
    };
    try {
      void browser.runtime.sendMessage(message).catch((e) => {
        console.warn('[WebrtcStreamer] Failed to send signal:', type, e);
      });
    } catch (e) {
      console.warn('[WebrtcStreamer] Failed to send signal (context invalidated?):', type, e);
    }
  }

  /**
   * Replace both video and audio tracks without rebuilding the WebRTC connection
   */
  async replaceTrack(
    newStream: MediaStream,
    opts?: { replaceAudio?: boolean; stopOldTracks?: boolean }
  ): Promise<boolean> {
    if (!this.pc) {
      console.warn('[WebrtcStreamer] No peer connection to replace track');
      return false;
    }

    const newVideoTrack = newStream.getVideoTracks()[0];
    const newAudioTrack = newStream.getAudioTracks()[0];
    const replaceAudio = opts?.replaceAudio ?? true;
    const stopOldTracks = opts?.stopOldTracks ?? true;

    // Intentionally quiet: this is called frequently on refresh and shouldn't spam user consoles.

    if (!newVideoTrack) {
      console.warn('[WebrtcStreamer] No video track in new stream');
      return false;
    }

    try {
      const videoSender = this.pc.getSenders().find((s) => s.track?.kind === 'video');
      const audioSender = this.pc.getSenders().find((s) => s.track?.kind === 'audio');

      const oldVideoTrack = videoSender?.track ?? null;
      const oldAudioTrack = audioSender?.track ?? null;

      // Replace video track
      if (videoSender) {
        await videoSender.replaceTrack(newVideoTrack);
        // ok
      } else {
        console.warn('[WebrtcStreamer] No video sender found');
      }

      // Replace audio track (optional). Some sites return a "live" audio track that is actually silent
      // when the source tab is muted/backgrounded, so allow callers to skip audio replacement.
      if (replaceAudio) {
        if (newAudioTrack) {
          if (audioSender) {
            await audioSender.replaceTrack(newAudioTrack);
            // ok
          } else {
            console.warn('[WebrtcStreamer] No audio sender found, audio may not work');
          }
        } else {
          // Important: Some platforms/browsers occasionally return a stream without audio on recapture.
          // In that case, keep the old audio track instead of stopping it (otherwise audio will go silent).
          console.warn(
            '[WebrtcStreamer] New stream has no audio track; keeping existing audio track'
          );
        }
      } else {
        // ok
        // Important: do NOT stop() the newly captured audio track here.
        // In Chrome, multiple captureStream() calls from the same media element can share an
        // underlying capture pipeline; stopping the "unused" audio track may silence the
        // previously-working audio track that we're intentionally keeping.
      }

      // Update local stream reference
      if (this.localStream) {
        // Only stop/remove tracks that we actually replaced.
        // If the new stream doesn't have audio, do NOT stop the old audio track.
        if (stopOldTracks && oldVideoTrack && oldVideoTrack !== newVideoTrack) {
          try {
            this.localStream.removeTrack(oldVideoTrack);
          } catch {
            // ignore
          }
          try {
            oldVideoTrack.stop();
          } catch {
            // ignore
          }
        }

        if (
          stopOldTracks &&
          replaceAudio &&
          newAudioTrack &&
          oldAudioTrack &&
          oldAudioTrack !== newAudioTrack
        ) {
          try {
            this.localStream.removeTrack(oldAudioTrack);
          } catch {
            // ignore
          }
          try {
            oldAudioTrack.stop();
          } catch {
            // ignore
          }
        }

        // Ensure localStream contains the active tracks
        if (!this.localStream.getVideoTracks().includes(newVideoTrack)) {
          this.localStream.addTrack(newVideoTrack);
        }
        if (
          replaceAudio &&
          newAudioTrack &&
          !this.localStream.getAudioTracks().includes(newAudioTrack)
        ) {
          this.localStream.addTrack(newAudioTrack);
        }
      }

      return true;
    } catch (e) {
      console.error('[WebrtcStreamer] Failed to replace track:', e);
      return false;
    }
  }

  stop() {
    if (this.localStream) {
      // Stop tracks to release capture resources (especially important if refresh skipped stopping old tracks).
      const tracks = this.localStream.getTracks();
      const uniq = new Set(tracks);
      uniq.forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }
    this.localStream = null;
    this.closePeerConnection();
  }
}

/**
 * Video Stream Receiver
 */
export class StreamReceiver {
  private pc: RTCPeerConnection | null = null;
  private streamId: string;
  private sourceTabId: number;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  public onTrack: ((stream: MediaStream) => void) | null = null;

  constructor(streamId: string, sourceTabId: number) {
    this.streamId = streamId;
    this.sourceTabId = sourceTabId;
  }

  async handleOffer(sdp: RTCSessionDescriptionInit) {
    // Allow renegotiation: close any prior connection for this receiver.
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.pendingCandidates = [];
    this.remoteDescriptionSet = false;

    this.pc = new RTCPeerConnection(CONFIG);

    this.pc.ontrack = (event) => {
      if (this.onTrack && event.streams[0]) {
        this.onTrack(event.streams[0]);
      }
    };

    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal('SIGNAL_CANDIDATE', {
          candidate: event.candidate.toJSON(),
        });
      }
    };

    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    this.remoteDescriptionSet = true;
    // Process any pending candidates
    await this.processPendingCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);

    this.sendSignal('SIGNAL_ANSWER', {
      sdp: answer,
    });
  }

  private async processPendingCandidates() {
    if (!this.pc) return;
    for (const candidate of this.pendingCandidates) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn('[WebrtcStreamer] Failed to add pending ICE candidate:', e);
      }
    }
    this.pendingCandidates = [];
  }

  async handleCandidate(candidate: RTCIceCandidateInit) {
    if (!this.pc) return;

    // Queue candidates if remote description is not yet set
    if (!this.remoteDescriptionSet) {
      this.pendingCandidates.push(candidate);
      return;
    }

    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (e) {
      console.warn('[WebrtcStreamer] Failed to add ICE candidate:', e);
    }
  }

  private sendSignal(
    type: SignalMessage['type'],
    data: Omit<SignalMessage['payload'], 'targetTabId' | 'streamId'>
  ) {
    const message: SignalMessage = {
      type,
      payload: {
        ...data,
        targetTabId: this.sourceTabId, // Send back to source
        streamId: this.streamId,
      },
    };
    try {
      void browser.runtime.sendMessage(message).catch((e) => {
        console.warn('[WebrtcStreamer] Failed to send signal:', type, e);
      });
    } catch (e) {
      console.warn('[WebrtcStreamer] Failed to send signal (context invalidated?):', type, e);
    }
  }

  stop() {
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }
}

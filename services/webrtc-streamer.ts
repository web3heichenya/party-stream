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

  constructor(streamId: string, targetTabId: number) {
    this.streamId = streamId;
    this.targetTabId = targetTabId;
  }

  async start(stream: MediaStream) {
    this.localStream = stream;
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
        let maxBitrate = 20_000_000;
        try {
          const result = await browser.storage.local.get('videoBitrate');
          if (result && typeof result.videoBitrate === 'number') {
            maxBitrate = result.videoBitrate;
          }
        } catch (e) {
          console.warn('[WebrtcStreamer] Failed to load bitrate settings, using default.', e);
        }

        console.log(`[WebrtcStreamer] Applying Max Bitrate: ${maxBitrate / 1_000_000} Mbps`);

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

    // Create Offer
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);

    // Send Offer
    this.sendSignal('SIGNAL_OFFER', {
      sdp: offer,
    });
  }

  async handleAnswer(sdp: RTCSessionDescriptionInit) {
    if (this.pc) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    }
  }

  async handleCandidate(candidate: RTCIceCandidateInit) {
    if (this.pc) {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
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
    browser.runtime.sendMessage(message);
  }

  /**
   * Replace the video track without rebuilding the WebRTC connection
   */
  async replaceTrack(newStream: MediaStream): Promise<boolean> {
    if (!this.pc) {
      console.warn('[WebrtcStreamer] No peer connection to replace track');
      return false;
    }

    const newTrack = newStream.getVideoTracks()[0];
    if (!newTrack) {
      console.warn('[WebrtcStreamer] No video track in new stream');
      return false;
    }

    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'video');
    if (!sender) {
      console.warn('[WebrtcStreamer] No video sender found');
      return false;
    }

    try {
      await sender.replaceTrack(newTrack);
      // Update local stream reference
      if (this.localStream) {
        const oldTrack = this.localStream.getVideoTracks()[0];
        if (oldTrack) {
          this.localStream.removeTrack(oldTrack);
          oldTrack.stop();
        }
        this.localStream.addTrack(newTrack);
      }
      console.log('[WebrtcStreamer] Track replaced successfully');
      return true;
    } catch (e) {
      console.error('[WebrtcStreamer] Failed to replace track:', e);
      return false;
    }
  }

  stop() {
    this.localStream = null;
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }
}

/**
 * Video Stream Receiver
 */
export class StreamReceiver {
  private pc: RTCPeerConnection | null = null;
  private streamId: string;
  private sourceTabId: number;
  public onTrack: ((stream: MediaStream) => void) | null = null;

  constructor(streamId: string, sourceTabId: number) {
    this.streamId = streamId;
    this.sourceTabId = sourceTabId;
  }

  async handleOffer(sdp: RTCSessionDescriptionInit) {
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
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);

    this.sendSignal('SIGNAL_ANSWER', {
      sdp: answer,
    });
  }

  async handleCandidate(candidate: RTCIceCandidateInit) {
    if (this.pc) {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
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
    browser.runtime.sendMessage(message);
  }

  stop() {
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }
}

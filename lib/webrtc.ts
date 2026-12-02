export type DescType = "offer" | "answer" | "ice";
export type PeerControl =
  | "video-request"
  | "video-accept"
  | "video-decline"
  | "video-end";

interface PeerCallbacks {
  onSignal: (type: DescType, payload: string) => void;
  onChat: (text: string) => void;
  onControl: (ctrl: PeerControl) => void;
  onRemoteStream: (stream: MediaStream | null) => void;
  onConnectionState: (state: RTCPeerConnectionState) => void;
  onChannelOpen: () => void;
}

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export class PeerSession {
  private pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;
  private readonly polite: boolean;
  private makingOffer = false;
  private ignoreOffer = false;
  private localStream: MediaStream | null = null;
  private closed = false;
  private readonly cb: PeerCallbacks;
  private pendingCandidates: RTCIceCandidateInit[] = [];

  constructor(initiator: boolean, cb: PeerCallbacks) {
    this.cb = cb;
    this.polite = !initiator;
    this.pc = new RTCPeerConnection(ICE_CONFIG);

    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate && !this.closed) {
        this.cb.onSignal("ice", JSON.stringify(candidate));
      }
    };

    this.pc.onnegotiationneeded = async () => {
      if (this.closed) return;

      try {
        this.makingOffer = true;
        await this.pc.setLocalDescription();

        if (this.closed) return;

        if (this.pc.localDescription) {
          this.cb.onSignal("offer", JSON.stringify(this.pc.localDescription));
        }
      } catch (error) {
        if (!this.closed) {
          console.error("[WebRTC] Offer creation failed:", error);
        }
      } finally {
        this.makingOffer = false;
      }
    };

    this.pc.ontrack = ({ streams }) => {
      if (!this.closed) {
        this.cb.onRemoteStream(streams[0] ?? null);
      }
    };

    this.pc.onconnectionstatechange = () => {
      if (!this.closed) {
        this.cb.onConnectionState(this.pc.connectionState);
      }
    };

    if (initiator) {
      this.dc = this.pc.createDataChannel("chat");
      this.wireDataChannel(this.dc);
    } else {
      this.pc.ondatachannel = (e) => {
        if (this.closed) {
          e.channel.close();
          return;
        }

        this.dc = e.channel;
        this.wireDataChannel(this.dc);
      };
    }
  }

  private wireDataChannel(dc: RTCDataChannel) {
    dc.onopen = () => {
      if (!this.closed) this.cb.onChannelOpen();
    };

    dc.onmessage = (e) => {
      if (this.closed) return;

      try {
        const msg = JSON.parse(e.data as string);

        if (msg.t === "msg" && typeof msg.text === "string") {
          this.cb.onChat(msg.text);
        } else if (msg.t === "ctrl" && typeof msg.ctrl === "string") {
          this.cb.onControl(msg.ctrl as PeerControl);
        }
      } catch {
        // Ignore malformed data channel messages.
      }
    };
  }

  async handleSignal(type: DescType, payload: string) {
    if (this.closed) return;

    const data = JSON.parse(payload);

    if (type === "ice") {
      if (!this.pc.remoteDescription) {
        this.pendingCandidates.push(data);
        return;
      }

      try {
        if (!this.closed) {
          await this.pc.addIceCandidate(data);
        }
      } catch (error) {
        if (!this.closed && !this.ignoreOffer) {
          console.warn("[WebRTC] ICE candidate rejected:", error);
        }
      }

      return;
    }

    const desc = data as RTCSessionDescriptionInit;

    const offerCollision =
      desc.type === "offer" &&
      (this.makingOffer || this.pc.signalingState !== "stable");

    this.ignoreOffer = !this.polite && offerCollision;

    if (this.ignoreOffer) return;

    await this.pc.setRemoteDescription(desc);

    if (this.closed) return;

    await this.flushPendingCandidates();

    if (this.closed) return;

    if (desc.type === "offer") {
      await this.pc.setLocalDescription();

      if (this.closed) return;

      if (this.pc.localDescription) {
        this.cb.onSignal("answer", JSON.stringify(this.pc.localDescription));
      }
    }
  }

  private async flushPendingCandidates() {
    if (this.closed || this.pendingCandidates.length === 0) return;

    const queued = this.pendingCandidates;
    this.pendingCandidates = [];

    for (const candidate of queued) {
      if (this.closed) return;

      try {
        await this.pc.addIceCandidate(candidate);
      } catch (error) {
        if (!this.closed && !this.ignoreOffer) {
          console.warn("[WebRTC] Queued ICE candidate rejected:", error);
        }
      }
    }
  }

  sendChat(text: string) {
    this.safeSend({ t: "msg", text });
  }

  sendControl(ctrl: PeerControl) {
    this.safeSend({ t: "ctrl", ctrl });
  }

  private safeSend(obj: unknown) {
    if (!this.closed && this.dc?.readyState === "open") {
      this.dc.send(JSON.stringify(obj));
    }
  }

  async startVideo(): Promise<MediaStream> {
    if (this.closed) {
      throw new Error("Peer session is closed.");
    }

    if (!this.localStream) {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });

      if (this.closed) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("Peer session closed while starting video.");
      }

      this.localStream = stream;

      for (const track of stream.getTracks()) {
        this.pc.addTrack(track, stream);
      }
    }

    return this.localStream;
  }

  stopVideo() {
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }

      for (const sender of this.pc.getSenders()) {
        if (sender.track) {
          try {
            this.pc.removeTrack(sender);
          } catch {
            // Peer connection may already be closed.
          }
        }
      }

      this.localStream = null;
    }
  }

  close() {
    if (this.closed) return;

    this.closed = true;
    this.pendingCandidates = [];

    this.stopVideo();

    this.pc.onicecandidate = null;
    this.pc.onnegotiationneeded = null;
    this.pc.ontrack = null;
    this.pc.onconnectionstatechange = null;
    this.pc.ondatachannel = null;

    if (this.dc) {
      this.dc.onopen = null;
      this.dc.onmessage = null;

      try {
        this.dc.close();
      } catch {
        // Already closed.
      }

      this.dc = null;
    }

    try {
      this.pc.close();
    } catch {
      // Already closed.
    }
  }
}

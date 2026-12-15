import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Square,
  Video,
  VideoOff,
} from 'lucide-react';
import { Room } from 'livekit-client';
import { apiRequest } from '../utils/api';
import { useSocket } from '../context/SocketContext';

export function LiveCameraBroadcaster({ show, onBroadcastStateChange }) {
  const { socket } = useSocket();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const lkRoomRef = useRef(null);
  const peersRef = useRef(new Map());

  const [facingMode, setFacingMode] = useState('user');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [isLive, setIsLive] = useState(show?.status === 'live');
  const [previewReady, setPreviewReady] = useState(false);
  const [usingVirtualCam, setUsingVirtualCam] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Tap Preview Camera to check video & mic');

  async function initCameraStream(mode = facingMode) {
    stopLocalMedia();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 720 }, height: { ideal: 1280 } },
        audio: true,
      });
      streamRef.current = stream;
      setUsingVirtualCam(false);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setPreviewReady(true);
      setStatusMsg(`Camera ready (${mode === 'user' ? 'Front' : 'Back'})`);
      return stream;
    } catch {
      // Virtual studio canvas stream fallback when hardware camera isn't attached
      const canvas = document.createElement('canvas');
      canvas.width = 540;
      canvas.height = 960;
      const ctx = canvas.getContext('2d');
      let tick = 0;
      const timer = setInterval(() => {
        tick += 0.05;
        const g = ctx.createLinearGradient(0, 0, 540, 960);
        g.addColorStop(0, '#FF2D78');
        g.addColorStop(1, '#111111');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 540, 960);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SHOPON LIVE STUDIO', 270, 440);
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(show?.title || 'Live Drop Camera', 270, 490);
        ctx.beginPath();
        ctx.arc(270 + Math.sin(tick) * 90, 600, 18, 0, Math.PI * 2);
        ctx.fill();
      }, 66);
      const vStream = canvas.captureStream(15);
      vStream._stopVirtual = () => clearInterval(timer);
      streamRef.current = vStream;
      setUsingVirtualCam(true);
      if (videoRef.current) {
        videoRef.current.srcObject = vStream;
      }
      setPreviewReady(true);
      setStatusMsg('Virtual Studio Camera active (no physical webcam detected)');
      return vStream;
    }
  }

  function stopLocalMedia() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      if (streamRef.current._stopVirtual) streamRef.current._stopVirtual();
      streamRef.current = null;
    }
  }

  useEffect(() => {
    initCameraStream('user');
    return () => {
      stopBroadcastCleanup();
      stopLocalMedia();
    };
  }, []);

  async function flipCamera() {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    const newStream = await initCameraStream(nextMode);
    // Replace video tracks in active peer connections if live
    const newVideoTrack = newStream?.getVideoTracks?.()[0];
    if (newVideoTrack) {
      for (const pc of peersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(newVideoTrack);
      }
    }
  }

  function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function toggleCam() {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  async function startBroadcast() {
    if (!show?.id) return;
    if (!streamRef.current) {
      await initCameraStream(facingMode);
    }
    try {
      await apiRequest(`/shows/${show.id}/status`, {
        method: 'PATCH',
        body: { status: 'live' },
      });

      const tokenRes = await apiRequest(`/shows/${show.id}/livekit-token`, {
        method: 'POST',
        body: { role: 'publisher' },
      });

      if (tokenRes.mode === 'livekit' && tokenRes.livekitUrl && tokenRes.token) {
        const room = new Room();
        await room.connect(tokenRes.livekitUrl, tokenRes.token);
        for (const track of streamRef.current.getTracks()) {
          await room.localParticipant.publishTrack(track);
        }
        lkRoomRef.current = room;
        setStatusMsg('LIVE via LiveKit WebRTC');
      } else if (socket) {
        socket.emit('show:join', { showId: show.id });
        socket.emit('rtc:broadcaster-ready', { showId: show.id });
        setStatusMsg('LIVE via WebRTC Camera Stream');
      }

      setIsLive(true);
      onBroadcastStateChange?.('live');
    } catch (err) {
      setStatusMsg(`Failed to start live: ${err.message}`);
    }
  }

  function stopBroadcastCleanup() {
    if (lkRoomRef.current) {
      lkRoomRef.current.disconnect();
      lkRoomRef.current = null;
    }
    for (const pc of peersRef.current.values()) {
      pc.close();
    }
    peersRef.current.clear();
    if (socket && show?.id) {
      socket.emit('rtc:broadcaster-stopped', { showId: show.id });
    }
  }

  async function stopBroadcast() {
    stopBroadcastCleanup();
    setIsLive(false);
    setStatusMsg('Broadcast stopped');
    if (show?.id) {
      await apiRequest(`/shows/${show.id}/status`, {
        method: 'PATCH',
        body: { status: 'ended' },
      }).catch(() => {});
      onBroadcastStateChange?.('ended');
    }
  }

  // Handle incoming viewers via WebRTC signaling fallback
  useEffect(() => {
    if (!socket || !isLive || !show?.id) return;

    const handleViewerJoined = async ({ viewerId }) => {
      if (!streamRef.current) return;
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      peersRef.current.set(viewerId, pc);

      streamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, streamRef.current);
      });

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit('rtc:ice-candidate', {
            targetId: viewerId,
            candidate: e.candidate,
            showId: show.id,
          });
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('rtc:offer', { targetId: viewerId, sdp: offer, showId: show.id });
    };

    const handleAnswer = async ({ fromId, sdp }) => {
      const pc = peersRef.current.get(fromId);
      if (pc && sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      }
    };

    const handleIce = async ({ fromId, candidate }) => {
      const pc = peersRef.current.get(fromId);
      if (pc && candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
    };

    socket.on('rtc:viewer-joined', handleViewerJoined);
    socket.on('rtc:answer', handleAnswer);
    socket.on('rtc:ice-candidate', handleIce);

    return () => {
      socket.off('rtc:viewer-joined', handleViewerJoined);
      socket.off('rtc:answer', handleAnswer);
      socket.off('rtc:ice-candidate', handleIce);
    };
  }, [socket, isLive, show?.id]);

  return (
    <div className="overflow-hidden rounded-3xl bg-zinc-950 text-white shadow-xl border border-zinc-800">
      <div className="relative aspect-[9/14] max-h-[520px] w-full bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${facingMode === 'user' && !usingVirtualCam ? 'scale-x-[-1]' : ''}`}
        />

        <div className="absolute left-3 right-3 top-3 flex items-center justify-between">
          <div className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-bold backdrop-blur">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isLive ? 'bg-[#FE2C55] animate-live-dot' : 'bg-zinc-400'
              }`}
            />
            {isLive ? 'LIVE BROADCASTING' : 'CAMERA PREVIEW'}
          </div>

          <button
            type="button"
            onClick={flipCamera}
            className="flex items-center gap-1 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold backdrop-blur hover:bg-black/80"
          >
            <RefreshCw size={14} /> Flip
          </button>
        </div>

        <div className="absolute bottom-3 left-3 right-3 flex flex-col gap-2">
          <p className="rounded-xl bg-black/55 px-3 py-1.5 text-center text-xs text-zinc-200 backdrop-blur">
            {statusMsg}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              aria-label="Toggle microphone"
              className={`flex h-11 w-11 items-center justify-center rounded-full ${
                micOn ? 'bg-white/20 text-white' : 'bg-[#FE2C55] text-white'
              } backdrop-blur`}
            >
              {micOn ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            <button
              type="button"
              onClick={toggleCam}
              aria-label="Toggle camera"
              className={`flex h-11 w-11 items-center justify-center rounded-full ${
                camOn ? 'bg-white/20 text-white' : 'bg-[#FE2C55] text-white'
              } backdrop-blur`}
            >
              {camOn ? <Video size={18} /> : <VideoOff size={18} />}
            </button>
            {!isLive ? (
              <button
                type="button"
                disabled={!previewReady}
                onClick={startBroadcast}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] px-5 py-3 text-sm font-extrabold text-white shadow-lg active:scale-95"
              >
                <Radio size={18} /> Start Live Broadcast
              </button>
            ) : (
              <button
                type="button"
                onClick={stopBroadcast}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-red-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg active:scale-95"
              >
                <Square size={16} fill="white" /> End Live Show
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  Gift,
  Heart,
  Radio,
  Send,
  ShoppingBag,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Room, RoomEvent } from 'livekit-client';
import { apiRequest, formatINR } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useCart } from '../context/CartContext';
import { SwipeToBid } from './SwipeToBid';

export function LiveStreamViewer({ showId, onClose, onRequireAuth }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { addToCart } = useCart();

  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const lkRoomRef = useRef(null);

  const [detail, setDetail] = useState(null);
  const [viewerCount, setViewerCount] = useState(1);
  const [hasLiveVideo, setHasLiveVideo] = useState(false);
  const [muted, setMuted] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([
    { id: 'welcome', sender: 'SHOPON Bot', message: 'Welcome! Swipe right on the slider to bid live.' },
  ]);
  const [hearts, setHearts] = useState([]);
  const [isFollowing, setIsFollowing] = useState(false);
  const [toast, setToast] = useState('');

  async function loadShow() {
    try {
      const data = await apiRequest(`/shows/${showId}`);
      setDetail(data);
      setViewerCount(data.show.viewer_count || 1);
      setIsFollowing(Boolean(data.isFollowing));
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadShow();
  }, [showId]);

  // Connect to LiveKit or WebRTC fallback stream
  useEffect(() => {
    let active = true;
    async function connectStream() {
      try {
        const tokenRes = await apiRequest(`/shows/${showId}/livekit-token`, {
          method: 'POST',
          body: { role: 'subscriber' },
        });
        if (!active) return;

        if (tokenRes.mode === 'livekit' && tokenRes.livekitUrl && tokenRes.token) {
          const room = new Room();
          room.on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === 'video' && remoteVideoRef.current) {
              track.attach(remoteVideoRef.current);
              setHasLiveVideo(true);
            }
          });
          await room.connect(tokenRes.livekitUrl, tokenRes.token);
          lkRoomRef.current = room;
        }
      } catch {
        // fallback handled by Socket.IO
      }
    }
    connectStream();

    return () => {
      active = false;
      if (lkRoomRef.current) lkRoomRef.current.disconnect();
      if (pcRef.current) pcRef.current.close();
    };
  }, [showId]);

  // Socket.IO room, auctions, chat & WebRTC signaling
  useEffect(() => {
    if (!socket || !showId) return;
    socket.emit('show:join', { showId });
    socket.emit('rtc:viewer-join', { showId });

    const onViewers = (payload) => {
      if (Number(payload.showId) === Number(showId)) {
        setViewerCount(payload.viewerCount);
      }
    };
    const onChat = (msg) => {
      if (Number(msg.showId) === Number(showId)) {
        setChatMessages((prev) => [...prev.slice(-30), msg]);
      }
    };
    const onLike = () => {
      const id = `${Date.now()}-${Math.random()}`;
      setHearts((prev) => [...prev.slice(-12), id]);
      setTimeout(() => {
        setHearts((prev) => prev.filter((h) => h !== id));
      }, 1100);
    };
    const onAuctionUpdate = ({ auction }) => {
      setDetail((prev) => {
        if (!prev) return prev;
        const nextAuctions = prev.auctions.map((a) => (a.id === auction.id ? auction : a));
        return { ...prev, auctions: nextAuctions };
      });
    };
    const onBroadcasterAvailable = () => {
      socket.emit('rtc:viewer-join', { showId });
    };
    const onOffer = async ({ fromId, sdp }) => {
      if (pcRef.current) pcRef.current.close();
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;
      pc.ontrack = (e) => {
        if (remoteVideoRef.current && e.streams[0]) {
          remoteVideoRef.current.srcObject = e.streams[0];
          setHasLiveVideo(true);
        }
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit('rtc:ice-candidate', { targetId: fromId, candidate: e.candidate, showId });
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('rtc:answer', { targetId: fromId, sdp: answer, showId });
    };
    const onIce = async ({ candidate }) => {
      if (pcRef.current && candidate) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
    };
    const onBroadcasterStopped = () => {
      setHasLiveVideo(false);
    };

    socket.on('show:viewers', onViewers);
    socket.on('show:chat', onChat);
    socket.on('show:like', onLike);
    socket.on('auction:updated', onAuctionUpdate);
    socket.on('auction:ended', onAuctionUpdate);
    socket.on('rtc:broadcaster-available', onBroadcasterAvailable);
    socket.on('rtc:offer', onOffer);
    socket.on('rtc:ice-candidate', onIce);
    socket.on('rtc:broadcaster-stopped', onBroadcasterStopped);

    return () => {
      socket.emit('show:leave', { showId });
      socket.off('show:viewers', onViewers);
      socket.off('show:chat', onChat);
      socket.off('show:like', onLike);
      socket.off('auction:updated', onAuctionUpdate);
      socket.off('auction:ended', onAuctionUpdate);
      socket.off('rtc:broadcaster-available', onBroadcasterAvailable);
      socket.off('rtc:offer', onOffer);
      socket.off('rtc:ice-candidate', onIce);
      socket.off('rtc:broadcaster-stopped', onBroadcasterStopped);
    };
  }, [socket, showId]);

  async function handleBid({ auctionId, amount, maxProxyAmount }) {
    return new Promise((resolve, reject) => {
      if (socket?.connected) {
        socket.emit('auction:bid', { auctionId, amount, maxProxyAmount }, (res) => {
          if (res?.ok) resolve(res);
          else reject(new Error(res?.error || 'Bid failed'));
        });
      } else {
        apiRequest(`/auctions/${auctionId}/bid`, {
          method: 'POST',
          body: { amount, max_proxy_amount: maxProxyAmount },
        })
          .then(resolve)
          .catch(reject);
      }
    });
  }

  function sendChat(e) {
    e.preventDefault();
    if (!chatInput.trim() || !socket) return;
    socket.emit('show:chat', { showId, message: chatInput.trim() });
    setChatInput('');
  }

  async function toggleFollow() {
    if (!user) return onRequireAuth?.();
    const res = await apiRequest(`/shows/follow/${detail.show.seller_id}`, { method: 'POST' });
    setIsFollowing(res.following);
  }

  async function enterGiveaway(giveawayId) {
    if (!user) return onRequireAuth?.();
    await apiRequest(`/community/giveaways/${giveawayId}/enter`, { method: 'POST' });
    setToast('Entered giveaway! Good luck 🎉');
    setTimeout(() => setToast(''), 2500);
    loadShow();
  }

  if (!detail) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black text-white">
        Loading live show...
      </div>
    );
  }

  const { show, auctions, products, giveaways } = detail;
  const activeAuction = auctions.find((a) => a.status === 'live') || auctions[0];
  const pinnedProduct = products.find((p) => p.id === show.pinned_product_id) || products[0];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white md:flex-row">
      {/* Main Video Stage */}
      <div className="relative flex-1 overflow-hidden bg-zinc-950">
        {hasLiveVideo ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted={muted}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="relative flex h-full w-full items-center justify-center bg-gradient-to-b from-zinc-900 via-[#1f0a17] to-black">
            <img
              src={show.thumbnail_url}
              alt={show.title}
              className="h-full w-full object-cover opacity-55"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/35 px-6 text-center">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FE2C55] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider">
                <Radio size={14} className="animate-pulse" />
                {show.status === 'live' ? 'Live Shopping Stage' : 'Upcoming Show Preview'}
              </div>
              <h2 className="text-2xl font-extrabold">{show.title}</h2>
              <p className="mt-1 max-w-md text-xs text-zinc-200">{show.description}</p>
            </div>
          </div>
        )}

        {/* Top Bar */}
        <div className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 backdrop-blur"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="flex items-center gap-2 rounded-full bg-black/55 py-1 pl-1.5 pr-3 backdrop-blur">
              <img
                src={show.seller_avatar}
                alt={show.seller_name}
                className="h-8 w-8 rounded-full object-cover"
              />
              <div>
                <p className="text-xs font-bold leading-tight">{show.shop_name || show.seller_name}</p>
                <p className="flex items-center gap-1 text-[10px] text-zinc-300">
                  <Eye size={10} /> {viewerCount} watching
                </p>
              </div>
              <button
                type="button"
                onClick={toggleFollow}
                className={`ml-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  isFollowing ? 'bg-white/20 text-white' : 'bg-[#FE2C55] text-white'
                }`}
              >
                {isFollowing ? <UserCheck size={12} /> : <UserPlus size={12} />}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 backdrop-blur"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        {/* Floating Hearts */}
        <div className="pointer-events-none absolute bottom-52 right-4 z-20 flex flex-col items-center">
          {hearts.map((id) => (
            <Heart
              key={id}
              size={24}
              fill="#FE2C55"
              color="#FE2C55"
              className="animate-float-heart absolute bottom-0"
            />
          ))}
        </div>

        {/* Giveaway pill */}
        {giveaways?.[0] && (
          <div className="absolute left-3 top-16 z-20 flex items-center gap-2 rounded-full bg-[#FF2D78] px-3 py-1.5 text-xs font-bold shadow-lg">
            <Gift size={14} />
            <span className="truncate max-w-[160px]">{giveaways[0].title}</span>
            <button
              type="button"
              onClick={() => enterGiveaway(giveaways[0].id)}
              className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#FF2D78]"
            >
              Enter Free
            </button>
          </div>
        )}

        {/* Mobile Overlay Bottom Controls (Chat + Swipe-to-Bid) */}
        <div className="absolute bottom-3 left-3 right-3 z-20 space-y-2 md:hidden">
          <div className="max-h-24 space-y-1 overflow-y-auto no-scrollbar">
            {chatMessages.slice(-4).map((m) => (
              <div
                key={m.id}
                className="w-fit max-w-[85%] rounded-xl bg-black/50 px-2.5 py-1 text-xs backdrop-blur-sm"
              >
                <span className="font-bold text-[#FF2D78]">{m.sender}: </span>
                <span>{m.message}</span>
              </div>
            ))}
          </div>

          {activeAuction && (
            <SwipeToBid
              compact
              auction={activeAuction}
              currentUser={user}
              onBid={handleBid}
              onRequireAuth={onRequireAuth}
            />
          )}

          <div className="flex items-center gap-2">
            <form onSubmit={sendChat} className="flex flex-1 items-center gap-2 rounded-full bg-black/60 px-3 py-2 backdrop-blur">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Say something in live chat..."
                className="w-full bg-transparent text-xs text-white outline-none placeholder:text-zinc-400"
              />
              <button type="submit" className="text-[#FE2C55]">
                <Send size={16} />
              </button>
            </form>
            {pinnedProduct && (
              <button
                type="button"
                onClick={async () => {
                  if (!user) return onRequireAuth?.();
                  await addToCart(pinnedProduct.id, 1);
                  setToast(`Added ${pinnedProduct.title} to cart!`);
                  setTimeout(() => setToast(''), 2000);
                }}
                className="flex items-center gap-1 rounded-full bg-white px-3 py-2 text-xs font-extrabold text-black"
              >
                <ShoppingBag size={14} /> {formatINR(pinnedProduct.price)}
              </button>
            )}
            <button
              type="button"
              onClick={() => socket?.emit('show:like', { showId })}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-[#FE2C55]"
            >
              <Heart size={18} fill="#FE2C55" />
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Right Interaction Panel */}
      <div className="hidden w-96 flex-col justify-between border-l border-zinc-800 bg-zinc-950 p-4 md:flex">
        <div className="space-y-3 overflow-y-auto pr-1">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-zinc-400">
            Live Auction & Chat
          </h3>

          {activeAuction && (
            <SwipeToBid
              compact
              auction={activeAuction}
              currentUser={user}
              onBid={handleBid}
              onRequireAuth={onRequireAuth}
            />
          )}

          {pinnedProduct && (
            <div className="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
              <img
                src={pinnedProduct.images?.[0]}
                alt={pinnedProduct.title}
                className="h-14 w-14 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">{pinnedProduct.title}</p>
                <p className="text-sm font-extrabold text-[#FF2D78]">
                  {formatINR(pinnedProduct.price)}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!user) return onRequireAuth?.();
                  await addToCart(pinnedProduct.id, 1);
                  setToast('Added to cart!');
                  setTimeout(() => setToast(''), 2000);
                }}
                className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-black"
              >
                Buy
              </button>
            </div>
          )}

          <div className="space-y-1.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 h-64 overflow-y-auto">
            {chatMessages.map((m) => (
              <div key={m.id} className="text-xs">
                <span className="font-bold text-[#FF2D78]">{m.sender}: </span>
                <span className="text-zinc-200">{m.message}</span>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={sendChat} className="mt-3 flex items-center gap-2">
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Chat live with seller..."
            className="flex-1 rounded-full border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs text-white outline-none focus:border-[#FF2D78]"
          />
          <button
            type="submit"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FE2C55] text-white"
          >
            <Send size={15} />
          </button>
          <button
            type="button"
            onClick={() => socket?.emit('show:like', { showId })}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-[#FE2C55]"
          >
            <Heart size={16} fill="#FE2C55" />
          </button>
        </form>
      </div>

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-xs font-bold text-black shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

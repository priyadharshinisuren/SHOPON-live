import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Flame, ShieldAlert, Sparkles, Timer, Zap } from 'lucide-react';
import { formatINR } from '../utils/api';

export function useCountdown(endsAt) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, new Date(endsAt).getTime() - Date.now())
  );

  useEffect(() => {
    const update = () => {
      setRemainingMs(Math.max(0, new Date(endsAt).getTime() - Date.now()));
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return {
    remainingMs,
    totalSec,
    formatted: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    isEndingSoon: totalSec > 0 && totalSec <= 10,
    isEnded: remainingMs <= 0,
  };
}

export function SwipeToBid({
  auction,
  currentUser,
  onBid,
  onRequireAuth,
  compact = false,
}) {
  const trackRef = useRef(null);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [proxyMax, setProxyMax] = useState('');
  const [showProxy, setShowProxy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const countdown = useCountdown(auction.ends_at);
  const minNextBid = auction.winner_id
    ? Number(auction.current_bid) + Number(auction.min_increment)
    : Math.max(Number(auction.starting_price), Number(auction.current_bid));

  const isWinning = currentUser && auction.winner_id === currentUser.id;
  const isEnded = auction.status !== 'live' || countdown.isEnded;

  async function submitBid(amount = minNextBid) {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (isEnded || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onBid({
        auctionId: auction.id,
        amount,
        maxProxyAmount: proxyMax ? Number(proxyMax) : null,
      });
      if (res?.extended) {
        setFeedback({ type: 'info', text: '+5s Anti-Snipe Extension!' });
      } else if (res?.autoBidTriggered) {
        setFeedback({ type: 'warn', text: 'Outbid by existing Proxy Max!' });
      } else {
        setFeedback({ type: 'ok', text: `Bid placed: ${formatINR(amount)}` });
      }
      setProxyMax('');
    } catch (err) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSubmitting(false);
      setDragX(0);
    }
  }

  function handlePointerDown(e) {
    if (isEnded || submitting) return;
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handlePointerMove(e) {
    if (!isDragging || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const maxTravel = Math.max(40, rect.width - 56);
    const next = Math.max(0, Math.min(maxTravel, e.clientX - rect.left - 24));
    setDragX(next);
  }

  function handlePointerUp() {
    if (!isDragging || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const maxTravel = Math.max(40, rect.width - 56);
    setIsDragging(false);
    if (dragX >= maxTravel * 0.72) {
      submitBid(minNextBid);
    } else {
      setDragX(0);
    }
  }

  return (
    <div
      className={`rounded-2xl border ${
        compact
          ? 'border-white/15 bg-black/75 backdrop-blur-md text-white p-3'
          : 'border-zinc-200 bg-white text-black p-4 shadow-sm'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {auction.mode === 'sudden_death' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FE2C55] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
              <Zap size={11} /> Sudden Death
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF2D78]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#FF2D78]">
              <Flame size={11} /> +5s Anti-Snipe
            </span>
          )}
          {isWinning && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
              <Sparkles size={10} /> You are Winning
            </span>
          )}
        </div>

        <div
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
            isEnded
              ? 'bg-zinc-500/20 text-zinc-400'
              : countdown.isEndingSoon
              ? 'bg-[#FE2C55] text-white animate-pulse'
              : compact
              ? 'bg-white/15 text-white'
              : 'bg-zinc-100 text-black'
          }`}
        >
          <Timer size={12} />
          {isEnded ? 'ENDED' : countdown.formatted}
        </div>
      </div>

      <div className="flex items-baseline justify-between mb-2.5">
        <div>
          <p className={`text-[11px] ${compact ? 'text-zinc-300' : 'text-zinc-500'}`}>
            {auction.winner_name ? `Top bidder: ${auction.winner_name}` : 'Opening bid'}
          </p>
          <p className="text-xl font-extrabold tracking-tight tabular-nums">
            {formatINR(auction.current_bid)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowProxy((v) => !v)}
          className={`text-xs font-semibold underline underline-offset-2 ${
            compact ? 'text-[#25F4EE]' : 'text-[#FE2C55]'
          }`}
        >
          {showProxy ? 'Hide Max Bid' : 'Set Proxy Max'}
        </button>
      </div>

      {showProxy && (
        <div className="mb-2.5 flex items-center gap-2">
          <input
            type="number"
            min={minNextBid}
            step={auction.min_increment}
            value={proxyMax}
            onChange={(e) => setProxyMax(e.target.value)}
            placeholder={`Max auto-bid (≥ ₹${minNextBid})`}
            className={`w-full rounded-xl border px-3 py-1.5 text-xs outline-none ${
              compact
                ? 'border-white/20 bg-white/10 text-white placeholder:text-zinc-400'
                : 'border-zinc-300 bg-zinc-50 text-black'
            }`}
          />
          <button
            type="button"
            disabled={isEnded || submitting}
            onClick={() => submitBid(minNextBid)}
            className="shrink-0 rounded-xl bg-[#FF2D78] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40"
          >
            Auto
          </button>
        </div>
      )}

      {/* Interactive Swipe-to-Bid Slider */}
      <div
        ref={trackRef}
        className={`relative h-12 w-full overflow-hidden rounded-full select-none ${
          isEnded
            ? 'bg-zinc-300/30 cursor-not-allowed'
            : 'bg-gradient-to-r from-[#FF2D78] via-[#FE2C55] to-[#FF2D78] cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="pointer-events-none flex h-full w-full items-center justify-center px-12 text-xs font-extrabold uppercase tracking-wide text-white">
          {isEnded
            ? 'Auction Closed'
            : submitting
            ? 'Placing Bid...'
            : `Swipe to Bid ${formatINR(minNextBid)}`}
        </div>

        {!isEnded && (
          <div
            role="slider"
            tabIndex={0}
            aria-label={`Swipe to bid ${formatINR(minNextBid)}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={dragX > 0 ? 50 : 0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={() => submitBid(minNextBid)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') submitBid(minNextBid);
            }}
            style={{ transform: `translateX(${dragX}px)` }}
            className={`absolute left-1 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#FE2C55] shadow-md ${
              isDragging ? '' : 'transition-transform duration-200'
            }`}
          >
            <ChevronRight size={20} strokeWidth={3} />
          </div>
        )}
      </div>

      {!isEnded && (
        <div className="mt-2 flex items-center justify-between text-[11px]">
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitBid(minNextBid)}
            className={`font-semibold ${compact ? 'text-zinc-300 hover:text-white' : 'text-zinc-600 hover:text-black'}`}
          >
            Quick tap: +{formatINR(auction.min_increment)}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitBid(minNextBid + Number(auction.min_increment) * 2)}
            className="font-bold text-[#FE2C55]"
          >
            Power Bid {formatINR(minNextBid + Number(auction.min_increment) * 2)}
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
            feedback.type === 'err'
              ? 'bg-red-500/15 text-red-500'
              : feedback.type === 'warn'
              ? 'bg-amber-500/15 text-amber-500'
              : 'bg-emerald-500/15 text-emerald-500'
          }`}
        >
          <ShieldAlert size={13} />
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

/**
 * Plays real uploaded MP4 files via HTTP 206 byte-range streaming (<video>),
 * and seamlessly animates seeded demo MP4 showcases via Canvas when no
 * external codec stream is present, with unified Play/Pause/Scrub/Mute UX.
 */
export function ProductVideoPlayer({
  videoUrl,
  posterUrl,
  title = 'SHOPON Showcase',
  category = 'Live Drop',
  autoPlay = true,
  className = '',
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const isSyntheticDemo = !videoUrl || videoUrl.includes('/api/media/sample/demo-');
  const [useCanvasFallback, setUseCanvasFallback] = useState(isSyntheticDemo);
  const [playing, setPlaying] = useState(autoPlay);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0); // 0..100
  const [duration, setDuration] = useState(12);

  useEffect(() => {
    setUseCanvasFallback(isSyntheticDemo);
    setProgress(0);
    setPlaying(autoPlay);
  }, [videoUrl, isSyntheticDemo, autoPlay]);

  // Real HTML5 MP4 video control
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || useCanvasFallback) return;
    vid.muted = muted;
    if (playing) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [playing, muted, useCanvasFallback]);

  // Animated Canvas demo loop for synthetic MP4 reels
  useEffect(() => {
    if (!useCanvasFallback) return;
    let rafId = null;
    let last = performance.now();

    const draw = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      if (playing) {
        setProgress((prev) => {
          const next = prev + (dt / duration) * 100;
          return next >= 100 ? 0 : next;
        });
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        const t = now * 0.0012;

        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#120813');
        grad.addColorStop(0.5, '#2b0920');
        grad.addColorStop(1, '#09090b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Moving TikTok-style ambient glow orbs
        ctx.fillStyle = 'rgba(255, 45, 120, 0.28)';
        ctx.beginPath();
        ctx.arc(
          w * (0.5 + 0.25 * Math.sin(t)),
          h * (0.38 + 0.08 * Math.cos(t * 1.3)),
          130,
          0,
          Math.PI * 2
        );
        ctx.fill();

        ctx.fillStyle = 'rgba(37, 244, 238, 0.16)';
        ctx.beginPath();
        ctx.arc(
          w * (0.5 - 0.22 * Math.cos(t * 0.9)),
          h * (0.56 + 0.07 * Math.sin(t)),
          110,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Center kinetic frame
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 2;
        ctx.strokeRect(26, 90, w - 52, h - 240);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [useCanvasFallback, playing, duration]);

  function togglePlay() {
    setPlaying((p) => !p);
  }

  function toggleMute(e) {
    e.stopPropagation();
    setMuted((m) => !m);
  }

  function handleScrub(e) {
    e.stopPropagation();
    const val = Number(e.target.value);
    setProgress(val);
    if (videoRef.current && !useCanvasFallback && videoRef.current.duration) {
      videoRef.current.currentTime = (val / 100) * videoRef.current.duration;
    }
  }

  return (
    <div
      onClick={togglePlay}
      className={`relative overflow-hidden bg-black select-none ${className}`}
    >
      {useCanvasFallback ? (
        <div className="relative h-full w-full">
          <canvas ref={canvasRef} width={360} height={640} className="h-full w-full object-cover" />
          {posterUrl && (
            <img
              src={posterUrl}
              alt={title}
              className={`pointer-events-none absolute inset-0 m-auto h-64 w-52 rounded-2xl object-cover shadow-2xl ring-2 ring-white/20 transition-transform duration-500 ${
                playing ? 'scale-105' : 'scale-100'
              }`}
            />
          )}
          <div className="pointer-events-none absolute left-4 top-20 rounded-full bg-black/50 px-3 py-1 text-[11px] font-bold text-[#FF2D78] backdrop-blur">
            MP4 DEMO • {category}
          </div>
        </div>
      ) : (
        <video
          ref={videoRef}
          src={videoUrl}
          poster={posterUrl}
          playsInline
          loop
          muted={muted}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 12)}
          onTimeUpdate={(e) => {
            const d = e.currentTarget.duration || 1;
            setProgress((e.currentTarget.currentTime / d) * 100);
          }}
          onError={() => setUseCanvasFallback(true)}
          className="h-full w-full object-cover"
        />
      )}

      {!playing && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
            <Play size={30} fill="white" />
          </div>
        </div>
      )}

      {/* Scrub & Mute bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-2 left-3 right-3 z-20 flex items-center gap-2 rounded-full bg-black/45 px-2.5 py-1 backdrop-blur-sm"
      >
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause' : 'Play'}
          className="text-white"
        >
          {playing ? <Pause size={15} /> : <Play size={15} fill="white" />}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={progress}
          onChange={handleScrub}
          aria-label="Scrub video"
          className="h-1 flex-1 cursor-pointer accent-[#FE2C55]"
        />
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Unmute' : 'Mute'}
          className="text-white"
        >
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  Check,
  Heart,
  MessageCircle,
  Plus,
  Search,
  Send,
  Share2,
  ShoppingBag,
  ShoppingCart,
  X,
} from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { ProductVideoPlayer } from '../components/ProductVideoPlayer';

export function ExplorePage({ onOpenCart, onSearchRedirect, onOpenProduct, onRequireAuth }) {
  const { user } = useAuth();
  const { cartCount } = useCart();

  const [feedTab, setFeedTab] = useState('for_you'); // 'following' | 'for_you'
  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCommentReel, setActiveCommentReel] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentInput, setCommentInput] = useState('');
  const [shareToast, setShareToast] = useState('');

  async function loadReels(tab = feedTab) {
    setLoading(true);
    try {
      const data = await apiRequest(`/reels?tab=${tab}`);
      setReels(data.reels || []);
    } catch {
      setReels([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReels(feedTab);
  }, [feedTab, user?.id]);

  async function toggleLike(reelId) {
    if (!user) return onRequireAuth?.();
    const res = await apiRequest(`/reels/${reelId}/like`, { method: 'POST' });
    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId ? { ...r, is_liked: res.liked, likes_count: res.likes_count } : r
      )
    );
  }

  async function toggleFollow(sellerId) {
    if (!user) return onRequireAuth?.();
    const res = await apiRequest(`/shows/follow/${sellerId}`, { method: 'POST' });
    setReels((prev) =>
      prev.map((r) => (r.seller_id === sellerId ? { ...r, is_following: res.following } : r))
    );
  }

  async function openComments(reel) {
    setActiveCommentReel(reel);
    const res = await apiRequest(`/reels/${reel.id}/comments`);
    setComments(res.comments || []);
  }

  async function postComment(e) {
    e.preventDefault();
    if (!user) return onRequireAuth?.();
    if (!commentInput.trim() || !activeCommentReel) return;
    const res = await apiRequest(`/reels/${activeCommentReel.id}/comments`, {
      method: 'POST',
      body: { body: commentInput.trim() },
    });
    setComments((prev) => [res.comment, ...prev]);
    setReels((prev) =>
      prev.map((r) =>
        r.id === activeCommentReel.id ? { ...r, comments_count: r.comments_count + 1 } : r
      )
    );
    setCommentInput('');
  }

  async function handleShare(reel) {
    const res = await apiRequest(`/reels/${reel.id}/share`, { method: 'POST' });
    setReels((prev) =>
      prev.map((r) => (r.id === reel.id ? { ...r, shares_count: res.shares_count } : r))
    );
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
    }
    setShareToast('Reel link copied to share!');
    setTimeout(() => setShareToast(''), 2000);
  }

  return (
    <div className="relative h-[calc(100dvh-64px)] w-full bg-black text-white overflow-hidden">
      {/* Top Floating Bar: Following | For You + Cart & Search */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-30 flex items-center justify-between px-4 pt-3 pb-6 bg-gradient-to-b from-black/75 to-transparent">
        <button
          type="button"
          onClick={onOpenCart}
          aria-label="Cart"
          className="pointer-events-auto relative flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur"
        >
          <ShoppingCart size={19} />
          {cartCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FE2C55] px-1 text-[10px] font-bold">
              {cartCount}
            </span>
          )}
        </button>

        <div className="pointer-events-auto flex items-center gap-4 text-sm font-bold">
          <button
            type="button"
            onClick={() => setFeedTab('following')}
            className={`relative pb-1 transition-opacity ${
              feedTab === 'following' ? 'text-white opacity-100' : 'text-zinc-400 opacity-80'
            }`}
          >
            Following
            {feedTab === 'following' && (
              <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-white" />
            )}
          </button>
          <span className="text-zinc-600">|</span>
          <button
            type="button"
            onClick={() => setFeedTab('for_you')}
            className={`relative pb-1 transition-opacity ${
              feedTab === 'for_you' ? 'text-white opacity-100' : 'text-zinc-400 opacity-80'
            }`}
          >
            For You
            {feedTab === 'for_you' && (
              <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-white" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onSearchRedirect}
          aria-label="Search"
          className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur"
        >
          <Search size={19} />
        </button>
      </div>

      {/* Vertical Swipeable Reel Feed */}
      {loading ? (
        <div className="flex h-full items-center justify-center text-sm text-zinc-400">
          Loading Explore reels...
        </div>
      ) : reels.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <p className="text-base font-bold">
            {feedTab === 'following'
              ? 'No reels from followed creators yet'
              : 'No reels available'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Switch to For You or follow creators to populate this feed.
          </p>
          <button
            type="button"
            onClick={() => setFeedTab('for_you')}
            className="mt-4 rounded-full bg-[#FE2C55] px-5 py-2 text-xs font-bold text-white"
          >
            Browse For You
          </button>
        </div>
      ) : (
        <div className="h-full w-full snap-y snap-mandatory overflow-y-scroll no-scrollbar">
          {reels.map((reel) => (
            <div
              key={reel.id}
              className="relative mx-auto flex h-[calc(100dvh-64px)] w-full max-w-md snap-start items-center justify-center bg-black md:border-x md:border-zinc-900"
            >
              <ProductVideoPlayer
                videoUrl={reel.video_url}
                posterUrl={reel.thumbnail_url}
                title={reel.product_title || reel.caption}
                category={reel.category}
                autoPlay
                className="h-full w-full"
              />

              {/* Right Side Action Stack: Avatar/Follow, Like, Comment, Share */}
              <div className="absolute bottom-24 right-3 z-20 flex flex-col items-center gap-5">
                <div className="relative">
                  <img
                    src={reel.seller_avatar}
                    alt={reel.seller_name}
                    className="h-11 w-11 rounded-full border-2 border-white object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => toggleFollow(reel.seller_id)}
                    aria-label="Follow creator"
                    className={`absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full ${
                      reel.is_following ? 'bg-emerald-500' : 'bg-[#FE2C55]'
                    } text-white shadow`}
                  >
                    {reel.is_following ? <Check size={12} /> : <Plus size={12} strokeWidth={3} />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => toggleLike(reel.id)}
                  className="flex flex-col items-center gap-1"
                >
                  <Heart
                    size={30}
                    fill={reel.is_liked ? '#FE2C55' : 'rgba(255,255,255,0.2)'}
                    color={reel.is_liked ? '#FE2C55' : '#FFFFFF'}
                  />
                  <span className="text-xs font-bold tabular-nums">{reel.likes_count}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openComments(reel)}
                  className="flex flex-col items-center gap-1"
                >
                  <MessageCircle size={29} fill="rgba(255,255,255,0.2)" />
                  <span className="text-xs font-bold tabular-nums">{reel.comments_count}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleShare(reel)}
                  className="flex flex-col items-center gap-1"
                >
                  <Share2 size={27} />
                  <span className="text-xs font-bold tabular-nums">{reel.shares_count}</span>
                </button>
              </div>

              {/* Bottom-Left Creator & Pinned Product Pill */}
              <div className="pointer-events-none absolute bottom-12 left-3 right-16 z-20 space-y-2">
                {reel.product_id && (
                  <button
                    type="button"
                    onClick={() => onOpenProduct(reel.product_id)}
                    className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-black/70 px-3 py-2 text-left backdrop-blur border border-white/15 hover:bg-black/90"
                  >
                    <ShoppingBag size={16} className="shrink-0 text-[#FF2D78]" />
                    <div className="min-w-0">
                      <p className="truncate max-w-[190px] text-xs font-bold text-white">
                        {reel.product_title}
                      </p>
                      <p className="text-[11px] font-extrabold text-[#25F4EE]">
                        {formatINR(reel.product_price)} • Tap to Shop / Bid
                      </p>
                    </div>
                  </button>
                )}

                <div>
                  <p className="text-sm font-extrabold">
                    @{reel.shop_name || reel.seller_name}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-zinc-200">{reel.caption}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comments Slide-Up Drawer */}
      {activeCommentReel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
          <div className="w-full max-w-md rounded-t-3xl bg-white p-4 text-black shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                Comments ({activeCommentReel.comments_count})
              </h3>
              <button
                type="button"
                onClick={() => setActiveCommentReel(null)}
                className="rounded-full p-1 hover:bg-zinc-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="max-h-64 space-y-3 overflow-y-auto py-1">
              {comments.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  Be the first to comment on this drop!
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5">
                    <img
                      src={c.user_avatar || '/api/media/sample/product-1.svg'}
                      alt={c.user_name}
                      className="h-8 w-8 rounded-full object-cover"
                    />
                    <div>
                      <p className="text-xs font-bold">{c.user_name}</p>
                      <p className="text-xs text-zinc-700">{c.body}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={postComment} className="mt-3 flex items-center gap-2 border-t pt-3">
              <input
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 rounded-full bg-zinc-100 px-3.5 py-2 text-xs outline-none"
              />
              <button
                type="submit"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FE2C55] text-white"
              >
                <Send size={15} />
              </button>
            </form>
          </div>
        </div>
      )}

      {shareToast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black shadow-lg">
          {shareToast}
        </div>
      )}
    </div>
  );
}

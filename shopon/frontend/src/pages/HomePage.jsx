import React, { useEffect, useState } from 'react';
import {
  Flame,
  Gift,
  Play,
  Radio,
  Search,
  ShoppingBag,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';
import { useCart } from '../context/CartContext';
import { useSocket } from '../context/SocketContext';

const CATEGORIES = [
  'All',
  'Sneakers',
  'Streetwear',
  'Electronics',
  'Collectibles',
  'Beauty',
  'Watches',
  'Gaming',
  'Vintage',
];

export function HomePage({
  onOpenShow,
  onOpenProduct,
  onOpenCart,
  onOpenCommunity,
  onOpenSellerStudio,
  initialQuery = '',
}) {
  const { cartCount } = useCart();
  const { socket } = useSocket();
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [products, setProducts] = useState([]);
  const [shows, setShows] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadHomeData(q = appliedQuery, cat = selectedCategory) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (cat && cat !== 'All') params.set('category', cat);
      const [prodRes, showRes] = await Promise.all([
        apiRequest(`/catalog/products?${params.toString()}`),
        apiRequest('/shows'),
      ]);
      setProducts(prodRes.products || []);
      setShows(showRes.shows || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHomeData(appliedQuery, selectedCategory);
  }, [appliedQuery, selectedCategory]);

  useEffect(() => {
    if (!socket) return;
    const onAuctionUpdate = ({ auction }) => {
      setProducts((prev) =>
        prev.map((p) =>
          p.active_auction?.id === auction.id ? { ...p, active_auction: auction } : p
        )
      );
    };
    socket.on('auction:updated', onAuctionUpdate);
    return () => socket.off('auction:updated', onAuctionUpdate);
  }, [socket]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  }

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-24">
      {/* White Top Strip with Pink SHOPON Branding + Red-Outlined Search Bar */}
      <header className="sticky top-0 z-30 bg-white px-4 pb-3 pt-3 shadow-sm">
        <div className="mx-auto max-w-5xl">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF2D78] to-[#FE2C55] text-sm font-black text-white shadow-sm">
                S
              </span>
              <span className="text-xl font-black tracking-tight text-[#FF2D78]">
                SHOPON
              </span>
              <span className="rounded-full bg-[#FF2D78]/10 px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#FF2D78]">
                Live Drops
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenCommunity}
                className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200"
              >
                <Trophy size={14} className="text-[#FF2D78]" />
                <span className="hidden sm:inline">Rewards</span>
              </button>
              <button
                type="button"
                onClick={onOpenSellerStudio}
                className="hidden sm:flex items-center gap-1 rounded-full bg-black px-3 py-1.5 text-xs font-bold text-white"
              >
                <Radio size={14} className="text-[#FF2D78]" /> Go Live
              </button>
              <button
                type="button"
                onClick={onOpenCart}
                aria-label="Open cart"
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100 text-black hover:bg-zinc-200"
              >
                <ShoppingBag size={18} />
                {cartCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FE2C55] px-1 text-[10px] font-bold text-white">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Red-outlined Search Bar with Red "Search" text */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2 rounded-full border-2 border-[#FE2C55] bg-white py-1 pl-3.5 pr-1.5"
          >
            <Search size={17} className="shrink-0 text-[#FE2C55]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (e.target.value === '') setAppliedQuery('');
              }}
              placeholder="Search sneakers, auctions, live shows..."
              className="w-full bg-transparent text-sm text-black outline-none placeholder:text-zinc-400"
            />
            <button
              type="submit"
              className="shrink-0 rounded-full px-3 py-1 text-xs font-extrabold text-[#FE2C55] hover:bg-[#FE2C55]/10"
            >
              Search
            </button>
          </form>

          {/* Category Pills */}
          <div className="mt-2.5 flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-black text-white'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-3 pt-4 sm:px-4">
        {/* Live & Upcoming Shows Strip */}
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-base font-extrabold text-black">
              <Radio size={17} className="text-[#FE2C55]" />
              Live & Upcoming Shows
            </h2>
            <button
              type="button"
              onClick={onOpenCommunity}
              className="flex items-center gap-1 text-xs font-bold text-[#FF2D78]"
            >
              <Gift size={13} /> Giveaways Active
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {shows.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpenShow(s.id)}
                className="group relative w-44 shrink-0 overflow-hidden rounded-2xl bg-black text-left shadow-sm transition-transform active:scale-95 sm:w-52"
              >
                <div className="relative h-56 w-full overflow-hidden">
                  <img
                    src={s.thumbnail_url}
                    alt={s.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    {s.status === 'live' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FE2C55] px-2 py-0.5 text-[10px] font-extrabold text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-white animate-live-dot" />
                        LIVE • {s.viewer_count}
                      </span>
                    ) : (
                      <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                        UPCOMING
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 text-white">
                    <p className="line-clamp-2 text-xs font-extrabold leading-snug">{s.title}</p>
                    <p className="mt-1 truncate text-[11px] text-zinc-300">
                      {s.shop_name || s.seller_name} • {s.category}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Instant Auctions & Challenges Promo Banner */}
        <section className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              const liveShow = shows.find((s) => s.status === 'live') || shows[0];
              if (liveShow) onOpenShow(liveShow.id);
            }}
            className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] p-3.5 text-left text-white shadow-sm active:scale-[0.98]"
          >
            <div>
              <p className="flex items-center gap-1 text-[11px] font-bold uppercase opacity-90">
                <Zap size={12} /> Instant Auctions
              </p>
              <p className="mt-0.5 text-sm font-extrabold">Swipe to Bid Live</p>
            </div>
            <Flame size={24} className="shrink-0 opacity-90" />
          </button>

          <button
            type="button"
            onClick={onOpenCommunity}
            className="flex items-center justify-between rounded-2xl bg-black p-3.5 text-left text-white shadow-sm active:scale-[0.98]"
          >
            <div>
              <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-[#FF2D78]">
                <Sparkles size={12} /> Creator Hub
              </p>
              <p className="mt-0.5 text-sm font-extrabold">Challenges & Coins</p>
            </div>
            <Trophy size={24} className="shrink-0 text-[#25F4EE]" />
          </button>
        </section>

        {/* Whatnot-Style Category Product Grid */}
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-black">
              {selectedCategory === 'All' ? 'Discover Drops' : `${selectedCategory} Drops`}
              <span className="ml-2 text-xs font-semibold text-zinc-500">
                ({products.length})
              </span>
            </h2>
            {appliedQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setAppliedQuery('');
                }}
                className="text-xs font-bold text-[#FE2C55]"
              >
                Clear "{appliedQuery}"
              </button>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="h-64 animate-pulse rounded-2xl bg-white" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl bg-white p-10 text-center">
              <p className="text-sm font-bold text-black">No matching drops found</p>
              <p className="mt-1 text-xs text-zinc-500">Try another keyword or category.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {products.map((p) => {
                const img = p.images?.[0] || '/api/media/sample/product-1.svg';
                const auction = p.active_auction;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenProduct(p.id)}
                    className="group flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-sm transition-all hover:shadow-md active:scale-[0.98]"
                  >
                    <div className="relative aspect-[4/5] w-full overflow-hidden bg-zinc-100">
                      <img
                        src={img}
                        alt={p.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {auction ? (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#FE2C55] px-2 py-0.5 text-[10px] font-extrabold text-white shadow">
                          <Flame size={10} />
                          {auction.mode === 'sudden_death' ? 'SUDDEN DEATH' : 'LIVE BID'}
                        </span>
                      ) : (
                        <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white">
                          {p.category}
                        </span>
                      )}

                      {p.video_url && (
                        <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur">
                          <Play size={12} fill="white" />
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <div>
                        <p className="line-clamp-2 text-xs font-bold leading-snug text-black">
                          {p.title}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-zinc-500">
                          {p.shop_name || p.seller_name}
                        </p>
                      </div>

                      <div className="mt-2 flex items-baseline justify-between gap-1">
                        {auction ? (
                          <div>
                            <span className="block text-[10px] font-bold uppercase text-[#FF2D78]">
                              Current Bid
                            </span>
                            <span className="text-sm font-extrabold text-black">
                              {formatINR(auction.current_bid)}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-extrabold text-black">
                              {formatINR(p.price)}
                            </span>
                            {p.original_price > p.price && (
                              <span className="text-[11px] text-zinc-400 line-through">
                                {formatINR(p.original_price)}
                              </span>
                            )}
                          </div>
                        )}
                        <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">
                          {p.condition}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

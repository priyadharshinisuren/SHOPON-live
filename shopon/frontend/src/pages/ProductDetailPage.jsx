import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle, Play, ShieldCheck, ShoppingBag, Zap } from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useSocket } from '../context/SocketContext';
import { SwipeToBid } from '../components/SwipeToBid';
import { ProductVideoPlayer } from '../components/ProductVideoPlayer';

export function ProductDetailPage({ productId, onBack, onOpenCart, onRequireAuth, onOpenOrders }) {
  const { user } = useAuth();
  const { addToCart } = useCart();
  const { socket } = useSocket();
  const [product, setProduct] = useState(null);
  const [showVideo, setShowVideo] = useState(false);
  const [toast, setToast] = useState('');

  async function loadProduct() {
    const res = await apiRequest(`/catalog/products/${productId}`);
    setProduct(res.product);
  }

  useEffect(() => {
    loadProduct();
  }, [productId]);

  useEffect(() => {
    if (!socket) return;
    const onAuctionUpdate = ({ auction }) => {
      setProduct((prev) =>
        prev?.active_auction?.id === auction.id ? { ...prev, active_auction: auction } : prev
      );
    };
    socket.on('auction:updated', onAuctionUpdate);
    socket.on('auction:ended', onAuctionUpdate);
    return () => {
      socket.off('auction:updated', onAuctionUpdate);
      socket.off('auction:ended', onAuctionUpdate);
    };
  }, [socket]);

  async function handleBid({ auctionId, amount, maxProxyAmount }) {
    return new Promise((resolve, reject) => {
      if (socket?.connected) {
        socket.emit('auction:bid', { auctionId, amount, maxProxyAmount }, (res) => {
          if (res?.ok) {
            loadProduct();
            resolve(res);
          } else {
            reject(new Error(res?.error || 'Bid failed'));
          }
        });
      } else {
        apiRequest(`/auctions/${auctionId}/bid`, {
          method: 'POST',
          body: { amount, max_proxy_amount: maxProxyAmount },
        })
          .then((r) => {
            loadProduct();
            resolve(r);
          })
          .catch(reject);
      }
    });
  }

  async function buyNow() {
    if (!user) return onRequireAuth();
    try {
      await apiRequest('/orders/checkout', {
        method: 'POST',
        body: {
          payment_method: 'Test Mode UPI',
          buy_now_item: { product_id: product.id, quantity: 1 },
        },
      });
      setToast('Instant order placed in Test Mode!');
      setTimeout(() => {
        setToast('');
        onOpenOrders('to_ship');
      }, 1200);
    } catch (err) {
      setToast(err.message);
      setTimeout(() => setToast(''), 2500);
    }
  }

  if (!product) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-sm text-zinc-500">
        Loading product...
      </div>
    );
  }

  const images = product.images?.length ? product.images : ['/api/media/sample/product-1.svg'];

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-28">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-white px-4 py-3 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"
        >
          <ArrowLeft size={18} />
        </button>
        <span className="text-sm font-extrabold text-[#FF2D78]">SHOPON</span>
        <button
          type="button"
          onClick={onOpenCart}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"
        >
          <ShoppingBag size={18} />
        </button>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-4">
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
          <div className="relative aspect-square max-h-[440px] w-full bg-black">
            {showVideo && product.video_url ? (
              <ProductVideoPlayer
                videoUrl={product.video_url}
                posterUrl={images[0]}
                title={product.title}
                category={product.category}
                autoPlay
                className="h-full w-full"
              />
            ) : (
              <img src={images[0]} alt={product.title} className="h-full w-full object-cover" />
            )}

            {product.video_url && (
              <button
                type="button"
                onClick={() => setShowVideo((v) => !v)}
                className="absolute bottom-3 right-3 z-30 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-extrabold text-white backdrop-blur"
              >
                <Play size={13} fill="white" />
                {showVideo ? 'View Photo' : 'Play MP4 Demo'}
              </button>
            )}
          </div>

          <div className="p-4">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#FF2D78]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#FF2D78]">
                {product.category}
              </span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold text-zinc-600">
                {product.condition}
              </span>
            </div>

            <h1 className="mt-2 text-xl font-extrabold text-black">{product.title}</h1>
            <p className="mt-1 text-xs text-zinc-600">{product.description}</p>

            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-black text-black">{formatINR(product.price)}</span>
              {product.original_price > product.price && (
                <span className="text-sm text-zinc-400 line-through">
                  {formatINR(product.original_price)}
                </span>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-zinc-50 p-3">
              <img
                src={product.seller_avatar || '/api/media/sample/product-1.svg'}
                alt={product.seller_name}
                className="h-9 w-9 rounded-full object-cover"
              />
              <div className="flex-1">
                <p className="flex items-center gap-1 text-xs font-extrabold">
                  {product.shop_name || product.seller_name}
                  {product.seller_verified && <ShieldCheck size={14} className="text-[#FF2D78]" />}
                </p>
                <p className="text-[11px] text-zinc-500">Verified SHOPON Creator Seller</p>
              </div>
            </div>
          </div>
        </div>

        {/* Live Swipe-to-Bid Auction Widget */}
        {product.active_auction && (
          <SwipeToBid
            auction={product.active_auction}
            currentUser={user}
            onBid={handleBid}
            onRequireAuth={onRequireAuth}
          />
        )}

        {/* Bid History */}
        {product.bids?.length > 0 && (
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-zinc-500">
              Recent Auction Bids
            </h3>
            <div className="space-y-2">
              {product.bids.map((b) => (
                <div key={b.id} className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-black">
                    {b.bidder_name} {b.is_auto_bid && <span className="text-[#FF2D78]">(Auto)</span>}
                  </span>
                  <span className="font-extrabold">{formatINR(b.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Buy Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-zinc-200 bg-white px-4 py-3 safe-bottom">
        <div className="mx-auto flex max-w-3xl gap-2.5">
          <button
            type="button"
            onClick={async () => {
              if (!user) return onRequireAuth();
              await addToCart(product.id, 1);
              setToast('Added to cart!');
              setTimeout(() => setToast(''), 1800);
            }}
            className="flex-1 rounded-full border-2 border-black py-3 text-xs font-extrabold text-black active:scale-95"
          >
            Add to Cart
          </button>
          <button
            type="button"
            onClick={buyNow}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] py-3 text-xs font-extrabold text-white shadow-md active:scale-95"
          >
            <Zap size={14} /> Instant Buy {formatINR(product.price)}
          </button>
        </div>
      </div>

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black px-4 py-2 text-xs font-bold text-white shadow-xl">
          <CheckCircle size={14} className="text-[#25F4EE]" /> {toast}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Flame,
  Gift,
  Package,
  Plus,
  Radio,
  Truck,
  Upload,
} from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { LiveCameraBroadcaster } from '../components/LiveCameraBroadcaster';

export function SellerStudioPage({ onBack, onRequireAuth }) {
  const { user } = useAuth();
  const [tab, setTab] = useState('golive'); // golive | products | auctions | orders
  const [myProducts, setMyProducts] = useState([]);
  const [myShows, setMyShows] = useState([]);
  const [myOrders, setMyOrders] = useState([]);
  const [activeBroadcastShow, setActiveBroadcastShow] = useState(null);

  // New product form + multipart upload
  const [prodForm, setProdForm] = useState({
    title: '',
    category: 'Sneakers',
    price: '',
    original_price: '',
    stock: '1',
    condition: 'New',
    description: '',
  });
  const [imageFiles, setImageFiles] = useState([]);
  const [videoFile, setVideoFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  // New show form
  const [showForm, setShowForm] = useState({
    title: 'Live Drop Camera Show 🔥',
    category: 'Sneakers',
    description: 'Real-time camera unboxing & instant swipe-to-bid drops!',
    pinned_product_id: '',
  });

  // New auction form
  const [auctionForm, setAuctionForm] = useState({
    product_id: '',
    show_id: '',
    starting_price: '999',
    min_increment: '100',
    duration_seconds: '180',
    mode: 'standard',
  });

  // New giveaway form
  const [giveawayTitle, setGiveawayTitle] = useState('');
  const [toast, setToast] = useState('');

  const isSellerOrAdmin = user && (user.role === 'seller' || user.role === 'admin');

  async function loadStudio() {
    if (!isSellerOrAdmin) return;
    try {
      const [pRes, sRes, oRes] = await Promise.all([
        apiRequest(`/catalog/products?seller_id=${user.id}`),
        apiRequest('/shows'),
        apiRequest('/orders/seller'),
      ]);
      const prods = pRes.products || [];
      setMyProducts(prods);
      const mineShows = (sRes.shows || []).filter((s) => s.seller_id === user.id);
      setMyShows(mineShows);
      setMyOrders(oRes.orders || []);
      if (!activeBroadcastShow && mineShows[0]) setActiveBroadcastShow(mineShows[0]);
      if (prods[0] && !auctionForm.product_id) {
        setAuctionForm((f) => ({ ...f, product_id: String(prods[0].id) }));
        setShowForm((f) => ({ ...f, pinned_product_id: String(prods[0].id) }));
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadStudio();
  }, [user?.id]);

  function notify(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  }

  async function createShowAndGoLive(e) {
    e.preventDefault();
    const res = await apiRequest('/shows', {
      method: 'POST',
      body: { ...showForm, status: 'live' },
    });
    setActiveBroadcastShow(res.show);
    await loadStudio();
    notify('Show created! Tap Start Live Broadcast on your camera preview.');
  }

  async function handleProductSubmit(e) {
    e.preventDefault();
    setUploading(true);
    try {
      let images = [];
      let video_url = '';
      if (imageFiles.length > 0 || videoFile) {
        const fd = new FormData();
        for (const f of imageFiles) fd.append('images', f);
        if (videoFile) fd.append('video', videoFile);
        const up = await apiRequest('/media/upload', { method: 'POST', body: fd });
        images = up.images || [];
        video_url = up.videoUrl || '';
      }
      const created = await apiRequest('/catalog/products', {
        method: 'POST',
        body: { ...prodForm, images, video_url },
      });
      if (video_url) {
        await apiRequest('/reels', {
          method: 'POST',
          body: {
            product_id: created.product.id,
            caption: `${prodForm.title} — Uploaded MP4 Showcase! #SHOPON`,
            video_url,
            thumbnail_url: images[0] || '/api/media/sample/product-1.svg',
            category: prodForm.category,
          },
        });
      }
      setProdForm({
        title: '',
        category: 'Sneakers',
        price: '',
        original_price: '',
        stock: '1',
        condition: 'New',
        description: '',
      });
      setImageFiles([]);
      setVideoFile(null);
      await loadStudio();
      notify('Product & MP4 showcase published!');
    } catch (err) {
      notify(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function launchAuction(e) {
    e.preventDefault();
    await apiRequest('/auctions', { method: 'POST', body: auctionForm });
    notify('Live auction launched!');
    await loadStudio();
  }

  async function launchGiveaway(e) {
    e.preventDefault();
    if (!giveawayTitle.trim()) return;
    await apiRequest('/community/giveaways', {
      method: 'POST',
      body: {
        title: giveawayTitle.trim(),
        prize_description: 'Instant seller giveaway drop!',
        show_id: activeBroadcastShow?.id || null,
      },
    });
    setGiveawayTitle('');
    notify('Giveaway launched!');
  }

  async function shipOrder(orderId) {
    await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: { status: 'to_receive', tracking_number: `SHP${Date.now().toString().slice(-6)}` },
    });
    await loadStudio();
    notify('Order marked Shipped!');
  }

  if (!user || !isSellerOrAdmin) {
    return (
      <div className="min-h-screen bg-[#F4F4F5] p-4">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="mx-auto max-w-md rounded-3xl bg-white p-6 text-center shadow-sm">
          <Camera size={34} className="mx-auto mb-3 text-[#FF2D78]" />
          <h2 className="text-lg font-extrabold text-black">Seller Studio & Go Live</h2>
          <p className="mt-1 text-xs text-zinc-600">
            Sign in with a Seller account (or use the 1-click Seller demo login) to stream live
            camera shows, upload MP4 product reels, and run instant auctions.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-4 rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] px-6 py-2.5 text-xs font-extrabold text-white"
          >
            Sign In as Seller
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-24">
      <header className="sticky top-0 z-20 bg-white px-4 pt-3 pb-2 shadow-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="text-center">
            <h1 className="text-base font-extrabold text-black">Seller Studio</h1>
            <p className="text-[11px] font-bold text-[#FF2D78]">{user.shop_name || user.name}</p>
          </div>
          <span className="w-9" />
        </div>

        <div className="mx-auto mt-3 flex max-w-4xl gap-2 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: 'golive', label: 'Go Live with Camera', Icon: Radio },
            { id: 'products', label: 'Upload Product & MP4', Icon: Upload },
            { id: 'auctions', label: 'Auctions & Giveaways', Icon: Flame },
            { id: 'orders', label: `Fulfill (${myOrders.length})`, Icon: Truck },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                tab === id ? 'bg-black text-white' : 'bg-zinc-100 text-zinc-700'
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 pt-4">
        {tab === 'golive' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              {activeBroadcastShow ? (
                <LiveCameraBroadcaster
                  show={activeBroadcastShow}
                  onBroadcastStateChange={() => loadStudio()}
                />
              ) : (
                <div className="rounded-3xl bg-black p-8 text-center text-white">
                  Create a show on the right to preview camera & go live!
                </div>
              )}
            </div>

            <div className="space-y-4">
              <form
                onSubmit={createShowAndGoLive}
                className="space-y-3 rounded-2xl bg-white p-4 shadow-sm"
              >
                <h2 className="text-sm font-extrabold text-black">Create / Switch Live Show</h2>
                <input
                  required
                  value={showForm.title}
                  onChange={(e) => setShowForm({ ...showForm, title: e.target.value })}
                  placeholder="Show Title"
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={showForm.category}
                    onChange={(e) => setShowForm({ ...showForm, category: e.target.value })}
                    className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                  >
                    {['Sneakers', 'Streetwear', 'Electronics', 'Collectibles', 'Beauty', 'Watches', 'Gaming', 'Vintage'].map(
                      (c) => (
                        <option key={c}>{c}</option>
                      )
                    )}
                  </select>
                  <select
                    value={showForm.pinned_product_id}
                    onChange={(e) => setShowForm({ ...showForm, pinned_product_id: e.target.value })}
                    className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                  >
                    <option value="">Pin a product...</option>
                    {myProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-full bg-black py-2.5 text-xs font-extrabold text-white"
                >
                  Create & Load Show in Camera Studio
                </button>
              </form>

              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <h3 className="mb-2 text-xs font-extrabold uppercase text-zinc-500">Your Shows</h3>
                <div className="space-y-2">
                  {myShows.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveBroadcastShow(s)}
                      className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left text-xs ${
                        activeBroadcastShow?.id === s.id ? 'border-[#FE2C55] bg-[#FE2C55]/5' : 'border-zinc-200'
                      }`}
                    >
                      <span className="font-bold">{s.title}</span>
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold uppercase">
                        {s.status}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'products' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <form onSubmit={handleProductSubmit} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="text-sm font-extrabold text-black">
                Add Product + Image Gallery + MP4 Video
              </h2>
              <input
                required
                value={prodForm.title}
                onChange={(e) => setProdForm({ ...prodForm, title: e.target.value })}
                placeholder="Product Title"
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={prodForm.category}
                  onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                >
                  {['Sneakers', 'Streetwear', 'Electronics', 'Collectibles', 'Beauty', 'Watches', 'Gaming', 'Vintage'].map(
                    (c) => (
                      <option key={c}>{c}</option>
                    )
                  )}
                </select>
                <input
                  value={prodForm.condition}
                  onChange={(e) => setProdForm({ ...prodForm, condition: e.target.value })}
                  placeholder="Condition (e.g. Deadstock)"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  type="number"
                  value={prodForm.price}
                  onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
                  placeholder="Price ₹"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  value={prodForm.original_price}
                  onChange={(e) => setProdForm({ ...prodForm, original_price: e.target.value })}
                  placeholder="MRP ₹"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  value={prodForm.stock}
                  onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })}
                  placeholder="Stock"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={2}
                value={prodForm.description}
                onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
                placeholder="Description..."
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block rounded-xl border border-dashed border-zinc-300 p-2.5 text-center text-xs cursor-pointer hover:border-black">
                  <span className="font-bold text-black block">Gallery Images</span>
                  <span className="text-[11px] text-zinc-500">
                    {imageFiles.length ? `${imageFiles.length} selected` : 'Select PNG/JPG'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => setImageFiles(Array.from(e.target.files || []))}
                  />
                </label>
                <label className="block rounded-xl border border-dashed border-[#FE2C55] p-2.5 text-center text-xs cursor-pointer hover:bg-[#FE2C55]/5">
                  <span className="font-bold text-[#FE2C55] block">Showcase MP4 Video</span>
                  <span className="text-[11px] text-zinc-500">
                    {videoFile ? videoFile.name : 'Upload MP4 (206 Stream)'}
                  </span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={uploading}
                className="w-full rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] py-2.5 text-xs font-extrabold text-white"
              >
                {uploading ? 'Uploading Media...' : 'Publish Product & Reel'}
              </button>
            </form>

            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-extrabold">Your Catalog ({myProducts.length})</h3>
              <div className="max-h-96 space-y-2 overflow-y-auto">
                {myProducts.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl border border-zinc-100 p-2">
                    <img
                      src={p.images?.[0] || '/api/media/sample/product-1.svg'}
                      alt={p.title}
                      className="h-12 w-12 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold">{p.title}</p>
                      <p className="text-[11px] text-zinc-500">
                        {formatINR(p.price)} • Stock {p.stock}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'auctions' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <form onSubmit={launchAuction} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold">
                <Flame size={16} className="text-[#FE2C55]" /> Launch Real-Time Auction
              </h2>
              <select
                required
                value={auctionForm.product_id}
                onChange={(e) => setAuctionForm({ ...auctionForm, product_id: e.target.value })}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                {myProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({formatINR(p.price)})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={auctionForm.starting_price}
                  onChange={(e) => setAuctionForm({ ...auctionForm, starting_price: e.target.value })}
                  placeholder="Start ₹"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  value={auctionForm.min_increment}
                  onChange={(e) => setAuctionForm({ ...auctionForm, min_increment: e.target.value })}
                  placeholder="Step ₹"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  value={auctionForm.duration_seconds}
                  onChange={(e) =>
                    setAuctionForm({ ...auctionForm, duration_seconds: e.target.value })
                  }
                  placeholder="Sec"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <select
                value={auctionForm.mode}
                onChange={(e) => setAuctionForm({ ...auctionForm, mode: e.target.value })}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                <option value="standard">Standard (+5s Anti-Sniping)</option>
                <option value="sudden_death">Sudden Death (Zero Extension)</option>
              </select>
              <button
                type="submit"
                className="w-full rounded-full bg-[#FE2C55] py-2.5 text-xs font-extrabold text-white"
              >
                Start Auction Timer
              </button>
            </form>

            <form onSubmit={launchGiveaway} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold">
                <Gift size={16} className="text-[#FF2D78]" /> Launch Free Giveaway
              </h2>
              <input
                required
                value={giveawayTitle}
                onChange={(e) => setGiveawayTitle(e.target.value)}
                placeholder="e.g. Free Mystery Sneaker Box Giveaway!"
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-1 rounded-full bg-black py-2.5 text-xs font-extrabold text-white"
              >
                <Plus size={14} /> Create Giveaway
              </button>
            </form>
          </div>
        )}

        {tab === 'orders' && (
          <div className="space-y-2.5">
            {myOrders.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-xs text-zinc-500">
                <Package size={24} className="mx-auto mb-2 text-zinc-400" />
                No incoming seller orders yet.
              </div>
            ) : (
              myOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm">
                  <div>
                    <p className="text-xs font-extrabold">{o.order_number}</p>
                    <p className="text-[11px] text-zinc-500">
                      Buyer: {o.buyer_name} • {formatINR(o.total_amount)} •{' '}
                      <span className="font-bold uppercase text-[#FF2D78]">{o.status}</span>
                    </p>
                  </div>
                  {o.status === 'to_ship' && (
                    <button
                      type="button"
                      onClick={() => shipOrder(o.id)}
                      className="rounded-full bg-black px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      Mark Shipped
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-black px-4 py-2 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

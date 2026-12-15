import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Gavel,
  Package,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';

export function AdminDashboardPage({ onBack }) {
  const [tab, setTab] = useState('users'); // users | products | shows | auctions | orders
  const [metrics, setMetrics] = useState(null);
  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [shows, setShows] = useState([]);
  const [auctions, setAuctions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');

  async function loadAdmin() {
    try {
      const [ov, u, p, s, a, o] = await Promise.all([
        apiRequest('/admin/overview'),
        apiRequest('/admin/users'),
        apiRequest('/admin/products'),
        apiRequest('/admin/shows'),
        apiRequest('/admin/auctions'),
        apiRequest('/admin/orders'),
      ]);
      setMetrics(ov.metrics);
      setUsers(u.users || []);
      setProducts(p.products || []);
      setShows(s.shows || []);
      setAuctions(a.auctions || []);
      setOrders(o.orders || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAdmin();
  }, []);

  async function toggleUserActive(u) {
    await apiRequest(`/admin/users/${u.id}`, {
      method: 'PATCH',
      body: { is_active: !u.is_active },
    });
    loadAdmin();
  }

  async function verifySeller(u) {
    await apiRequest(`/admin/users/${u.id}`, {
      method: 'PATCH',
      body: { seller_verified: !u.seller_verified, role: u.role === 'buyer' ? 'seller' : u.role },
    });
    loadAdmin();
  }

  async function toggleShowFeatured(s) {
    await apiRequest(`/admin/shows/${s.id}`, {
      method: 'PATCH',
      body: { is_featured: !s.is_featured },
    });
    loadAdmin();
  }

  async function forceSettleAuction(id) {
    await apiRequest(`/admin/auctions/${id}/force-settle`, { method: 'POST' });
    loadAdmin();
  }

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-20">
      <header className="sticky top-0 z-20 bg-black px-4 py-3.5 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-[#FF2D78]" />
            <h1 className="text-base font-extrabold">SHOPON Admin Operations</h1>
          </div>
          <span className="w-9" />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 pt-4">
        {error && (
          <div className="rounded-2xl bg-red-50 p-4 text-xs font-bold text-[#FE2C55]">{error}</div>
        )}

        {metrics && (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl bg-white p-3.5 shadow-sm">
              <p className="text-[11px] font-bold text-zinc-500">Users / Sellers</p>
              <p className="mt-1 text-xl font-black">
                {metrics.totalUsers} / <span className="text-[#FF2D78]">{metrics.totalSellers}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-white p-3.5 shadow-sm">
              <p className="text-[11px] font-bold text-zinc-500">Catalog Products</p>
              <p className="mt-1 text-xl font-black">{metrics.totalProducts}</p>
            </div>
            <div className="rounded-2xl bg-white p-3.5 shadow-sm">
              <p className="text-[11px] font-bold text-zinc-500">Live Shows / Auctions</p>
              <p className="mt-1 text-xl font-black text-[#FE2C55]">
                {metrics.liveShows} / {metrics.liveAuctions}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-3.5 shadow-sm">
              <p className="text-[11px] font-bold text-zinc-500">Paid GMV ({metrics.totalOrders} orders)</p>
              <p className="mt-1 text-xl font-black">{formatINR(metrics.gmv)}</p>
            </div>
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'users', label: `Users & Sellers (${users.length})`, Icon: Users },
            { id: 'products', label: `Products (${products.length})`, Icon: ShoppingBag },
            { id: 'shows', label: `Shows (${shows.length})`, Icon: Radio },
            { id: 'auctions', label: `Auctions (${auctions.length})`, Icon: Gavel },
            { id: 'orders', label: `Orders (${orders.length})`, Icon: Package },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                tab === id ? 'bg-black text-white' : 'bg-white text-zinc-700'
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {tab === 'users' &&
            users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm text-xs"
              >
                <div>
                  <p className="font-extrabold">
                    {u.name}{' '}
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] uppercase">
                      {u.role}
                    </span>
                  </p>
                  <p className="text-zinc-500">{u.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => verifySeller(u)}
                    className={`rounded-full px-3 py-1 font-bold ${
                      u.seller_verified
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {u.seller_verified ? 'Verified Seller' : 'Verify Seller'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleUserActive(u)}
                    className={`rounded-full px-3 py-1 font-bold ${
                      u.is_active ? 'bg-red-50 text-[#FE2C55]' : 'bg-black text-white'
                    }`}
                  >
                    {u.is_active ? 'Suspend' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}

          {tab === 'products' &&
            products.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl bg-white p-3.5 shadow-sm text-xs"
              >
                <div>
                  <p className="font-extrabold">{p.title}</p>
                  <p className="text-zinc-500">
                    {p.category} • {formatINR(p.price)} • Seller: {p.shop_name || p.seller_name}
                  </p>
                </div>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                  {p.status}
                </span>
              </div>
            ))}

          {tab === 'shows' &&
            shows.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-2xl bg-white p-3.5 shadow-sm text-xs"
              >
                <div>
                  <p className="font-extrabold">{s.title}</p>
                  <p className="text-zinc-500">
                    Host: {s.shop_name || s.seller_name} • Status:{' '}
                    <span className="font-bold uppercase text-[#FE2C55]">{s.status}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleShowFeatured(s)}
                  className={`rounded-full px-3 py-1 font-bold ${
                    s.is_featured ? 'bg-[#FF2D78] text-white' : 'bg-zinc-100 text-zinc-700'
                  }`}
                >
                  {s.is_featured ? 'Featured' : 'Feature'}
                </button>
              </div>
            ))}

          {tab === 'auctions' &&
            auctions.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-2xl bg-white p-3.5 shadow-sm text-xs"
              >
                <div>
                  <p className="flex items-center gap-1 font-extrabold">
                    <Flame size={13} className="text-[#FE2C55]" /> {a.title}
                  </p>
                  <p className="text-zinc-500">
                    Current: {formatINR(a.current_bid)} • Mode: {a.mode} • Leader:{' '}
                    {a.winner_name || 'None'}
                  </p>
                </div>
                {a.status === 'live' ? (
                  <button
                    type="button"
                    onClick={() => forceSettleAuction(a.id)}
                    className="rounded-full bg-[#FE2C55] px-3 py-1 font-bold text-white"
                  >
                    Force Settle
                  </button>
                ) : (
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-bold uppercase text-zinc-600">
                    {a.status}
                  </span>
                )}
              </div>
            ))}

          {tab === 'orders' &&
            orders.map((o) => (
              <div
                key={o.id}
                className="flex items-center justify-between rounded-2xl bg-white p-3.5 shadow-sm text-xs"
              >
                <div>
                  <p className="font-extrabold">{o.order_number}</p>
                  <p className="text-zinc-500">
                    {o.buyer_name} → {o.seller_name} • {formatINR(o.total_amount)}
                  </p>
                </div>
                <span className="rounded-full bg-[#FF2D78]/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#FF2D78]">
                  {o.status.replace('_', ' ')}
                </span>
              </div>
            ))}
        </div>
      </main>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Coins,
  CreditCard,
  Headphones,
  LogOut,
  MapPin,
  Package,
  Radio,
  RotateCcw,
  Settings,
  ShieldCheck,
  Star,
  Truck,
  Trophy,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { useAuth } from '../context/AuthContext';

export function ProfilePage({
  onRequireAuth,
  onOpenAddresses,
  onOpenOrders,
  onOpenSellerStudio,
  onOpenCommunity,
  onOpenAdmin,
}) {
  const { user, logout } = useAuth();
  const [counts, setCounts] = useState({
    to_pay: 0,
    to_ship: 0,
    to_receive: 0,
    to_review: 0,
    returns: 0,
  });
  const [defaultAddress, setDefaultAddress] = useState(null);
  const [modal, setModal] = useState(null); // 'support' | 'settings' | null

  useEffect(() => {
    if (!user) return;
    apiRequest('/orders')
      .then((d) => setCounts(d.counts || counts))
      .catch(() => {});
    apiRequest('/addresses')
      .then((d) => {
        const addrs = d.addresses || [];
        setDefaultAddress(addrs.find((a) => a.is_default) || addrs[0] || null);
      })
      .catch(() => {});
  }, [user?.id]);

  const orderSteps = [
    { key: 'to_pay', label: 'To pay', Icon: CreditCard, count: counts.to_pay },
    { key: 'to_ship', label: 'To ship', Icon: Package, count: counts.to_ship },
    { key: 'to_receive', label: 'To receive', Icon: Truck, count: counts.to_receive },
    { key: 'to_review', label: 'To review', Icon: Star, count: counts.to_review },
    { key: 'returns', label: 'Returns', Icon: RotateCcw, count: counts.returns },
  ];

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-24">
      {/* Header with Avatar/Name Pill + Headset & Settings Icons */}
      <header className="bg-white px-4 pb-5 pt-4 shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          {user ? (
            <div className="flex items-center gap-3 rounded-full bg-zinc-100 py-1.5 pl-1.5 pr-4">
              <img
                src={user.avatar_url || '/api/media/sample/product-1.svg'}
                alt={user.name}
                className="h-10 w-10 rounded-full object-cover ring-2 ring-[#FF2D78]"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-black">{user.name}</span>
                  <span className="rounded-full bg-[#FF2D78] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    {user.role}
                  </span>
                </div>
                <p className="flex items-center gap-1 text-[11px] font-bold text-zinc-600">
                  <Coins size={11} className="text-[#FF2D78]" /> {user.coins || 0} SHOPON Coins
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="flex items-center gap-2.5 rounded-full bg-black px-4 py-2 text-xs font-extrabold text-white"
            >
              Sign In / Register
            </button>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal('support')}
              aria-label="Customer support"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-black hover:bg-zinc-200"
            >
              <Headphones size={19} />
            </button>
            <button
              type="button"
              onClick={() => setModal('settings')}
              aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-black hover:bg-zinc-200"
            >
              <Settings size={19} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-3.5 px-4 pt-4">
        {/* "Your orders" Card with 5 Statuses & Count Badges */}
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-black">Your orders</h2>
            <button
              type="button"
              onClick={() => (user ? onOpenOrders('all') : onRequireAuth())}
              className="flex items-center gap-0.5 text-xs font-bold text-zinc-500 hover:text-black"
            >
              View all <ChevronRight size={14} />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {orderSteps.map(({ key, label, Icon, count }) => (
              <button
                key={key}
                type="button"
                onClick={() => (user ? onOpenOrders(key) : onRequireAuth())}
                className="relative flex flex-col items-center gap-1.5 rounded-xl py-2 hover:bg-zinc-50 active:scale-95"
              >
                <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-black">
                  <Icon size={19} strokeWidth={2} />
                  {count > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FE2C55] px-1 text-[10px] font-extrabold text-white">
                      {count}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold text-zinc-800">{label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Address Card */}
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <button
            type="button"
            onClick={() => (user ? onOpenAddresses() : onRequireAuth())}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FF2D78]/10 text-[#FF2D78]">
                <MapPin size={19} />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-black">Address</h3>
                {defaultAddress ? (
                  <p className="mt-0.5 text-xs text-zinc-600">
                    {defaultAddress.full_name} • {defaultAddress.phone} — {defaultAddress.city},{' '}
                    {defaultAddress.pin_code}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Add delivery address (India phone & 6-digit PIN validated)
                  </p>
                )}
              </div>
            </div>
            <ChevronRight size={18} className="text-zinc-400" />
          </button>
        </section>

        {/* Seller Studio, Community/Rewards, and Admin Operations */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onOpenSellerStudio}
            className="flex items-center justify-between rounded-2xl bg-black p-4 text-left text-white shadow-sm active:scale-[0.98]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FE2C55]">
                <Radio size={20} />
              </div>
              <div>
                <p className="text-sm font-extrabold">Seller Studio & Go Live</p>
                <p className="text-[11px] text-zinc-400">
                  Camera stream, MP4 reels & auctions
                </p>
              </div>
            </div>
            <ChevronRight size={18} className="text-zinc-400" />
          </button>

          <button
            type="button"
            onClick={onOpenCommunity}
            className="flex items-center justify-between rounded-2xl bg-white p-4 text-left shadow-sm active:scale-[0.98]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF2D78]/15 text-[#FF2D78]">
                <Trophy size={20} />
              </div>
              <div>
                <p className="text-sm font-extrabold text-black">Community & Giveaways</p>
                <p className="text-[11px] text-zinc-500">
                  Challenges, coins & creator leaderboard
                </p>
              </div>
            </div>
            <ChevronRight size={18} className="text-zinc-400" />
          </button>
        </section>

        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="flex w-full items-center justify-between rounded-2xl border-2 border-[#FE2C55] bg-white p-4 text-left shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FE2C55] text-white">
                <ShieldCheck size={20} />
              </div>
              <div>
                <p className="text-sm font-extrabold text-black">Admin Operations Dashboard</p>
                <p className="text-[11px] text-zinc-500">
                  Manage users, sellers, products, live shows, auctions & orders
                </p>
              </div>
            </div>
            <ChevronRight size={18} className="text-[#FE2C55]" />
          </button>
        )}

        {user && (
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3.5 text-xs font-extrabold text-[#FE2C55] shadow-sm hover:bg-zinc-50"
          >
            <LogOut size={16} /> Sign Out
          </button>
        )}
      </main>

      {/* Support / Settings Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-extrabold">
                {modal === 'support' ? 'SHOPON Help & Support' : 'Account Settings'}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-full p-1 hover:bg-zinc-100"
              >
                <X size={18} />
              </button>
            </div>
            {modal === 'support' ? (
              <div className="space-y-2.5 text-xs text-zinc-600">
                <p className="font-semibold text-black">24/7 Live Buyer & Auction Protection</p>
                <p>• All live auction wins include authenticity verification.</p>
                <p>• Request returns directly inside Your Orders &gt; Returns.</p>
                <p>• Support desk: support@shopon.in</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <p className="text-zinc-600">
                  Signed in as <span className="font-bold text-black">{user?.email || 'Guest'}</span>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setModal(null);
                    onRequireAuth();
                  }}
                  className="w-full rounded-xl bg-black py-2.5 font-bold text-white"
                >
                  Switch Account / Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  BellOff,
  CheckCheck,
  MessageCircle,
  ShoppingBag,
  Trash2,
  User,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export function InboxPage({ onRequireAuth }) {
  const { user } = useAuth();
  const { refreshInboxCount } = useCart();
  const [activeFilter, setActiveFilter] = useState('all'); // all | shopping | account | message
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);

  async function loadNotifications(filter = activeFilter) {
    if (!user) {
      setNotifications([]);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest(`/community/notifications?type=${filter}`);
      setNotifications(data.notifications || []);
      refreshInboxCount();
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications(activeFilter);
  }, [activeFilter, user?.id]);

  async function markAllRead() {
    if (!user) return;
    await apiRequest('/community/notifications/read-all', { method: 'POST' });
    loadNotifications(activeFilter);
  }

  async function clearAll() {
    if (!user) return;
    await apiRequest('/community/notifications', { method: 'DELETE' });
    setNotifications([]);
    refreshInboxCount();
  }

  const pills = [
    {
      id: 'shopping',
      label: 'Shopping',
      Icon: ShoppingBag,
      bg: 'bg-[#FE2C55]',
    },
    {
      id: 'account',
      label: 'Account',
      Icon: User,
      bg: 'bg-black',
    },
    {
      id: 'message',
      label: 'Messages',
      Icon: MessageCircle,
      bg: 'bg-[#FF2D78]',
    },
  ];

  return (
    <div className="min-h-screen bg-white pb-24">
      {/* Centred Title */}
      <header className="sticky top-0 z-20 border-b border-zinc-100 bg-white px-4 py-3.5">
        <div className="mx-auto relative flex max-w-2xl items-center justify-center">
          <h1 className="text-base font-extrabold tracking-tight text-black">Inbox</h1>
          {user && notifications.length > 0 && (
            <div className="absolute right-0 flex items-center gap-2">
              <button
                type="button"
                onClick={markAllRead}
                title="Mark all read"
                className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-black"
              >
                <CheckCheck size={17} />
              </button>
              <button
                type="button"
                onClick={clearAll}
                title="Clear notifications"
                className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-[#FE2C55]"
              >
                <Trash2 size={17} />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {/* Round Shopping, Account, and Messages Icons */}
        <div className="flex items-center justify-around border-b border-zinc-100 pb-5">
          {pills.map(({ id, label, Icon, bg }) => {
            const isActive = activeFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveFilter(isActive ? 'all' : id)}
                className="flex flex-col items-center gap-2 transition-transform active:scale-95"
              >
                <div
                  className={`flex h-14 w-14 items-center justify-center rounded-full text-white shadow-sm transition-all ${bg} ${
                    isActive ? 'ring-4 ring-[#FF2D78]/25 scale-105' : 'opacity-90'
                  }`}
                >
                  <Icon size={24} />
                </div>
                <span
                  className={`text-xs ${
                    isActive ? 'font-extrabold text-black' : 'font-semibold text-zinc-700'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Notifications List or "No notifications yet" Empty State */}
        {!user ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-zinc-100 text-zinc-400">
              <BellOff size={28} />
            </div>
            <p className="text-sm font-extrabold text-black">No notifications yet</p>
            <p className="mt-1 max-w-xs text-xs text-zinc-500">
              Sign in to receive live auction outbid alerts, order updates, and creator messages.
            </p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="mt-4 rounded-full bg-[#FE2C55] px-6 py-2 text-xs font-extrabold text-white"
            >
              Sign In / Register
            </button>
          </div>
        ) : loading ? (
          <div className="py-16 text-center text-xs text-zinc-400">Loading inbox...</div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-zinc-100 text-zinc-400">
              <BellOff size={28} />
            </div>
            <p className="text-sm font-extrabold text-black">No notifications yet</p>
            <p className="mt-1 max-w-xs text-xs text-zinc-500">
              When you place bids, win auctions, enter giveaways, or track orders, alerts appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 pt-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`flex items-start gap-3 py-3.5 ${n.is_read ? 'opacity-75' : ''}`}
              >
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                    n.is_read ? 'bg-zinc-300' : 'bg-[#FE2C55]'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-black">{n.title}</p>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-500">
                      {n.type}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-600">{n.body}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

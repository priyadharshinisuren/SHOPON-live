import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Coins,
  Gift,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { useAuth } from '../context/AuthContext';

export function CommunityRewardsPage({ onBack, onRequireAuth }) {
  const { user, refreshUser } = useAuth();
  const [tab, setTab] = useState('challenges'); // challenges | giveaways | creators
  const [challenges, setChallenges] = useState([]);
  const [giveaways, setGiveaways] = useState([]);
  const [creators, setCreators] = useState([]);
  const [toast, setToast] = useState('');

  async function loadAll() {
    const [ch, gw, cr] = await Promise.all([
      apiRequest('/community/challenges'),
      apiRequest('/community/giveaways'),
      apiRequest('/community/creators'),
    ]);
    setChallenges(ch.challenges || []);
    setGiveaways(gw.giveaways || []);
    setCreators(cr.creators || []);
  }

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  function notify(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }

  async function claimChallenge(id) {
    if (!user) return onRequireAuth();
    const res = await apiRequest(`/community/challenges/${id}/claim`, { method: 'POST' });
    await refreshUser();
    await loadAll();
    notify(`Claimed +${res.reward_coins} SHOPON Coins!`);
  }

  async function enterGiveaway(id) {
    if (!user) return onRequireAuth();
    await apiRequest(`/community/giveaways/${id}/enter`, { method: 'POST' });
    await loadAll();
    notify('Entered giveaway! Check Inbox for draw results.');
  }

  async function toggleFollow(creatorId) {
    if (!user) return onRequireAuth();
    await apiRequest(`/shows/follow/${creatorId}`, { method: 'POST' });
    await loadAll();
  }

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-24">
      <header className="sticky top-0 z-20 bg-white px-4 pt-3 pb-3 shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-base font-extrabold text-black">Community & Rewards</h1>
          <div className="flex items-center gap-1 rounded-full bg-[#FF2D78]/10 px-3 py-1 text-xs font-extrabold text-[#FF2D78]">
            <Coins size={14} /> {user?.coins || 0}
          </div>
        </div>

        <div className="mx-auto mt-3 grid max-w-3xl grid-cols-3 gap-2">
          {[
            { id: 'challenges', label: 'Challenges', Icon: Trophy },
            { id: 'giveaways', label: 'Giveaways', Icon: Gift },
            { id: 'creators', label: 'Creators', Icon: Users },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-extrabold ${
                tab === id ? 'bg-black text-white' : 'bg-zinc-100 text-zinc-700'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-3 px-4 pt-4">
        {tab === 'challenges' &&
          challenges.map((ch) => {
            const pct = Math.min(100, Math.round((ch.progress / ch.target_count) * 100));
            return (
              <div key={ch.id} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-extrabold text-black">
                      <Sparkles size={15} className="text-[#FF2D78]" /> {ch.title}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500">{ch.description}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#FF2D78]/10 px-2.5 py-1 text-xs font-extrabold text-[#FF2D78]">
                    +{ch.reward_coins} Coins
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold tabular-nums">
                    {ch.progress}/{ch.target_count}
                  </span>
                  {ch.claimed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-700">
                      <Check size={12} /> Claimed
                    </span>
                  ) : ch.completed ? (
                    <button
                      type="button"
                      onClick={() => claimChallenge(ch.id)}
                      className="rounded-full bg-[#FE2C55] px-3.5 py-1 text-xs font-extrabold text-white"
                    >
                      Claim
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}

        {tab === 'giveaways' &&
          giveaways.map((g) => (
            <div key={g.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <img
                src={g.image_url || '/api/media/sample/product-1.svg'}
                alt={g.title}
                className="h-16 w-16 rounded-2xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-black">{g.title}</p>
                <p className="text-xs text-zinc-500">{g.prize_description}</p>
                <p className="mt-1 text-[11px] font-bold text-[#FF2D78]">
                  {g.entries_count} entries • Host: {g.shop_name || g.seller_name}
                </p>
              </div>
              {g.status === 'active' ? (
                <button
                  type="button"
                  disabled={g.has_entered}
                  onClick={() => enterGiveaway(g.id)}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-extrabold ${
                    g.has_entered
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-[#FE2C55] text-white'
                  }`}
                >
                  {g.has_entered ? 'Entered ✓' : 'Enter Free'}
                </button>
              ) : (
                <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-bold text-zinc-600">
                  Won by {g.winner_name || 'Winner'}
                </span>
              )}
            </div>
          ))}

        {tab === 'creators' &&
          creators.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <img
                src={c.avatar_url || '/api/media/sample/product-1.svg'}
                alt={c.name}
                className="h-12 w-12 rounded-full object-cover ring-2 ring-[#FF2D78]"
              />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-sm font-extrabold text-black">
                  {c.shop_name || c.name}
                  {c.seller_verified && <ShieldCheck size={14} className="text-[#FF2D78]" />}
                </p>
                <p className="truncate text-xs text-zinc-500">{c.bio}</p>
                <p className="mt-0.5 text-[11px] font-bold text-zinc-700">
                  {c.followers_count} followers • {c.coins} Coins
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleFollow(c.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-extrabold ${
                  c.is_following ? 'bg-zinc-200 text-black' : 'bg-black text-white'
                }`}
              >
                {c.is_following ? 'Following' : 'Follow'}
              </button>
            </div>
          ))}
      </main>

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-black px-4 py-2 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

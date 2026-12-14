import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck, ShoppingBag, Store, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthPage({ onClose }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('buyer'); // 'buyer' | 'seller'
  const [name, setName] = useState('');
  const [shopName, setShopName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ name, email, password, role, shop_name: shopName });
      }
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function quickLogin(demoEmail) {
    setError('');
    setSubmitting(true);
    try {
      await login(demoEmail, 'Shopon123!');
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-white px-4 py-6">
      <div className="mx-auto max-w-md">
        <button
          type="button"
          onClick={onClose}
          className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-bold text-black"
        >
          <ArrowLeft size={15} /> Back
        </button>

        <div className="mb-6 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF2D78] to-[#FE2C55] text-xl font-black text-white shadow">
            S
          </div>
          <h1 className="text-2xl font-black tracking-tight text-[#FF2D78]">SHOPON</h1>
          <p className="mt-1 text-xs text-zinc-500">
            Live Video Shopping, Instant Auctions & Creator Drops
          </p>
        </div>

        {/* Toggle Sign In / Register */}
        <div className="mb-5 grid grid-cols-2 rounded-full bg-zinc-100 p-1">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`rounded-full py-2 text-xs font-extrabold transition-colors ${
              mode === 'login' ? 'bg-black text-white' : 'text-zinc-500'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`rounded-full py-2 text-xs font-extrabold transition-colors ${
              mode === 'register' ? 'bg-black text-white' : 'text-zinc-500'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-zinc-700">
                  Choose Account Role
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRole('buyer')}
                    className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-3 text-xs font-extrabold ${
                      role === 'buyer'
                        ? 'border-[#FE2C55] bg-[#FE2C55]/10 text-[#FE2C55]'
                        : 'border-zinc-200 text-zinc-600'
                    }`}
                  >
                    <ShoppingBag size={16} /> Buyer
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('seller')}
                    className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-3 text-xs font-extrabold ${
                      role === 'seller'
                        ? 'border-[#FF2D78] bg-[#FF2D78]/10 text-[#FF2D78]'
                        : 'border-zinc-200 text-zinc-600'
                    }`}
                  >
                    <Store size={16} /> Seller / Creator
                  </button>
                </div>
              </div>

              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
              />

              {role === 'seller' && (
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Shop / Live Channel Name (optional)"
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
                />
              )}
            </>
          )}

          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-[#FE2C55]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] py-3 text-sm font-extrabold text-white shadow-md active:scale-[0.98] disabled:opacity-60"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In to SHOPON'
              : `Create ${role === 'seller' ? 'Seller' : 'Buyer'} Account`}
          </button>
        </form>

        {/* 1-Click Demo Logins */}
        <div className="mt-7 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
          <p className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
            Instant Demo Accounts
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => quickLogin('buyer@shopon.in')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-black shadow-sm border border-zinc-200 hover:border-black"
            >
              <User size={13} /> Buyer
            </button>
            <button
              type="button"
              onClick={() => quickLogin('seller@shopon.in')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#FF2D78] shadow-sm border border-zinc-200 hover:border-[#FF2D78]"
            >
              <Store size={13} /> Seller
            </button>
            <button
              type="button"
              onClick={() => quickLogin('admin@shopon.in')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-black px-3 py-2 text-xs font-bold text-white shadow-sm"
            >
              <ShieldCheck size={13} /> Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, MapPin, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../utils/api';

const INDIA_PHONE_REGEX = /^(?:\+91|91|0)?([6-9]\d{9})$/;
const INDIA_PIN_REGEX = /^[1-9][0-9]{5}$/;

export function AddressBookPage({ onBack }) {
  const [addresses, setAddresses] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    phone: '+91 ',
    pin_code: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    label: 'Home',
    is_default: true,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadAddresses() {
    const data = await apiRequest('/addresses');
    setAddresses(data.addresses || []);
  }

  useEffect(() => {
    loadAddresses();
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    setError('');
    const cleanDigits = form.phone.replace(/[\s\-()]/g, '');
    if (!INDIA_PHONE_REGEX.test(cleanDigits)) {
      setError('Enter a valid 10-digit India mobile number starting with 6-9 (optional +91).');
      return;
    }
    if (!INDIA_PIN_REGEX.test(form.pin_code.trim())) {
      setError('Enter a valid 6-digit India postal PIN code (first digit 1-9).');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/addresses', { method: 'POST', body: form });
      setShowForm(false);
      setForm({
        full_name: '',
        phone: '+91 ',
        pin_code: '',
        address_line1: '',
        address_line2: '',
        city: '',
        state: '',
        label: 'Home',
        is_default: false,
      });
      await loadAddresses();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function setDefault(id) {
    await apiRequest(`/addresses/${id}/default`, { method: 'PATCH' });
    await loadAddresses();
  }

  async function deleteAddress(id) {
    await apiRequest(`/addresses/${id}`, { method: 'DELETE' });
    await loadAddresses();
  }

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-24">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-white px-4 py-3.5 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100 text-black"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-base font-extrabold text-black">Address Book (India)</h1>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="flex items-center gap-1 rounded-full bg-[#FE2C55] px-3 py-1.5 text-xs font-bold text-white"
        >
          <Plus size={14} /> Add
        </button>
      </header>

      <main className="mx-auto max-w-2xl space-y-3 px-4 pt-4">
        {showForm && (
          <form onSubmit={handleAdd} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="text-sm font-extrabold text-black">New Delivery Address</h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Full Name"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
              />
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 9876543210"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
              />
              <input
                required
                maxLength={6}
                value={form.pin_code}
                onChange={(e) => setForm({ ...form, pin_code: e.target.value })}
                placeholder="6-digit PIN (e.g. 560038)"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
              />
              <select
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
              >
                <option value="Home">Home</option>
                <option value="Work">Work</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <input
              required
              value={form.address_line1}
              onChange={(e) => setForm({ ...form, address_line1: e.target.value })}
              placeholder="House / Flat / Street Address"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
            />
            <input
              value={form.address_line2}
              onChange={(e) => setForm({ ...form, address_line2: e.target.value })}
              placeholder="Landmark (optional)"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="City"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
              />
              <input
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                placeholder="State"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs outline-none focus:border-black"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
              <input
                type="checkbox"
                checked={form.is_default}
                onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
                className="accent-[#FE2C55]"
              />
              Set as default address
            </label>

            {error && <p className="text-xs font-bold text-[#FE2C55]">{error}</p>}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 rounded-full bg-zinc-100 py-2.5 text-xs font-bold text-black"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-full bg-black py-2.5 text-xs font-bold text-white"
              >
                {saving ? 'Saving...' : 'Save Address'}
              </button>
            </div>
          </form>
        )}

        {addresses.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center">
            <MapPin size={28} className="mx-auto mb-2 text-zinc-400" />
            <p className="text-sm font-bold">No addresses saved</p>
            <p className="mt-1 text-xs text-zinc-500">
              Add an India delivery address to checkout fast.
            </p>
          </div>
        ) : (
          addresses.map((addr) => (
            <div
              key={addr.id}
              className={`rounded-2xl bg-white p-4 shadow-sm border-2 ${
                addr.is_default ? 'border-[#FE2C55]' : 'border-transparent'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-black">{addr.full_name}</span>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold">
                      {addr.label}
                    </span>
                    {addr.is_default && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FE2C55]/10 px-2 py-0.5 text-[10px] font-extrabold text-[#FE2C55]">
                        <CheckCircle2 size={10} /> Default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-semibold text-zinc-700">{addr.phone}</p>
                  <p className="mt-0.5 text-xs text-zinc-600">
                    {addr.address_line1}
                    {addr.address_line2 ? `, ${addr.address_line2}` : ''}
                  </p>
                  <p className="text-xs text-zinc-600">
                    {addr.city}, {addr.state} —{' '}
                    <span className="font-bold text-black">PIN {addr.pin_code}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteAddress(addr.id)}
                  aria-label="Delete address"
                  className="rounded-full p-2 text-zinc-400 hover:bg-red-50 hover:text-[#FE2C55]"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              {!addr.is_default && (
                <button
                  type="button"
                  onClick={() => setDefault(addr.id)}
                  className="mt-3 rounded-full border border-zinc-300 px-3 py-1 text-xs font-bold text-black hover:border-black"
                >
                  Set as Default
                </button>
              )}
            </div>
          ))
        )}
      </main>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, MapPin, Minus, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';
import { useCart } from '../context/CartContext';

export function CartCheckoutPage({ onBack, onOpenAddresses, onOpenOrders }) {
  const { items, subtotal, updateQty, removeFromCart, refreshCart } = useCart();
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Test Mode UPI');
  const [error, setError] = useState('');
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    apiRequest('/addresses')
      .then((d) => {
        const list = d.addresses || [];
        setAddresses(list);
        const def = list.find((a) => a.is_default) || list[0];
        if (def) setSelectedAddressId(String(def.id));
      })
      .catch(() => {});
  }, []);

  async function handleCheckout() {
    setError('');
    if (!selectedAddressId) {
      setError('Please add or select a delivery address first.');
      return;
    }
    setPlacing(true);
    try {
      await apiRequest('/orders/checkout', {
        method: 'POST',
        body: { address_id: Number(selectedAddressId), payment_method: paymentMethod },
      });
      await refreshCart();
      onOpenOrders('to_ship');
    } catch (err) {
      setError(err.message);
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-28">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-white px-4 py-3.5 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-base font-extrabold text-black">Cart & Test Checkout</h1>
        <span className="w-9" />
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        {items.length === 0 ? (
          <div className="rounded-2xl bg-white p-10 text-center">
            <p className="text-sm font-extrabold">Your SHOPON cart is empty</p>
            <p className="mt-1 text-xs text-zinc-500">
              Explore live shows or product drops to add items!
            </p>
          </div>
        ) : (
          <>
            {/* Items */}
            <div className="space-y-2.5">
              {items.map((item) => (
                <div
                  key={item.product_id}
                  className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm"
                >
                  <img
                    src={item.images?.[0] || '/api/media/sample/product-1.svg'}
                    alt={item.title}
                    className="h-16 w-16 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold">{item.title}</p>
                    <p className="text-[11px] text-zinc-500">{item.shop_name || item.seller_name}</p>
                    <p className="mt-1 text-sm font-black text-[#FE2C55]">
                      {formatINR(item.price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product_id, item.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product_id, item.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100"
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.product_id)}
                      className="ml-1 text-zinc-400 hover:text-[#FE2C55]"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Address Selector */}
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-zinc-500">
                  <MapPin size={14} className="text-[#FF2D78]" /> Delivery Address
                </h2>
                <button
                  type="button"
                  onClick={onOpenAddresses}
                  className="text-xs font-bold text-[#FE2C55]"
                >
                  Manage
                </button>
              </div>
              {addresses.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenAddresses}
                  className="w-full rounded-xl border border-dashed border-[#FE2C55] py-3 text-xs font-bold text-[#FE2C55]"
                >
                  + Add India Delivery Address
                </button>
              ) : (
                <select
                  value={selectedAddressId}
                  onChange={(e) => setSelectedAddressId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-semibold outline-none"
                >
                  {addresses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.full_name} ({a.phone}) — {a.address_line1}, {a.city} {a.pin_code}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Test-Mode Payment */}
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="mb-2.5 flex items-center gap-1.5 text-xs font-extrabold uppercase text-zinc-500">
                <ShieldCheck size={14} className="text-emerald-600" /> Test-Mode Payment
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {['Test Mode UPI', 'Test Card', 'Test COD'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`rounded-xl border-2 py-2 text-xs font-bold ${
                      paymentMethod === m
                        ? 'border-black bg-black text-white'
                        : 'border-zinc-200 text-zinc-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {error && <p className="text-xs font-bold text-[#FE2C55]">{error}</p>}
      </main>

      {items.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-zinc-200 bg-white px-4 py-3 safe-bottom">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
            <div>
              <p className="text-[11px] text-zinc-500">Total (Free India Shipping)</p>
              <p className="text-lg font-black text-black">{formatINR(subtotal)}</p>
            </div>
            <button
              type="button"
              disabled={placing}
              onClick={handleCheckout}
              className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF2D78] to-[#FE2C55] px-6 py-3 text-xs font-extrabold text-white shadow-md active:scale-95"
            >
              <CheckCircle2 size={15} />
              {placing ? 'Processing...' : 'Complete Test Order'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

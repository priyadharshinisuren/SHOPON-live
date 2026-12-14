import React, { useEffect, useState } from 'react';
import { ArrowLeft, CreditCard, Package, RotateCcw, Star, Truck } from 'lucide-react';
import { apiRequest, formatINR } from '../utils/api';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'to_pay', label: 'To pay' },
  { id: 'to_ship', label: 'To ship' },
  { id: 'to_receive', label: 'To receive' },
  { id: 'to_review', label: 'To review' },
  { id: 'returns', label: 'Returns' },
];

export function OrdersPage({ initialTab = 'all', onBack }) {
  const [tab, setTab] = useState(initialTab);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadOrders() {
    setLoading(true);
    try {
      const data = await apiRequest('/orders');
      setOrders(data.orders || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  async function payOrder(orderId) {
    await apiRequest(`/orders/${orderId}/pay`, { method: 'PATCH' });
    await loadOrders();
  }

  async function updateStatus(orderId, status, extra = {}) {
    await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: { status, ...extra },
    });
    await loadOrders();
  }

  const filtered = tab === 'all' ? orders : orders.filter((o) => o.status === tab);

  return (
    <div className="min-h-screen bg-[#F4F4F5] pb-20">
      <header className="sticky top-0 z-20 bg-white px-4 pt-3 pb-2 shadow-sm">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-base font-extrabold text-black">Your Orders</h1>
          <span className="w-9" />
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                tab === t.id ? 'bg-black text-white' : 'bg-zinc-100 text-zinc-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-3 px-4 pt-4">
        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-500">Loading orders...</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white p-10 text-center">
            <Package size={28} className="mx-auto mb-2 text-zinc-400" />
            <p className="text-sm font-bold text-black">No orders in this status</p>
          </div>
        ) : (
          filtered.map((o) => (
            <div key={o.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-extrabold text-black">{o.order_number}</span>
                <span className="rounded-full bg-[#FF2D78]/10 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-[#FF2D78]">
                  {o.status.replace('_', ' ')}
                </span>
              </div>

              {(o.items || []).map((item, idx) => (
                <div key={idx} className="flex items-center gap-3 py-2 border-t border-zinc-100">
                  <img
                    src={item.image || '/api/media/sample/product-1.svg'}
                    alt={item.title}
                    className="h-14 w-14 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-black">{item.title}</p>
                    <p className="text-[11px] text-zinc-500">
                      Qty: {item.quantity} • {o.shop_name || o.seller_name}
                    </p>
                  </div>
                  <span className="text-xs font-extrabold">{formatINR(item.price)}</span>
                </div>
              ))}

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-xs">
                <div>
                  <span className="text-zinc-500">Total: </span>
                  <span className="font-black text-black">{formatINR(o.total_amount)}</span>
                  {o.tracking_number && (
                    <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-zinc-500">
                      <Truck size={12} /> {o.tracking_number}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {o.status === 'to_pay' && (
                    <button
                      type="button"
                      onClick={() => payOrder(o.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#FE2C55] px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      <CreditCard size={13} /> Pay (Test Mode)
                    </button>
                  )}
                  {o.status === 'to_receive' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(o.id, 'to_review')}
                      className="rounded-full bg-black px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      Confirm Delivered
                    </button>
                  )}
                  {o.status === 'to_review' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          updateStatus(o.id, 'completed', {
                            review_rating: 5,
                            review_comment: 'Verified authentic drop!',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-[#FF2D78] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Star size={12} fill="white" /> Rate 5★
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStatus(o.id, 'returns')}
                        className="inline-flex items-center gap-1 rounded-full border border-zinc-300 px-3 py-1.5 text-xs font-bold text-zinc-700"
                      >
                        <RotateCcw size={12} /> Return
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
}

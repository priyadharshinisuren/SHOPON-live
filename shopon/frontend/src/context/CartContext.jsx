import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../utils/api';
import { useAuth } from './AuthContext';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [unreadInbox, setUnreadInbox] = useState(0);

  async function refreshCart() {
    if (!user) {
      setItems([]);
      setSubtotal(0);
      return;
    }
    try {
      const data = await apiRequest('/cart');
      setItems(data.items || []);
      setSubtotal(data.subtotal || 0);
    } catch {
      // ignore
    }
  }

  async function refreshInboxCount() {
    if (!user) {
      setUnreadInbox(0);
      return;
    }
    try {
      const data = await apiRequest('/community/notifications');
      setUnreadInbox(data.unreadCount || 0);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refreshCart();
    refreshInboxCount();
  }, [user?.id]);

  async function addToCart(productId, quantity = 1) {
    await apiRequest('/cart', {
      method: 'POST',
      body: { product_id: productId, quantity },
    });
    await refreshCart();
  }

  async function updateQty(productId, quantity) {
    await apiRequest(`/cart/${productId}`, {
      method: 'PATCH',
      body: { quantity },
    });
    await refreshCart();
  }

  async function removeFromCart(productId) {
    await apiRequest(`/cart/${productId}`, { method: 'DELETE' });
    await refreshCart();
  }

  const cartCount = items.reduce((sum, i) => sum + Number(i.quantity || 0), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        subtotal,
        cartCount,
        unreadInbox,
        refreshCart,
        refreshInboxCount,
        addToCart,
        updateQty,
        removeFromCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}

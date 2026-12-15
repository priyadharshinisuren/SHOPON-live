import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { CartProvider, useCart } from './context/CartContext';
import { BottomNav } from './components/BottomNav';
import { LiveStreamViewer } from './components/LiveStreamViewer';

import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { InboxPage } from './pages/InboxPage';
import { ProfilePage } from './pages/ProfilePage';
import { AddressBookPage } from './pages/AddressBookPage';
import { AuthPage } from './pages/AuthPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { OrdersPage } from './pages/OrdersPage';
import { SellerStudioPage } from './pages/SellerStudioPage';
import { CommunityRewardsPage } from './pages/CommunityRewardsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

function ShoponShell() {
  const { user } = useAuth();
  const { unreadInbox } = useCart();

  const [tab, setTab] = useState('home'); // 'home' | 'explore' | 'inbox' | 'profile'
  const [visitedInbox, setVisitedInbox] = useState(false);
  const [route, setRoute] = useState(null);

  function handleTabChange(nextTab) {
    if (nextTab === 'inbox') setVisitedInbox(true);
    setTab(nextTab);
  }
  // route: { name: 'auth' | 'addresses' | 'orders' | 'product' | 'cart' | 'seller' | 'community' | 'admin' | 'show', params?: {} }

  function openShow(showId) {
    setRoute({ name: 'show', params: { showId } });
  }

  function openProduct(productId) {
    setRoute({ name: 'product', params: { productId } });
  }

  function requireAuth() {
    setRoute({ name: 'auth' });
  }

  function renderSubRoute() {
    if (!route) return null;
    switch (route.name) {
      case 'auth':
        return <AuthPage onClose={() => setRoute(null)} />;
      case 'addresses':
        return <AddressBookPage onBack={() => setRoute(null)} />;
      case 'orders':
        return (
          <OrdersPage
            initialTab={route.params?.initialTab || 'all'}
            onBack={() => setRoute(null)}
          />
        );
      case 'product':
        return (
          <ProductDetailPage
            productId={route.params.productId}
            onBack={() => setRoute(null)}
            onOpenCart={() => setRoute({ name: 'cart' })}
            onRequireAuth={requireAuth}
            onOpenOrders={(t) => setRoute({ name: 'orders', params: { initialTab: t } })}
          />
        );
      case 'cart':
        return (
          <CartCheckoutPage
            onBack={() => setRoute(null)}
            onOpenAddresses={() => setRoute({ name: 'addresses' })}
            onOpenOrders={(t) => setRoute({ name: 'orders', params: { initialTab: t } })}
          />
        );
      case 'seller':
        return (
          <SellerStudioPage
            onBack={() => setRoute(null)}
            onRequireAuth={requireAuth}
          />
        );
      case 'community':
        return (
          <CommunityRewardsPage
            onBack={() => setRoute(null)}
            onRequireAuth={requireAuth}
          />
        );
      case 'admin':
        return <AdminDashboardPage onBack={() => setRoute(null)} />;
      case 'show':
        return (
          <LiveStreamViewer
            showId={route.params.showId}
            onClose={() => setRoute(null)}
            onRequireAuth={requireAuth}
          />
        );
      default:
        return null;
    }
  }

  const subView = renderSubRoute();
  if (subView) {
    return subView;
  }

  return (
    <div className="min-h-screen bg-white">
      {tab === 'home' && (
        <HomePage
          onOpenShow={openShow}
          onOpenProduct={openProduct}
          onOpenCart={() => (user ? setRoute({ name: 'cart' }) : requireAuth())}
          onOpenCommunity={() => setRoute({ name: 'community' })}
          onOpenSellerStudio={() => setRoute({ name: 'seller' })}
        />
      )}
      {tab === 'explore' && (
        <ExplorePage
          onOpenCart={() => (user ? setRoute({ name: 'cart' }) : requireAuth())}
          onSearchRedirect={() => setTab('home')}
          onOpenProduct={openProduct}
          onRequireAuth={requireAuth}
        />
      )}
      {tab === 'inbox' && <InboxPage onRequireAuth={requireAuth} />}
      {tab === 'profile' && (
        <ProfilePage
          onRequireAuth={requireAuth}
          onOpenAddresses={() => setRoute({ name: 'addresses' })}
          onOpenOrders={(t) => setRoute({ name: 'orders', params: { initialTab: t } })}
          onOpenSellerStudio={() => setRoute({ name: 'seller' })}
          onOpenCommunity={() => setRoute({ name: 'community' })}
          onOpenAdmin={() => setRoute({ name: 'admin' })}
        />
      )}

      <BottomNav
        activeTab={tab}
        onChange={handleTabChange}
        hasInboxDot={unreadInbox > 0 || !visitedInbox}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <CartProvider>
          <ShoponShell />
        </CartProvider>
      </SocketProvider>
    </AuthProvider>
  );
}

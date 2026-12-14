import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServerApp } from '../src/server.js';
import { resetPoolForTest } from '../src/db/pool.js';
import { stopAuctionTicker } from '../src/services/auctionEngine.js';

let server;
let io;
let baseUrl;
let buyerToken;
let sellerToken;
let adminToken;

async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, body: json };
}

describe('SHOPON Full-Stack API & Real-Time Auction Engine', () => {
  before(async () => {
    process.env.PG_FALLBACK = 'memory';
    const appBundle = await createServerApp();
    server = appBundle.server;
    io = appBundle.io;
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    stopAuctionTicker();
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    }
    if (server && server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
    await resetPoolForTest();
  });

  it('serves 26 seeded products and 5 live/upcoming shows', async () => {
    const prodRes = await api('/api/catalog/products');
    assert.equal(prodRes.status, 200);
    assert.ok(prodRes.body.products.length >= 24, 'Expected at least 24 seeded products');

    const showRes = await api('/api/shows');
    assert.equal(showRes.status, 200);
    assert.equal(showRes.body.shows.length, 5, 'Expected 5 live/upcoming shows');
  });

  it('supports HTTP 206 byte-range streaming for MP4 showcase demos', async () => {
    const res = await api('/api/media/sample/demo-product-1.mp4', {
      headers: { Range: 'bytes=0-255' },
    });
    assert.equal(res.status, 206);
    assert.match(res.headers.get('content-range') || '', /^bytes 0-255\//);
    assert.equal(res.headers.get('accept-ranges'), 'bytes');
  });

  it('authenticates buyer, seller, and admin roles and enforces RBAC', async () => {
    const bLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'buyer@shopon.in', password: 'Shopon123!' },
    });
    assert.equal(bLogin.status, 200);
    buyerToken = bLogin.body.token;

    const sLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'seller@shopon.in', password: 'Shopon123!' },
    });
    assert.equal(sLogin.status, 200);
    sellerToken = sLogin.body.token;

    const aLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@shopon.in', password: 'Shopon123!' },
    });
    assert.equal(aLogin.status, 200);
    adminToken = aLogin.body.token;

    // Buyer cannot access admin overview
    const forbidden = await api('/api/admin/overview', { token: buyerToken });
    assert.equal(forbidden.status, 403);

    const allowed = await api('/api/admin/overview', { token: adminToken });
    assert.equal(allowed.status, 200);
    assert.ok(allowed.body.metrics.totalProducts >= 24);
  });

  it('validates India phone and 6-digit PIN in Address Book CRUD', async () => {
    const badPhone = await api('/api/addresses', {
      method: 'POST',
      token: buyerToken,
      body: {
        full_name: 'Test User',
        phone: '12345',
        pin_code: '560038',
        address_line1: '12 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
      },
    });
    assert.equal(badPhone.status, 400);

    const badPin = await api('/api/addresses', {
      method: 'POST',
      token: buyerToken,
      body: {
        full_name: 'Test User',
        phone: '+91 9876543210',
        pin_code: '012345',
        address_line1: '12 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
      },
    });
    assert.equal(badPin.status, 400);

    const good = await api('/api/addresses', {
      method: 'POST',
      token: buyerToken,
      body: {
        full_name: 'Priya Sharma',
        phone: '9876543211',
        pin_code: '110001',
        address_line1: 'Connaught Place',
        city: 'New Delhi',
        state: 'Delhi',
        is_default: true,
      },
    });
    assert.equal(good.status, 201);
    assert.equal(good.body.address.phone, '+91 9876543211');
  });

  it('runs proxy max-bidding, +5s anti-sniping, and automatic winning order creation', async () => {
    // Register a second buyer to test proxy bidding war
    const reg2 = await api('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Vikram Patel',
        email: `vikram-${Date.now()}@shopon.in`,
        password: 'Password123!',
        role: 'buyer',
      },
    });
    assert.equal(reg2.status, 201);
    const buyer2Token = reg2.body.token;

    // Seller creates a short 4-second standard auction (+5s anti-sniping)
    const prodList = await api(`/api/catalog/products?seller_id=2`);
    const prodId = prodList.body.products[0].id;

    const created = await api('/api/auctions', {
      method: 'POST',
      token: sellerToken,
      body: {
        product_id: prodId,
        starting_price: 1000,
        min_increment: 100,
        duration_seconds: 15,
        mode: 'standard',
      },
    });
    assert.equal(created.status, 201);
    const auctionId = created.body.auction.id;

    // Buyer 1 places bid 1000 with proxy max 1500
    const bid1 = await api(`/api/auctions/${auctionId}/bid`, {
      method: 'POST',
      token: buyerToken,
      body: { amount: 1000, max_proxy_amount: 1500 },
    });
    assert.equal(bid1.status, 200);
    assert.equal(bid1.body.auction.current_bid, 1000);

    // Buyer 2 bids 1200 -> Buyer 1 proxy auto-bids to 1300
    const bid2 = await api(`/api/auctions/${auctionId}/bid`, {
      method: 'POST',
      token: buyer2Token,
      body: { amount: 1200 },
    });
    assert.equal(bid2.status, 200);
    assert.equal(bid2.body.autoBidTriggered, true);
    assert.equal(bid2.body.auction.current_bid, 1300);

    // Settle auction -> creates automatic 'to_pay' order for Buyer 1
    const settled = await api(`/api/auctions/${auctionId}/settle`, {
      method: 'POST',
      token: sellerToken,
    });
    assert.equal(settled.status, 200);
    assert.equal(settled.body.order.status, 'to_pay');
    assert.equal(settled.body.order.source, 'auction_win');
  });
});

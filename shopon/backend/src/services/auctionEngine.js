import { query } from '../db/pool.js';
import { createNotification, recordChallengeProgress } from '../utils/challengeTracker.js';
import { generateOrderNumber } from '../utils/validators.js';

let ioRef = null;
let tickerTimer = null;

export function setAuctionIo(io) {
  ioRef = io;
  if (!tickerTimer) {
    tickerTimer = setInterval(() => {
      settleExpiredAuctions().catch((err) =>
        console.error('[AuctionTicker] Settle error:', err.message)
      );
    }, 1000);
  }
}

export function stopAuctionTicker() {
  if (tickerTimer) {
    clearInterval(tickerTimer);
    tickerTimer = null;
  }
}

export async function getAuctionWithBids(auctionId) {
  const res = await query(
    `SELECT a.*, p.title AS product_title, p.images AS product_images, p.price AS buy_now_price,
            u.name AS seller_name, u.shop_name, w.name AS winner_name
     FROM auctions a
     JOIN products p ON p.id = a.product_id
     JOIN users u ON u.id = a.seller_id
     LEFT JOIN users w ON w.id = a.winner_id
     WHERE a.id = $1`,
    [auctionId]
  );
  if (!res.rows[0]) return null;
  const bidsRes = await query(
    `SELECT b.id, b.user_id, b.amount, b.is_auto_bid, b.created_at, u.name AS bidder_name
     FROM bids b
     JOIN users u ON u.id = b.user_id
     WHERE b.auction_id = $1
     ORDER BY b.id DESC LIMIT 20`,
    [auctionId]
  );
  const a = res.rows[0];
  return {
    ...a,
    starting_price: Number(a.starting_price),
    current_bid: Number(a.current_bid),
    min_increment: Number(a.min_increment),
    buy_now_price: Number(a.buy_now_price),
    bids: bidsRes.rows.map((b) => ({ ...b, amount: Number(b.amount) })),
  };
}

export async function placeBid({ auctionId, userId, amount, maxProxyAmount = null }) {
  const resAuction = await query('SELECT * FROM auctions WHERE id = $1', [auctionId]);
  const auction = resAuction.rows[0];
  if (!auction) throw Object.assign(new Error('Auction not found'), { status: 404 });
  if (auction.status !== 'live') {
    throw Object.assign(new Error('Auction has already ended'), { status: 400 });
  }
  if (new Date(auction.ends_at).getTime() <= Date.now()) {
    await settleSingleAuction(auction.id);
    throw Object.assign(new Error('Auction time has expired'), { status: 400 });
  }
  if (auction.seller_id === userId) {
    throw Object.assign(new Error('Sellers cannot bid on their own auction'), { status: 400 });
  }

  const currentBid = Number(auction.current_bid);
  const minInc = Number(auction.min_increment);
  const minRequired = auction.winner_id ? currentBid + minInc : Math.max(Number(auction.starting_price), currentBid);

  const bidAmount = Number(amount);
  const userMax = maxProxyAmount !== null && maxProxyAmount !== undefined && maxProxyAmount !== ''
    ? Math.max(bidAmount, Number(maxProxyAmount))
    : bidAmount;

  if (Number.isNaN(bidAmount) || bidAmount < minRequired) {
    throw Object.assign(
      new Error(`Bid must be at least ₹${minRequired.toLocaleString('en-IN')}`),
      { status: 400 }
    );
  }

  // Check if current leader has an active proxy max bid
  let prevLeaderId = auction.winner_id;
  let prevLeaderMax = 0;
  if (prevLeaderId) {
    const prevBidRes = await query(
      `SELECT max_proxy_amount, amount FROM bids
       WHERE auction_id = $1 AND user_id = $2
       ORDER BY id DESC LIMIT 1`,
      [auctionId, prevLeaderId]
    );
    if (prevBidRes.rows[0]) {
      prevLeaderMax = Number(
        prevBidRes.rows[0].max_proxy_amount || prevBidRes.rows[0].amount || currentBid
      );
    }
  }

  let finalBidAmount = bidAmount;
  let finalWinnerId = userId;
  let autoBidTriggered = false;

  if (prevLeaderId && prevLeaderId === userId) {
    // Leader is updating their bid / proxy max
    await query(
      `INSERT INTO bids (auction_id, user_id, amount, max_proxy_amount, is_auto_bid)
       VALUES ($1, $2, $3, $4, false)`,
      [auctionId, userId, bidAmount, userMax]
    );
    finalBidAmount = Math.max(currentBid, bidAmount);
  } else if (prevLeaderId && prevLeaderMax > 0 && prevLeaderMax >= userMax) {
    // Existing leader's proxy auto-bid beats challenger
    await query(
      `INSERT INTO bids (auction_id, user_id, amount, max_proxy_amount, is_auto_bid)
       VALUES ($1, $2, $3, $4, false)`,
      [auctionId, userId, userMax, userMax]
    );
    finalBidAmount = Math.min(prevLeaderMax, userMax + minInc);
    finalWinnerId = prevLeaderId;
    autoBidTriggered = true;
    await query(
      `INSERT INTO bids (auction_id, user_id, amount, max_proxy_amount, is_auto_bid)
       VALUES ($1, $2, $3, $4, true)`,
      [auctionId, prevLeaderId, finalBidAmount, prevLeaderMax]
    );
  } else if (prevLeaderId && prevLeaderMax > 0 && userMax > prevLeaderMax) {
    // Challenger beats existing leader's proxy max at minimal step above leader's max
    finalBidAmount = Math.min(userMax, Math.max(bidAmount, prevLeaderMax + minInc));
    await query(
      `INSERT INTO bids (auction_id, user_id, amount, max_proxy_amount, is_auto_bid)
       VALUES ($1, $2, $3, $4, false)`,
      [auctionId, userId, finalBidAmount, userMax]
    );
  } else {
    // Straightforward bid
    await query(
      `INSERT INTO bids (auction_id, user_id, amount, max_proxy_amount, is_auto_bid)
       VALUES ($1, $2, $3, $4, false)`,
      [auctionId, userId, bidAmount, userMax]
    );
  }

  // +5s Anti-sniping extension (disabled for sudden_death)
  let newEndsAt = new Date(auction.ends_at);
  let extended = false;
  const remainingMs = newEndsAt.getTime() - Date.now();
  const antiSnipeSec = Number(auction.anti_snipe_seconds || 0);
  if (auction.mode !== 'sudden_death' && antiSnipeSec > 0 && remainingMs <= antiSnipeSec * 1000) {
    newEndsAt = new Date(Date.now() + antiSnipeSec * 1000);
    extended = true;
  }

  await query(
    `UPDATE auctions
     SET current_bid = $1,
         winner_id = $2,
         ends_at = $3,
         extended_count = extended_count + $4
     WHERE id = $5`,
    [finalBidAmount, finalWinnerId, newEndsAt, extended ? 1 : 0, auctionId]
  );

  // Notify outbid previous leader if ownership changed
  if (prevLeaderId && prevLeaderId !== finalWinnerId) {
    await createNotification({
      userId: prevLeaderId,
      type: 'auction',
      title: 'You have been outbid!',
      body: `Someone bid ₹${finalBidAmount.toLocaleString('en-IN')} on ${auction.title}. Tap to bid back!`,
      meta: { auctionId, showId: auction.show_id },
    });
  }

  await recordChallengeProgress(userId, 'bid', 1);

  const enriched = await getAuctionWithBids(auctionId);

  if (ioRef) {
    ioRef.emit('auction:updated', {
      auction: enriched,
      extended,
      autoBidTriggered,
    });
    if (auction.show_id) {
      ioRef.to(`show:${auction.show_id}`).emit('auction:updated', {
        auction: enriched,
        extended,
        autoBidTriggered,
      });
    }
  }

  return { auction: enriched, extended, autoBidTriggered };
}

export async function settleSingleAuction(auctionId) {
  const res = await query('SELECT * FROM auctions WHERE id = $1', [auctionId]);
  const auction = res.rows[0];
  if (!auction || auction.status !== 'live') return null;

  await query(`UPDATE auctions SET status = 'ended' WHERE id = $1`, [auctionId]);

  let order = null;
  if (auction.winner_id) {
    const prodRes = await query('SELECT * FROM products WHERE id = $1', [auction.product_id]);
    const prod = prodRes.rows[0];
    const addrRes = await query(
      'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC LIMIT 1',
      [auction.winner_id]
    );
    const addr = addrRes.rows[0] || { note: 'Select delivery address before payment' };

    const orderRes = await query(
      `INSERT INTO orders (order_number, buyer_id, seller_id, address_snapshot, items, total_amount, payment_method, payment_status, status, source)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, 'Auction Win - Test Mode', 'pending', 'to_pay', 'auction_win') RETURNING *`,
      [
        generateOrderNumber(),
        auction.winner_id,
        auction.seller_id,
        JSON.stringify(addr),
        JSON.stringify([
          {
            product_id: auction.product_id,
            title: prod?.title || auction.title,
            price: Number(auction.current_bid),
            quantity: 1,
            image: (prod?.images && prod.images[0]) || '/api/media/sample/product-1.svg',
          },
        ]),
        Number(auction.current_bid),
      ]
    );
    order = orderRes.rows[0];

    await createNotification({
      userId: auction.winner_id,
      type: 'auction',
      title: 'Auction Won! 🏆',
      body: `You won ${auction.title} for ₹${Number(auction.current_bid).toLocaleString('en-IN')}. Complete payment in To Pay.`,
      meta: { auctionId: auction.id, orderId: order.id },
    });
    await createNotification({
      userId: auction.seller_id,
      type: 'shopping',
      title: 'Auction Sold!',
      body: `${auction.title} sold for ₹${Number(auction.current_bid).toLocaleString('en-IN')}.`,
      meta: { auctionId: auction.id, orderId: order.id },
    });
  }

  const enriched = await getAuctionWithBids(auctionId);
  if (ioRef) {
    ioRef.emit('auction:ended', { auction: enriched, order });
    if (auction.show_id) {
      ioRef.to(`show:${auction.show_id}`).emit('auction:ended', { auction: enriched, order });
    }
  }
  return { auction: enriched, order };
}

export async function settleExpiredAuctions() {
  const expired = await query(
    `SELECT id FROM auctions WHERE status = 'live' AND ends_at <= NOW()`
  );
  for (const row of expired.rows) {
    await settleSingleAuction(row.id);
  }
}

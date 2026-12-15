import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { query } from './pool.js';
import { ensureSampleMediaAssets } from '../utils/sampleMedia.js';
import { generateOrderNumber } from '../utils/validators.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SEED_PRODUCTS = [
  { title: 'Nike Dunk Low Retro Panda', category: 'Sneakers', price: 8999, original_price: 11499, stock: 5, condition: 'Deadstock DS', description: 'Brand new OG box Nike Dunk Low Black/White with legit check tag.' },
  { title: 'Air Jordan 1 High Chicago Lost & Found', category: 'Sneakers', price: 24999, original_price: 32000, stock: 2, condition: 'New with Box', description: 'Iconic vintage-treated Chicago colorway. Verified authentic.' },
  { title: 'Adidas Samba OG Cloud White', category: 'Sneakers', price: 7999, original_price: 9999, stock: 8, condition: 'New', description: 'Classic gum-sole terrace silhouette in crisp white leather.' },
  { title: 'New Balance 550 Sea Salt Gum', category: 'Sneakers', price: 9499, original_price: 12999, stock: 4, condition: 'New', description: 'Retro basketball low-top in premium perforated leather.' },
  { title: 'Supreme Box Logo Hoodie Ash Grey', category: 'Streetwear', price: 18500, original_price: 24000, stock: 2, condition: 'Mint DS', description: 'Heavyweight crossgrain fleece FW drop with red box logo.' },
  { title: 'Stussy 8-Ball Reversible Fleece Jacket', category: 'Streetwear', price: 14999, original_price: 18999, stock: 3, condition: 'New', description: 'Plush sherpa fleece with signature 8-ball back graphic.' },
  { title: 'Essentials Fear of God Heavy Tee', category: 'Streetwear', price: 4299, original_price: 5999, stock: 12, condition: 'New', description: '100% heavyweight cotton boxy fit in Jet Black.' },
  { title: 'Sony WH-1000XM5 Wireless ANC', category: 'Electronics', price: 23990, original_price: 29990, stock: 6, condition: 'Sealed Box', description: 'Industry-leading noise cancellation with 30-hour battery.' },
  { title: 'Apple AirPods Pro 2 USB-C', category: 'Electronics', price: 18990, original_price: 24900, stock: 7, condition: 'Sealed', description: 'H2 chip adaptive transparency and lossless spatial audio.' },
  { title: 'Keychron Q1 Pro QMK Mechanical Keyboard', category: 'Electronics', price: 14499, original_price: 17999, stock: 4, condition: 'New', description: 'Full CNC aluminum wireless mechanical keyboard with banana switches.' },
  { title: 'DJI Osmo Pocket 3 Creator Combo', category: 'Electronics', price: 46990, original_price: 54990, stock: 2, condition: 'New', description: '1-inch CMOS 4K120 gimbal camera for live creators.' },
  { title: 'Pop Mart Labubu Exciting Macaron', category: 'Collectibles', price: 2999, original_price: 3999, stock: 10, condition: 'Sealed Blind Box', description: 'Authentic Pop Mart vinyl plush pendant blind box.' },
  { title: 'Bearbrick 400% Keith Haring Edition', category: 'Collectibles', price: 13999, original_price: 18500, stock: 2, condition: 'Mint Boxed', description: 'Medicom Toy collectible 28cm vinyl figure with certificate.' },
  { title: 'Pokemon Charizard ex SIR PSA 10', category: 'Collectibles', price: 21500, original_price: 27000, stock: 1, condition: 'PSA 10 Gem Mint', description: 'Slabbed Scarlet & Violet 151 Special Illustration Rare.' },
  { title: 'Funko Pop Spider-Man #03 Metallic', category: 'Collectibles', price: 3499, original_price: 4999, stock: 5, condition: 'Mint w/ Protector', description: 'Vaulted convention edition in 0.5mm hard stack.' },
  { title: 'Dyson Airwrap Multi-Styler Ceramic Pink', category: 'Beauty', price: 39990, original_price: 45900, stock: 3, condition: 'Brand New', description: 'Limited Blush Pink edition with Coanda smoothing dryer.' },
  { title: 'Rare Beauty Soft Pinch Blush Trio', category: 'Beauty', price: 3899, original_price: 4800, stock: 9, condition: 'New', description: 'Full-size Joy, Hope, and Happy viral liquid blush set.' },
  { title: 'Laneige Lip Sleeping Mask Berry Duo', category: 'Beauty', price: 1899, original_price: 2450, stock: 15, condition: 'New', description: 'Overnight intense hydration lip mask gift pack.' },
  { title: 'Casio G-Shock GA-2100 CasiOak Stealth', category: 'Watches', price: 8495, original_price: 10995, stock: 6, condition: 'New w/ Tin', description: 'Carbon core guard octagonal matte black timepiece.' },
  { title: 'Seiko 5 Sports Automatic GMT Blueberry', category: 'Watches', price: 29500, original_price: 36000, stock: 2, condition: 'New w/ Papers', description: '4R34 automatic GMT caliber with exhibition caseback.' },
  { title: 'Tissot PRX Powermatic 80 Ice Blue', category: 'Watches', price: 54999, original_price: 64500, stock: 1, condition: 'Unworn', description: 'Swiss waffle dial integrated bracelet automatic watch.' },
  { title: 'PS5 DualSense Edge Pro Controller', category: 'Gaming', price: 15990, original_price: 18990, stock: 4, condition: 'Sealed', description: 'Customizable back paddles, trigger stops, and carrying case.' },
  { title: 'Nintendo Switch OLED White Edition', category: 'Gaming', price: 26990, original_price: 31990, stock: 3, condition: 'New', description: '7-inch vibrant OLED screen with enhanced dock audio.' },
  { title: 'Analogue Pocket Limited Pink Edition', category: 'Gaming', price: 27999, original_price: 34000, stock: 2, condition: 'Mint Sealed', description: 'FPGA handheld console compatible with Game Boy cartridges.' },
  { title: '1995 Sony Walkman WM-EX615 Restored', category: 'Vintage', price: 9999, original_price: 13500, stock: 1, condition: 'Restored', description: 'Recapped, new belt, brushed aluminum Japanese cassette deck.' },
  { title: 'Kodak Ektar H35 Half-Frame Film Cam', category: 'Vintage', price: 4499, original_price: 5499, stock: 7, condition: 'New Retro', description: '72 exposures per 36-frame 35mm roll in Sage Green.' },
];

const SEED_SHOWS = [
  {
    title: 'Midnight Sneaker Grail Drop 🔥',
    category: 'Sneakers',
    description: 'Live legit-checked Jordan 1, Dunks & NB 550 sudden-death steals starting at ₹999!',
    status: 'live',
    viewer_count: 428,
    is_featured: true,
    offsetMinutes: -20,
    sellerIdx: 0,
    productIdx: 1,
  },
  {
    title: 'Tech & Audio Flash Auctions ⚡',
    category: 'Electronics',
    description: 'Sealed Sony XM5, AirPods Pro 2 & Keychron Q1 Pro live camera unboxings.',
    status: 'live',
    viewer_count: 312,
    is_featured: true,
    offsetMinutes: -10,
    sellerIdx: 1,
    productIdx: 7,
  },
  {
    title: 'K-Beauty & Pink Finds Live 🩷',
    category: 'Beauty',
    description: 'Dyson Ceramic Pink Airwrap & Rare Beauty bundle drops with live giveaways!',
    status: 'live',
    viewer_count: 265,
    is_featured: false,
    offsetMinutes: -5,
    sellerIdx: 1,
    productIdx: 15,
  },
  {
    title: 'PSA 10 Pokemon & Labubu Break 🎴',
    category: 'Collectibles',
    description: 'Blind box pulls, graded slabs & Keith Haring Bearbrick 400% show.',
    status: 'upcoming',
    viewer_count: 94,
    is_featured: false,
    offsetMinutes: 120,
    sellerIdx: 0,
    productIdx: 13,
  },
  {
    title: 'Retro Gaming & Vintage Vault 🕹️',
    category: 'Gaming',
    description: 'Analogue Pocket Pink, PS5 Edge & restored 90s Sony Walkmans.',
    status: 'upcoming',
    viewer_count: 71,
    is_featured: false,
    offsetMinutes: 300,
    sellerIdx: 1,
    productIdx: 23,
  },
];

export async function initializeDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const statements = schemaSql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    await query(stmt);
  }

  ensureSampleMediaAssets(SEED_PRODUCTS, SEED_SHOWS);

  const existingUsers = await query('SELECT COUNT(*)::int AS count FROM users');
  if (existingUsers.rows[0].count > 0) {
    return;
  }

  console.log('[DB] Seeding SHOPON database...');
  const passwordHash = await bcrypt.hash('Shopon123!', 10);

  const buyerRes = await query(
    `INSERT INTO users (name, email, password_hash, role, avatar_url, bio, coins)
     VALUES ($1, $2, $3, 'buyer', $4, $5, 420) RETURNING *`,
    [
      'Aarav Mehta',
      'buyer@shopon.in',
      passwordHash,
      '/api/media/sample/product-1.svg',
      'Sneakerhead & live auction collector from Bengaluru',
    ]
  );
  const buyer = buyerRes.rows[0];

  const seller1Res = await query(
    `INSERT INTO users (name, email, password_hash, role, avatar_url, bio, shop_name, seller_verified, coins)
     VALUES ($1, $2, $3, 'seller', $4, $5, $6, true, 1250) RETURNING *`,
    [
      'Rohan Kapoor',
      'seller@shopon.in',
      passwordHash,
      '/api/media/sample/product-2.svg',
      'Top Sneaker & Collectible Live Seller on SHOPON',
      'KicksVault Live',
    ]
  );
  const seller1 = seller1Res.rows[0];

  const seller2Res = await query(
    `INSERT INTO users (name, email, password_hash, role, avatar_url, bio, shop_name, seller_verified, coins)
     VALUES ($1, $2, $3, 'seller', $4, $5, $6, true, 980) RETURNING *`,
    [
      'Zara Nair',
      'creator@shopon.in',
      passwordHash,
      '/api/media/sample/product-16.svg',
      'Tech, Beauty & Vintage Vault Live Drops',
      'Zara Live Studio',
    ]
  );
  const seller2 = seller2Res.rows[0];

  await query(
    `INSERT INTO users (name, email, password_hash, role, avatar_url, bio, shop_name, seller_verified, coins)
     VALUES ($1, $2, $3, 'admin', $4, $5, $6, true, 9999)`,
    [
      'SHOPON Ops Admin',
      'admin@shopon.in',
      passwordHash,
      '/api/media/sample/show-1.svg',
      'Platform Operations & Trust Team',
      'SHOPON HQ',
    ]
  );

  // Follow one seller by default for Exploring "Following" tab
  await query(
    'INSERT INTO follows (follower_id, seller_id) VALUES ($1, $2)',
    [buyer.id, seller1.id]
  );

  // Seed India addresses for buyer
  await query(
    `INSERT INTO addresses (user_id, full_name, phone, pin_code, address_line1, address_line2, city, state, label, is_default)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Home', true),
            ($1, $9, $10, $11, $12, $13, $14, $15, 'Work', false)`,
    [
      buyer.id,
      'Aarav Mehta',
      '+91 9876543210',
      '560038',
      '42, 100 Feet Road, Indiranagar',
      'Near Metro Station',
      'Bengaluru',
      'Karnataka',
      'Aarav Mehta',
      '+91 9845012345',
      '400001',
      '18, Ballard Estate, Fort',
      'Floor 4',
      'Mumbai',
      'Maharashtra',
    ]
  );

  // Seed 26 products
  const sellers = [seller1, seller2];
  const insertedProducts = [];
  for (let i = 0; i < SEED_PRODUCTS.length; i++) {
    const p = SEED_PRODUCTS[i];
    const seller = sellers[i % sellers.length];
    const imgUrl = `/api/media/sample/product-${i + 1}.svg`;
    const vidUrl = `/api/media/sample/demo-product-${i + 1}.mp4`;
    const res = await query(
      `INSERT INTO products (seller_id, title, description, category, price, original_price, stock, condition, images, video_url, is_auction_eligible, likes_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, true, $11) RETURNING *`,
      [
        seller.id,
        p.title,
        p.description,
        p.category,
        p.price,
        p.original_price,
        p.stock,
        p.condition,
        JSON.stringify([imgUrl]),
        vidUrl,
        24 + i * 7,
      ]
    );
    insertedProducts.push(res.rows[0]);
  }

  // Seed 5 live/upcoming shows
  const insertedShows = [];
  for (let i = 0; i < SEED_SHOWS.length; i++) {
    const s = SEED_SHOWS[i];
    const seller = sellers[s.sellerIdx];
    const pinnedProduct = insertedProducts[s.productIdx];
    const scheduled = new Date(Date.now() + s.offsetMinutes * 60 * 1000);
    const res = await query(
      `INSERT INTO live_shows (seller_id, title, category, description, thumbnail_url, room_name, status, scheduled_at, started_at, viewer_count, pinned_product_id, is_featured)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [
        seller.id,
        s.title,
        s.category,
        s.description,
        `/api/media/sample/show-${i + 1}.svg`,
        `shopon-room-${i + 1}`,
        s.status,
        scheduled,
        s.status === 'live' ? scheduled : null,
        s.viewer_count,
        pinnedProduct.id,
        s.is_featured,
      ]
    );
    insertedShows.push(res.rows[0]);
  }

  // Seed 6 live auctions (standard +5s anti-sniping & 1 sudden_death)
  const auctionSpecs = [
    { prodIdx: 1, showIdx: 0, start: 14999, current: 17500, minInc: 250, mins: 18, mode: 'standard' },
    { prodIdx: 0, showIdx: 0, start: 4999, current: 5800, minInc: 100, mins: 6, mode: 'sudden_death' },
    { prodIdx: 7, showIdx: 1, start: 16999, current: 18499, minInc: 250, mins: 14, mode: 'standard' },
    { prodIdx: 15, showIdx: 2, start: 29999, current: 32500, minInc: 500, mins: 22, mode: 'standard' },
    { prodIdx: 13, showIdx: 3, start: 15000, current: 16200, minInc: 200, mins: 45, mode: 'standard' },
    { prodIdx: 23, showIdx: 4, start: 19999, current: 21500, minInc: 300, mins: 60, mode: 'standard' },
  ];

  for (const a of auctionSpecs) {
    const prod = insertedProducts[a.prodIdx];
    const show = insertedShows[a.showIdx];
    const endsAt = new Date(Date.now() + a.mins * 60 * 1000);
    await query(
      `INSERT INTO auctions (product_id, show_id, seller_id, title, starting_price, current_bid, min_increment, mode, anti_snipe_seconds, status, ends_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'live', $10)`,
      [
        prod.id,
        show.id,
        prod.seller_id,
        prod.title,
        a.start,
        a.current,
        a.minInc,
        a.mode,
        a.mode === 'sudden_death' ? 0 : 5,
        endsAt,
      ]
    );
  }

  // Seed 8 Explore Reels
  const reelIndices = [1, 0, 7, 15, 11, 13, 21, 5];
  for (let i = 0; i < reelIndices.length; i++) {
    const prod = insertedProducts[reelIndices[i]];
    await query(
      `INSERT INTO reels (seller_id, product_id, caption, video_url, thumbnail_url, category, likes_count, comments_count, shares_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        prod.seller_id,
        prod.id,
        `${prod.title} — Swipe up or tap to bid live! #SHOPON #LiveDrop #${prod.category}`,
        prod.video_url,
        JSON.parse(JSON.stringify(prod.images))[0],
        prod.category,
        140 + i * 37,
        12 + i * 4,
        9 + i * 3,
      ]
    );
  }

  // Seed Orders across statuses for Profile "Your orders" badges
  const addrSnap = {
    full_name: 'Aarav Mehta',
    phone: '+91 9876543210',
    pin_code: '560038',
    address_line1: '42, 100 Feet Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
  };
  const orderSeeds = [
    { prod: insertedProducts[6], status: 'to_pay', payStatus: 'pending', source: 'auction_win', tracking: '' },
    { prod: insertedProducts[11], status: 'to_ship', payStatus: 'paid', source: 'buy_now', tracking: 'SHPIN884201' },
    { prod: insertedProducts[2], status: 'to_receive', payStatus: 'paid', source: 'cart', tracking: 'BLUEDART992104' },
    { prod: insertedProducts[17], status: 'to_review', payStatus: 'paid', source: 'buy_now', tracking: 'DELHIVERY77412' },
  ];
  for (const o of orderSeeds) {
    await query(
      `INSERT INTO orders (order_number, buyer_id, seller_id, address_snapshot, items, total_amount, payment_method, payment_status, status, tracking_number, source)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, 'Test Mode UPI', $7, $8, $9, $10)`,
      [
        generateOrderNumber(),
        buyer.id,
        o.prod.seller_id,
        JSON.stringify(addrSnap),
        JSON.stringify([
          {
            product_id: o.prod.id,
            title: o.prod.title,
            price: Number(o.prod.price),
            quantity: 1,
            image: JSON.parse(JSON.stringify(o.prod.images))[0],
          },
        ]),
        o.prod.price,
        o.payStatus,
        o.status,
        o.tracking,
        o.source,
      ]
    );
  }

  // Seed Challenges
  const challengeSeeds = [
    { slug: 'first-bid', title: 'Swipe-to-Bid Rookie', description: 'Place 1 live bid on any SHOPON auction', reward_coins: 100, target_count: 1, action_type: 'bid' },
    { slug: 'follow-creators', title: 'Creator Supporter', description: 'Follow 2 live sellers in Explore or Shows', reward_coins: 150, target_count: 2, action_type: 'follow' },
    { slug: 'enter-giveaway', title: 'Lucky Dropper', description: 'Enter any live giveaway draw', reward_coins: 75, target_count: 1, action_type: 'giveaway' },
    { slug: 'complete-order', title: 'Instant Collector', description: 'Complete 1 checkout order on SHOPON', reward_coins: 250, target_count: 1, action_type: 'order' },
  ];
  for (const c of challengeSeeds) {
    await query(
      `INSERT INTO challenges (slug, title, description, reward_coins, target_count, action_type)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [c.slug, c.title, c.description, c.reward_coins, c.target_count, c.action_type]
    );
  }

  // Seed Giveaways
  const giveawaySeeds = [
    {
      seller: seller1,
      show: insertedShows[0],
      title: 'FREE Nike Dunk Panda Giveaway!',
      prize: '1x Deadstock Nike Dunk Low Panda (Winner picks UK size)',
      img: '/api/media/sample/product-1.svg',
      mins: 35,
    },
    {
      seller: seller2,
      show: insertedShows[1],
      title: 'AirPods Pro 2 Creator Drop',
      prize: 'Brand new sealed AirPods Pro 2 USB-C shipped free anywhere in India',
      img: '/api/media/sample/product-9.svg',
      mins: 50,
    },
    {
      seller: seller2,
      show: insertedShows[2],
      title: 'Pink Laneige + Rare Beauty Box',
      prize: 'Curated Pink K-Beauty & Blush bundle worth ₹5,798',
      img: '/api/media/sample/product-17.svg',
      mins: 90,
    },
  ];
  for (const g of giveawaySeeds) {
    await query(
      `INSERT INTO giveaways (seller_id, show_id, title, prize_description, image_url, status, ends_at)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)`,
      [g.seller.id, g.show.id, g.title, g.prize, g.img, new Date(Date.now() + g.mins * 60 * 1000)]
    );
  }

  console.log('[DB] SHOPON seed completed.');
}

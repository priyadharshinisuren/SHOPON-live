# SHOPON — Mobile + Web Live Video Shopping & Instant Auctions

A production-ready mobile-first & responsive web platform featuring Pink **SHOPON** branding, `TikTok Sans` typography, `#FE2C55` TikTok red / `#FF2D78` pink / black & white palette, real-time Socket.IO auctions, LiveKit WebRTC camera broadcasting, vertical MP4 Reels, India Address Book validation, and an RBAC Admin Operations Dashboard.

## Architecture
- **Backend (`shopon/backend`)**: Node.js, Express, PostgreSQL (`pg` + SQL schema & seed, with optional `PG_FALLBACK=memory` via `pg-mem`), JWT + `bcryptjs` auth, Socket.IO real-time auction engine, `livekit-server-sdk` + built-in WebRTC signaling fallback, `multer` multipart image/MP4 uploads with HTTP 206 byte-range streaming.
- **Frontend (`shopon/frontend`)**: React 18, Vite, Tailwind CSS, `lucide-react`, `socket.io-client`, `livekit-client`, PWA manifest + Capacitor Android config (`capacitor.config.json`).

## Demo Accounts (Password: `Shopon123!`)
- **Buyer**: `buyer@shopon.in`
- **Seller / Creator**: `seller@shopon.in` or `creator@shopon.in`
- **Admin**: `admin@shopon.in`

## Quick Start
1. **Start PostgreSQL & LiveKit (optional)** via Docker Compose:
   ```bash
   docker compose up -d
   ```
   *(Or run locally with PostgreSQL / `PG_FALLBACK=memory` in `.env`.)*
2. **Install dependencies**:
   ```bash
   npm run install:all
   ```
3. **Run Backend & Frontend**:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
4. **Build Frontend for Production / Android Capacitor**:
   ```bash
   npm run build
   ```
5. **Run Backend Integration Tests**:
   ```bash
   npm run test:backend
   ```

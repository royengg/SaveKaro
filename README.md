# SaveKaro

A community-driven deal aggregation platform that helps Indians find the best discounts on electronics, fashion, gaming, and more — from Amazon, Myntra, and beyond.

## Features

- **Deal Aggregation**: Automatically scrapes deals from Reddit
- **Smart Filtering**: Filter by category, store, discount percentage, region
- **Community Voting**: Upvote/downvote the best deals
- **Comments**: Discuss deals with nested replies
- **Save Deals**: Bookmark deals for later
- **Price History**: Track price changes over time
- **Notifications**: Email alerts for hot deals
- **User Submissions**: Submit your own deals
- **Gamification**: Leaderboards, badges, and community challenges

## Tech Stack

### Backend

- **Runtime**: Bun.js
- **Framework**: Hono
- **Database**: PostgreSQL + Prisma ORM
- **Cache / Queues**: Redis (rate limiting, caching, BullMQ)
- **Auth**: Google OAuth (Arctic) + JWT (access + refresh tokens)
- **Email**: Resend
- **Logging**: Pino + request ID correlation
- **Product Analytics**: PostHog server events with consent propagation

### Frontend

- **Framework**: React + TypeScript
- **Build**: Vite
- **Styling**: TailwindCSS v4 + shadcn/ui
- **State**: Zustand (in-memory auth, no localStorage tokens)
- **Data Fetching**: TanStack Query
- **Routing**: React Router (with protected routes)
- **UI**: lucide-react, react-masonry-css
- **Behavior Analytics**: PostHog page journeys, typed events, and privacy-masked replay

## Project Structure

```
SaveKaro/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── lib/          # prisma, redis, jwt, cache, logger
│   │   ├── middleware/   # auth, rateLimiter, validate, requireAdmin, requestId
│   │   ├── routes/       # auth, deals, users, categories, comments, notifications, gamification, alerts
│   │   ├── schemas/      # Zod validation schemas
│   │   ├── services/     # Reddit scraper, notifications, gamification, affiliate links, alert matching, job queues, title classifier, bootstrap
│   │   └── index.ts      # Entry point
│   ├── entrypoint.sh     # Migration + startup script
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── public/
│   │   ├── favicon.svg
│   │   └── manifest.json
│   ├── src/
│   │   ├── components/   # UI components, ErrorBoundary, ProtectedRoute
│   │   ├── hooks/        # React Query hooks
│   │   ├── lib/          # API client (auto-refresh tokens)
│   │   ├── pages/        # Home, Explore, DealDetail, Leaderboard, Admin, Notifications, PriceAlerts, SavedDeals, Settings, SubmitDeal, Categories
│   │   ├── store/        # Zustand stores (auth, filters)
│   │   └── App.tsx
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── docker-compose.yml
└── README.md
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) v1.0+
- PostgreSQL 16+
- Redis 7+ (optional for development)
- Google OAuth credentials
- Reddit API credentials
- Resend API key (optional, for emails)

### Environment Setup

```bash
# Backend
cp backend/.env.example backend/.env
# Frontend
cp frontend/.env.example frontend/.env
```

Fill in your credentials. **Critical**: `JWT_SECRET` and `REFRESH_SECRET` must be set in production (the app will crash without them).

For production analytics configuration, consent verification, dashboards, and
the Umami transition, follow [docs/posthog-production-setup.md](docs/posthog-production-setup.md).

### Development

```bash
# Install all workspace dependencies from the repository root
bun install --frozen-lockfile

# Start Postgres + Redis
docker compose up postgres redis -d

# Backend
cd backend
bunx prisma migrate dev
bun run dev

# Frontend (in a new terminal, from the repository root)
cd frontend
bun run dev
```

Open http://localhost:5173

For the Android/iOS Expo app, see [MOBILE.md](MOBILE.md). The web, API and
mobile packages share the root `bun.lock`; install dependencies from the root.

### Production (Docker Compose)

```bash
# Set all env vars (see backend/.env.example)
docker compose up --build -d
```

The frontend build pre-renders public content and writes `sitemap-pages.xml`
and `llms.txt`. The API renders public deal documents and `sitemap-deals.xml`
from the database. Deploy the frontend and API together when changing this
document format. For a separate deployment topology, set the API's
`WEB_DOCUMENT_TEMPLATE_URL` to the matching frontend's `/_application.html`.
Compose uses `http://frontend/_application.html` by default and sets the
canonical site origin for both services from `FRONTEND_URL`.

## License

MIT

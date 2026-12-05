# SaveKaro

SaveKaro helps shoppers in India find and share online deals.

Configure your development Postgres URL using [the backend environment example](backend/.env.example). From the repository root, run:

```sh
bun install --frozen-lockfile
bun run --cwd backend db:migrate
bun run dev:api
# In another terminal
bun run dev:web
```

Run `bun run test:transitions` for service-free tests. Add `--redis` to run the Redis integration tests against a disposable socket. Deploy matching frontend and API revisions.

MIT

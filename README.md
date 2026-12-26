# Sports Auction

Sports Auction is a self-hosted desk for in-person sports drafts. An organizer runs player draws and records confirmed bids. Spectators can follow the results in a read-only browser view.

The app tracks team budgets, roster limits, eligibility, and separate competition rounds. It supports result corrections and exports. The demo seeds fictional teams and numbered players.

## Run the demo

Use Node.js 24.13 or later and npm.

```sh
npm ci
npm run setup
npm run dev
```

Open http://localhost:3000 for the public view and http://localhost:3000/admin for the organizer desk. Setup saves the local password in the ignored file `.data/admin-credentials.txt`. Keep that file private.

## Deploy

Run `npm run build` and `npm start`. See `.env.example` for settings. Use persistent storage for SQLite and local uploads, and put the app behind an HTTPS reverse proxy with the public origin configured. For a real event, review the public profile fields, obtain permission for published photos and details, and replace the demo privacy and terms pages with the organizer's policies.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run test:production
```

## License

MIT. Bundled fonts are licensed under their included SIL Open Font License notices.

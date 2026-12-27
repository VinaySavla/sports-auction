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

## Back up and restore SQLite

For an installation that stores its database and uploads in `DATA_DIR`, set
`DATA_DIR` and `BACKUP_DIR` to absolute paths in the shell that runs the backup.
Keep `BACKUP_DIR` outside `DATA_DIR` and restrict access to the snapshots. They
contain the database and uploaded images. Coordinate backups with a pause in
upload activity so the database and copied uploads reflect the same event state.

```sh
DATA_DIR=/var/lib/sports-auction BACKUP_DIR=/srv/auction-backups npm run backup
```

The command prints the path to a verified snapshot. `BACKUP_KEEP` controls how
many verified snapshots to retain and defaults to 12.

To recheck a trusted snapshot after copying it to another drive, run the
checksum and SQLite integrity checks without creating a restore directory.

```sh
npm run backup -- --verify /srv/auction-backups/SNAPSHOT
```

To rehearse recovery, substitute the printed snapshot path and choose an
absolute destination directory that does not yet exist. The restore verifies the
snapshot, copies it into the new directory, and clears saved login sessions.

```sh
npm run restore -- /srv/auction-backups/SNAPSHOT /var/lib/sports-auction-recovery
```

To recover an earlier state retained in the snapshot, append either
`--revision=N` or `--at=ISO_DATE`. Start a separate instance with `DATA_DIR`
pointing to the recovery directory and verify the expected auction results and
player images before using the recovered data for an event.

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

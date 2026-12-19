# Maintenance

Steps for developers to ship a release to the production instance of the laboratory (Coolify, server `unlpdev1`). Other installations have their own procedure.

> [!WARNING]
> Never run `pnpm db:init` with production variables set: it deletes `.local/` and seeds the database with the development data.

## Redeploy the app

1. Open a PR to `main`.
2. Merge it. Coolify deploys the app on its own.
3. In Coolify, open `plateunlp` → **Deployments** and check that the latest one (source `Webhook`) is `Success`.
4. Open <https://plate.unlp.dev> and check that it loads.

## Migrate the database

Only when the release adds files to `db/migrations/`. Redeploying `plateunlp-db` does not apply migrations. Do it right after the merge: until then the new app expects columns that do not exist.

1. In Coolify, open `plateunlp-db` and **Stop** it.
2. In Coolify, open **Servers** → `unlpdev1` → **Terminal** and back up the data:
   ```bash
   sudo cp -a /data/plateunlp/libsql /data/plateunlp/libsql.bak-$(date +%F) && sudo du -sh /data/plateunlp/libsql*
   ```
   Both sizes must match. The uploads (`/data/plateunlp/uploads`) are not touched by a redeploy.
3. **Start** `plateunlp-db` and check that it answers:
   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://db-plate.unlp.dev/health
   ```
   It must print `200`.
4. In your terminal, load the token. Paste the `DATABASE_TOKEN` of `plateunlp` → **Environment Variables** (it is not echoed):
   ```bash
   read -s DATABASE_TOKEN
   ```
   ```bash
   export DATABASE_TOKEN
   ```
5. Apply the migrations from a checkout that has them:
   ```bash
   DATABASE_URL=libsql://db-plate.unlp.dev pnpm db:migrate
   ```
   It must end with `migrations applied successfully!`.
6. Check the result:
   ```bash
   curl -s https://db-plate.unlp.dev/v2/pipeline -H "Authorization: Bearer $DATABASE_TOKEN" -H 'Content-Type: application/json' -d '{"requests":[{"type":"execute","stmt":{"sql":"SELECT count(*) FROM __drizzle_migrations"}},{"type":"close"}]}'
   ```
   The count must equal the number of entries in `db/migrations/meta/_journal.json`.
7. Open <https://plate.unlp.dev> and check a plate: open it and run **Autodetect**.
8. Remove the token from your terminal:
   ```bash
   unset DATABASE_TOKEN
   ```

To roll back, **Stop** `plateunlp-db`, rename `/data/plateunlp/libsql`, copy the backup in as `/data/plateunlp/libsql` and **Start** it again.

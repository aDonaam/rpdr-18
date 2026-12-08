This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/pages/api-reference/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `pages/index.js`. The page auto-updates as you edit the file.

[API routes](https://nextjs.org/docs/pages/building-your-application/routing/api-routes) can be accessed on [http://localhost:3000/api/hello](http://localhost:3000/api/hello). This endpoint can be edited in `pages/api/hello.js`.

The `pages/api` directory is mapped to `/api/*`. Files in this directory are treated as [API routes](https://nextjs.org/docs/pages/building-your-application/routing/api-routes) instead of React pages.

## Preparing image previews

Use Node.js 24 and run `npm ci` when setting up the repository. When adding or replacing images, save the originals in the usual season directories under `public/drag-race/<franchise>/<season>/`. The utility discovers images under `looks/` and `queens/`, plus season-root `logo.*` assets. It accepts JPEG, PNG, WebP and AVIF. Existing catalog references and full-size links use the original URLs.

Run these commands from the repository root in PowerShell.

```powershell
npm run images:prepare
npm run images:prepare -- --check
git add -A -- public/drag-race public/image-previews lib/imagePreviews.generated.json
```

Review the staged content, then commit it through the usual Git workflow. Include the generated manifest and previews with the originals so each deployment can serve the matching versions. Preparation reads each original and compares a fingerprint of its bytes and encoding settings. It encodes new or changed images and repairs missing variants. It reports generated, updated, skipped and failed assets. If a run is interrupted and leaves `lib/.image-preparation.lock`, remove that marker after the preparation process exits, then rerun the command.

Preparation reports obsolete derivatives from replaced or removed originals. After reviewing the count, run `npm run images:prepare -- --prune` to remove generated files absent from the new manifest. Preview files live under `public/image-previews/<first-two-hash-characters>/<hash>-<width>.webp`. Preparation handles this layout automatically. Pruning is confined to generated names in the matching shard or former flat directory and runs after successful preparation. The optional `--check` is read-only. It reports missing or outdated outputs and returns a failure for those conditions. `npm run build` runs this check automatically and leaves encoding to the content administration step.

| Asset | Widths in pixels | Encoding |
| --- | --- | --- |
| Runway photos | 128, 320, 640, 960 | WebP quality 86. The smallest variant serves editor previews, and the larger variants cover cards and carousels at higher pixel densities. |
| Queen portraits and thumbnails | 64, 128, 192, 256, 384 | WebP quality 88 with full-quality alpha. The sizes cover 32–60 CSS px thumbnails and 96–120 CSS px portraits. |
| Season logos | 120, 240, 360 | Lossless WebP for lettering and transparency at the navbar's 90–120 CSS px widths. |

Preparation applies EXIF orientation, converts to sRGB, and resamples with Lanczos3. It preserves the whole image and caps widths at the original resolution. A native-size candidate uses the original when that file is already smaller. Animated sources use their original URLs.

The shared preview component supplies responsive sources, preserves the existing image boxes and retries the original URL on a derivative error. Galleries and editor catalogs defer offscreen images. A gallery gives high fetch priority to its first look, and a featured carousel readies its next slide at low priority after the active image is decoded. The normal CSS controls image cropping and position.

Versioned previews are static public files with a one-year immutable cache header. The originals use Next.js's default public-file caching. Vercel serves both as static assets through the existing Git deployment. The full image library exceeds Vercel Hobby's 100 MB CLI source-upload limit, so continue using the connected repository workflow. [Vercel deployment limits](https://vercel.com/docs/limits#static-file-uploads)

### Long-term image storage

The planned catalog covers at least 30 seasons, including 19 US main seasons and 11 US All Stars seasons. At the #8B release, 935 originals take 389.7 MB and 3,747 previews take 228.5 MB. The manifest is 110 KB raw. The tracked snapshot grows from about 390 MB to 619 MB, and the pre-release objects reachable from `master` occupy about 407 MB on disk. Completed Seasons 15–18 and the heavier Season 19 promo assets put projected image output at **3.5–5.1 GB** for 30 seasons. Future source sizes and season coverage will affect that estimate.

Review actual Vercel usage when images approach **2.5 GB per deployment** or the Hobby team reaches **7–8 GB of Deployment Storage**. Hobby includes 10 GB across the team. Retained deployments contribute to usage, and the public documentation leaves the treatment of identical assets across deployments unspecified. Use the team's Usage dashboard to measure the effect of actual deployments. At the review thresholds, consider separating media storage from application deployments while preserving image URLs and delivery behavior. [Vercel Deployment Storage](https://vercel.com/docs/deployment-storage)

Pruning removes obsolete previews from the current tree and future build output. Older commits retain any previews and originals they reference, so pruning by itself leaves historical Git storage in place.

## Client-side route synchronization

Whenever navigation completes, every route-dependent element must reflect the destination URL on the first render with its data. This applies to links, programmatic navigation, browser back and forward, and rapid navigation between URLs that reuse the same Next.js page component. A refresh must never be required.

Render route identity, content, theme, and derived statistics from the current page props and session. Keep editable or locally updated data scoped to its owning entity and server snapshot, and cancel or ignore async results from superseded snapshots. Preserve session state and route-independent preferences across navigation. Use narrow identity keys only for local state whose lifetime belongs to a specific entity, such as a profile editor draft.

When changing a dynamic route or shared component, verify navigation between distinct parameters on the same route template, including visits to empty destinations. Check browser history and overlapping requests, and confirm that headings, links, statistics, and ownership controls agree with the destination.

## Authentication and voting rollout

The production site serves `https://www.donaam.app`. The apex redirects there. Set the origin to the host that actually serves the app so browser writes and host-only cookies use the same origin. Vercel runs the Pages API on Node.js 24.x, pinned in `package.json`. The app uses Node's asynchronous Argon2id and a dedicated Supabase PostgreSQL connection for authentication and vote writes.

### Environment

| Variable | Value |
| --- | --- |
| `AUTH_ORIGIN` | `https://www.donaam.app` for production. Standard Git previews default to their Vercel branch URL. Development defaults to `http://localhost:3000`. |
| `AUTH_DATABASE_URL` | Server-only Supabase **transaction pooler** URL for `rr_auth_backend`, with username `rr_auth_backend.<project-ref>` on the shared pooler, port `6543`, and the role's URL-encoded password. Keep the URL out of source control and use TLS. |
| `AUTH_DATABASE_CA` | Server-only CA PEM. In Supabase, open **Database Settings → SSL Configuration**, download `prod-ca-2021.crt`, then paste the full file into the Vercel variable, including the `BEGIN` and `END CERTIFICATE` lines and actual line breaks. Set it for Preview and use the production project's downloaded CA when configuring Production. The driver verifies the certificate chain and pooler hostname. [Supabase SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement) |
| `AUTH_THROTTLE_SECRET` | Server-only 64-character hex string from 32 random bytes. Use a separate secret per environment. Rotating it resets the effective rate-limit and known-source buckets. |
| `AUTH_LOCAL_DB_INSECURE` | Set to `1` only for a local PostgreSQL instance on loopback without TLS. The app accepts this override only in development and only for loopback database hosts. |

Keep the existing Supabase settings for public catalog and vote reads and server-rendered pages. Production previews and local tests should use isolated data and credentials. Keep authentication request bodies, cookies, SQL bind parameters, and query results out of application or tracing capture. The legacy verifier gets a nonce-bound proof through a parameterized private connection. The stored legacy PIN stays inside PostgreSQL. A captured proof and nonce could still be used to guess a short PIN offline, so verify parameter logging with synthetic inputs before enabling production sign-in.

### Supabase and Vercel steps

1. Run [`auth_permissions_inspection.sql`](sql/proposals/auth_permissions_inspection.sql) in the Supabase SQL Editor. Check the existing public vote-read policy, the vote upsert index, and the role memberships. If needed, check case-insensitive collisions without printing account data with `select count(*) from (select lower(username) from public.users group by 1 having count(*) > 1) as collisions;`. The preparation script also checks under a lock and rolls back on a collision.
2. Rehearse the complete sequence on an isolated database with synthetic accounts. In production, apply [`01_auth_prepare.sql`](sql/proposals/01_auth_prepare.sql) first. This adds the private objects and keeps the new login and vote routines gated. The old deployment can still run until the cutover.
3. Set the generated backend-role password interactively in a trusted admin `psql` session using `\password rr_auth_backend`. In the SQL Editor run `alter role rr_auth_backend login;`. Use the transaction pooler connection details from Supabase's Connect panel to assemble `AUTH_DATABASE_URL`. Set that URL, the throttle secret, and the canonical origin in Vercel's Production environment. Leave the project on Node.js 24.x. Check the exact role and TLS connectivity in the isolated rehearsal first.
4. Build the new release and test it as a protected preview with isolated data. Check sign-in and logout, renewal after advancing a fixture's cookie issuance timestamp, two-browser revocation, owner-only vote insert/change, and public catalog and leaderboard reads. Verify a browser request to the API uses the canonical host and that the Vercel-controlled source header is present. Keep the production alias on the existing release during this check.
5. In the production cutover window, run [`02_auth_cutover.sql`](sql/proposals/02_auth_cutover.sql), then promptly promote the new release in Vercel. Expect a brief sign-in and voting interruption while the old release remains on the production alias. This ordering closes the old database path before any new sessions or PIN upgrades can occur. Audit old deployment URLs and skew routing and protect or retire deployments with the old handlers. The ACL cutover removes their direct access to PINs and vote writes even if a URL survives. If the script reports unexpected effective privileges, the transaction rolls back. Inspect their grant source before proceeding. The SQL Editor retains administrative access.
6. Verify public reads and the new permission state with the inspection SQL. Check that only a verified session can vote and that logging stays redacted. Existing members sign in once with their same username and PIN. Use [`auth_admin_queries.sql`](sql/proposals/auth_admin_queries.sql) to monitor aggregate progress. Remove the legacy verifier in a later release when the remaining count reaches zero. Former manual scripts using `service_role` for writes to `users` or `votes` will fail after cutover. Use SQL Editor for administrative work on those tables.

### Operations and rollback

- The 365-day cookie renews about once per day during authenticated use. The application has no session expiry. A signed-in browser that loses its cookie needs to sign in again. An administrator can list `session_id, created_at, cookie_issued_at` for a known `user_id` in `rr_private.sessions` and delete by `session_id` to revoke one session or by `user_id` to revoke all of that user's sessions. The credential-change trigger also revokes sessions whenever the stored PIN or scheme changes. A lost browser cookie leaves its session row for explicit cleanup because the server cannot detect cookie deletion.
- Throttling starts with a 30-attempt-per-minute source budget. Account cooldown is zero for the first ten reservations, then 2 seconds through 20, 5 seconds through 50, 15 seconds through 100, and 60 seconds for sustained attempts thereafter. A recently successful account and source pair has a separate account cooldown to reduce targeted denial of service and remains subject to the source budget and full PIN verification. Account state decays after 30 minutes, and rejected requests do not extend its cooldown. Shared addresses can experience a temporary source cooldown. Administrative cleanup may delete expired throttle and known-source rows.
- Keep the post-cutover grants and use a secure release that understands both credential schemes for any rollback. If that release is unavailable, pause protected endpoints with `update rr_private.rollout set enabled = false where singleton;`, fix the issue, then set `enabled = true` with the cutover grants in place. An Argon2id upgrade cannot be reversed, and a database restore can lose later votes. Avoid rolling back to a release with the request-controlled vote identity.

### Account provisioning and PIN resets

1. On a trusted computer with Node.js 24, run `node scripts/hash-pin.mjs` in a private interactive terminal. Type the PIN twice at the hidden prompts. Leading zeros are preserved. The helper uses the same Argon2id format as sign-in and prints only the salted verifier. Keep terminal recording and clipboard history off, treat the verifier as sensitive, and clear it from the clipboard after use. Share the PIN through a private channel.
2. As the database administrator, use one of the following statements. Substitute the generated `$argon2id$…` verifier for the hash placeholder. SQL Editor history may retain the verifier, so prefer a private `psql` session with `\set HISTFILE /dev/null` (`\set HISTFILE NUL` on Windows). Keep statement/bind capture off for the operation, and avoid printing query results that contain credential fields. Use a new verifier even when setting the same PIN again so the credential-change trigger runs.

```sql
-- New account. The case-insensitive username index rejects duplicates.
insert into public.users (user_id, username, pin_hash, pin_scheme, created_at, last_login)
values (gen_random_uuid(), 'NewMember', '<Argon2id verifier>', 'argon2id', now(), now())
returning user_id, username;

-- Reset only the verified user's credential. The trigger revokes all sessions.
update public.users
set pin_hash = '<new Argon2id verifier>', pin_scheme = 'argon2id'
where user_id = '<verified user UUID>'::uuid
returning user_id, username;
```

Verify that the operation returns exactly one intended account. Use `argon2id` for all new accounts and resets. The reset keeps the member's UUID and votes, and the browser must sign in again.

### Hosted preflight on Hobby

The entire Vercel **Preview** environment targets `runway-review-test`. Production still tracks `master` and Production and Development keep their existing database settings. Use `auth-preflight` as the Git preview branch with **Vercel Authentication → Standard Protection**. The test database already has the fixture and both auth SQL scripts applied. The steps below record the setup order for a fresh test project. [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)

1. In the **test** Supabase SQL Editor, run [`auth_hosted_fixture.sql`](sql/proposals/auth_hosted_fixture.sql) once on an empty database. It creates the catalog, account and vote tables, explicit grants and policies, and synthetic fixtures. To repeat from the pre-migration state, start with a fresh isolated database.
2. Run [`auth_permissions_inspection.sql`](sql/proposals/auth_permissions_inspection.sql) for the baseline. Then run [`01_auth_prepare.sql`](sql/proposals/01_auth_prepare.sql).
3. Set `rr_auth_backend`'s **test-only** password using `\password rr_auth_backend` in an admin `psql` session. In the test SQL Editor, run `alter role rr_auth_backend login;`.
4. Run [`02_auth_cutover.sql`](sql/proposals/02_auth_cutover.sql) on the test project. Rerun the permission inspection and run [`auth_admin_queries.sql`](sql/proposals/auth_admin_queries.sql). Expect 10 legacy accounts initially and two converted after signing in with both accounts below.
5. Configure the project-wide Preview environment using the table below. Clear any branch-specific overrides for these variables. Under **Settings → Environment Variables**, enable **Automatically expose System Environment Variables**. Go to the generated **branch URL** after the first `auth-preflight` Git deployment. The app builds its exact origin from `VERCEL_BRANCH_URL`, so no initial deployment is needed to discover a URL for `AUTH_ORIGIN`. Use that same branch URL for later commits so cookies and same-origin checks use one host. [Vercel branch URLs](https://vercel.com/docs/deployments/generated-urls) · [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)

| Vercel Preview variable | Test-only value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `runway-review-test` Data API project URL |
| `SUPABASE_URL` | Same test project URL, for server-side reads |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Test project's publishable key or legacy `anon` key |
| `SUPABASE_SERVICE_ROLE_KEY` | Test project's server-side secret key or legacy `service_role` key |
| `AUTH_DATABASE_URL` | Test transaction pooler URL for `rr_auth_backend.<test-project-ref>` |
| `AUTH_DATABASE_CA` | Full multiline PEM from the test project’s `prod-ca-2021.crt` |
| `SUPABASE_PREVIEW_PROJECT_REF` | The test project’s 20-character reference from its dashboard or API URL. The build uses it to check both Data API URLs and the pooler role. |
| `AUTH_THROTTLE_SECRET` | Separate test secret, 32 random bytes encoded as 64 hex characters |
| `AUTH_ORIGIN` | Leave unset for Preview so the app uses `VERCEL_BRANCH_URL`. Keep the explicit production origin when configuring Production. |

Leave `AUTH_LOCAL_DB_INSECURE` unset on Vercel.

`NEXT_PUBLIC_SCRIPT_URL` has no repository references. Remove it from Preview. If it is retained for an external integration, scope it to the environments that actually use it. Git-based Vercel builds do not receive the local, ignored `.env.local`. The site reads the configured Supabase URLs without a hardcoded production fallback. The Preview build checks that both API URLs and the restricted pooler login point to the configured test reference. Use that project's keys as a pair with its URLs.

| Synthetic username | Legacy PIN |
| --- | --- |
| `FixtureNova` | `004271` |
| `FixtureVela` | `008613` |

Start at `/drag-race`, then check `/drag-race/us/18` and its `/looks`, `/categories/fixture-metallics`, `/queens/nova-fixture`, and `/users/FixtureNova` routes. Season 17 has independent data. In season 18, **The Silver Orbit** has 10 synthetic votes for the existing community Featured Looks display, while **The Paper Crown** starts with zero votes for testing vote creation. Use separate browser profiles to test voting and revocation independently.

This is a functional fixture. It reproduces the observed pre-cutover `users` and `votes` table grants, RLS behavior, and unique keys. The repository and available metadata do not establish exact catalog ACLs and policy definitions or all column defaults, secondary indexes, checks, triggers, and foreign-key actions. The fixture supplies compatible catalog definitions and leaves out import staging and unrelated database objects.

- Local verification already covered the SQL cutover, credential conversion, cookie issuance and renewal logic, vote ownership, and revocation. In the hosted preview, check Supavisor TLS and the restricted role, the real browser `Secure` cookie and origin checks, Vercel's trusted source header and shared throttling, and public season, profile, All Looks, category, and queen pages against the hosted Data API after cutover. A single preview can cover all of these; a paid branch database is unnecessary. If no free project slot is available, keep the database checks local and defer hosted integration until an isolated project is available.
- Check role/TLS independently with the same preview pooler host and username using an interactive password prompt (`psql -W` with `sslmode=verify-full` and a trusted CA). Keep the password out of the command line. `\conninfo` should report TLS, and `select current_user, count(*) from rr_private.read_session(null::bytea);` should report `rr_auth_backend` and zero rows after preview cutover. To exercise the deployed connection with zero PIN-derived inputs, use a fresh protected-preview browser profile. On the exact preview origin, set a synthetic noncredential cookie and send a session check as shown below. Inspect the response status and `Set-Cookie` in browser DevTools without copying any values into logs. `401` **with a clearing `Set-Cookie`** confirms the route reached the database and found no session. A bare `401` means the cookie did not reach the handler. `503` means the database, role grants, or cutover gate still needs checking. Then use a synthetic account for the hosted login and vote smoke test. Check the production pooler separately after preparation with the same interactive method and `select current_user, has_function_privilege(current_user, 'rr_private.read_session(bytea)', 'EXECUTE');`. This checks role and access before the cutover gate opens.

```js
document.cookie = `__Host-rr_session=${"A".repeat(43)}; Secure; Path=/; SameSite=Lax`;
await fetch("/api/rr-session", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: "{}",
});
```

This project uses [`next/font`](https://nextjs.org/docs/pages/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn-pages-router) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/pages/building-your-application/deploying) for more details.

# Runway Review statistical contract and #8D verification

The source of a ballot is `public.votes`. Its unique key is `(look_uuid, user_id)`. The authenticated writer replaces the value at that key. A changed vote remains one vote. A valid record has a voter, a current look and a TOOT or BOOT value after trimming surrounding whitespace and ignoring case. The current category determines the look's season. Category and queen grouping use database IDs. Display names and image paths do not identify a ballot or a group.

In the table, **approval** means the number of valid TOOTs divided by TOOTs plus BOOTs in the stated population. Pooling adds these integers across looks. A zero denominator has no percentage. Competition rank is one plus the number of eligible entries strictly ahead. Secondary order determines presentation within a tie. Count inputs and accumulated totals must be safe integers. The comparator promotes operands to BigInt before multiplication. Display rounds the integer fraction half up, to whole percentages on look cards and one decimal elsewhere.

## Measures

| Display | Population and calculation | Rank, ordering and empty behavior |
| --- | --- | --- |
| Public overall season approval | Every valid vote on a current look in the season | Compare pooled approval across voted seasons of all franchises. Exact ties share competition rank. Zero votes show zero count and unavailable percentage without a rank. |
| Personal overall season approval | Viewed user’s valid season votes | Same calculation restricted to that user and to voted seasons in the destination franchise. Preserve the possessive rank wording. |
| Public queen leaderboard | Season appearances with looks. Pool votes on their looks. | Descending approval, then more votes, then alphabetical appearance display name. Represented unvoted groups share the last leaderboard rank and display “no votes yet”. |
| Personal queen leaderboard | Entire season queen roster, including queens with no looks or no votes from the viewed user | Same ordering and zero-vote treatment as the public leaderboard. |
| Public category leaderboard | Categories represented by looks in the active season. Pool all valid ballots on those looks. | Descending approval, then more votes, then category display name. Represented unvoted categories appear last. |
| Personal category leaderboard | Categories with at least one valid vote from the viewed user | Same ordering. An empty personal ballot yields an empty category list. |
| Public users | One row per user with at least one valid season vote. Show their number of valid votes and pooled approval. | Descending vote count, then alphabetical username. The table has no numbered rank. |
| Bias queen | Among queens the user voted on, choose highest personal approval, then lowest pooled public approval for that season queen, then alphabetical appearance display name. The voter contributes to the public counts. | One valid personal vote is sufficient. No candidate produces no favorite. |
| Individual look | TOOTs and total valid voters on that look. The signed-in voter’s latest ballot supplies their button and review state. | No votes show “No votes yet”. The TOOT and BOOT buttons remain session-authorized. |
| All Looks | Public approval pooled over the season’s cards. Personal approval pools only the verified viewer’s ballots on those cards. | Chronological order uses category sequence, look sequence, appearance name and look ID. Highest Approval uses the exact fraction, then more voters, then chronology. Missing sequences use the established fallback of 999. Unvoted cards follow measured cards. |
| Queen and category detail | Pool the current group’s look counts for public approval and the verified viewer’s ballots for personal approval. Rank against represented groups of the same kind in the season. Only voted groups can rank. | An unvoted detail group shows no rank, as requested. The “of N” label retains the number of represented groups, including unvoted groups. Queen card ties use category sequence, look sequence, then ID. Category card ties use look sequence, appearance name, then ID. |
| Public Featured Looks | At least 10 valid ballots on a look. Select the first five looks by exact approval, plus every true tie with the fifth. | Competition rank. True ties use All Looks participation and chronological order. Fewer than five eligible looks show all eligible looks. Zero eligible looks show the existing empty message. |
| Personal Favorite Looks | Owner-selected season slots, notes and explicit positions | Independent of all voting thresholds and ordering. The picker filters its catalog by category and text. All Looks itself offers sorting and season scoping. |
| Individual Community Alignment | On shared season looks, count one comparison per valid ballot by each of the two users. Agreements are equal ballot values. Exclude the subject from their own list. Require at least 10 shared looks with that person. | Descending agreements/comparisons, then more shared looks, then alphabetical username. Competition ranks. The collapsed top and bottom three expand to include boundary ties. |
| Overall Community Alignment | For each subject vote, compare with every other valid vote on that look. Pool agreements and comparisons, including peers with fewer than 10 shared looks. Each person’s own ballot is excluded from their comparisons. | The overall ranking includes the viewed user and every season voter with at least 10 valid votes and at least one comparison. Compute competition rank from both ends. Display the nearer end, favoring “most aligned” at equal distance. The opposite end reads “most independent”. Exact ties keep the existing tied wording. |
| Alignment empty states | Fewer than 10 subject votes yields insufficient data. Ten or more votes and zero comparisons yields zero comparisons, unavailable percentage and no rank. An empty individual list can coexist with a calculable overall rank. | Read failure yields the existing unavailable state. A measured zero agreement rate displays 0.0%. |

## Corrections and measured examples

- All Looks and category summaries used to round each look, then infer its TOOTs. The queen summary used the same reconstruction even though its loader supplied counts. A fixture with 101/200 produced 51% on the card, an inferred 102 TOOTs and 51.0% in the summary. It now yields 101 TOOTs and 50.5% in the summary while the card still shows 51%. With a second look at 0/1, the group shows 50.2% from 101/201.
- On the live US 18 All Looks page, Discord Addams in **Party!** previously sorted ahead of Myki Meeks in **Drag Family Resemblance**. Both rounded to 76%, so participation won. Myki’s 16/21 exceeds Discord’s 19/25. Their order now follows those fractions.
- Six-decimal keys in queen, category and detail helpers could merge unequal rates. In the fixture, 100000001/200000001 and 1/2 previously had the same key. They now have ranks 1 and 2. A second entry at 3/6 shares rank 2. Integer display rounding also handles 29/200 correctly at a whole-percent boundary, producing 15%.
- Detail pages previously tied an unvoted group with a voted group at 0%. They now omit the unvoted group’s rank. The voted group retains its calculated rank. Detail ordinals also use the correct suffix beyond the first three positions.
- Unpaged vote and catalog reads, unbounded ID lists, and errors treated as empty arrays could omit valid participants or show false zeroes. The independent US 18 run did not establish a historic undercount on that particular dataset. Capped and broken responses are covered separately by fixtures.
- The former per-look browser refresh could truncate votes, leave the per-look numerator and season rank stale, or overwrite newer results. The active route now reloads its server-calculated statistics after a write. The verified personal ballot and any pending button feedback are tracked separately.
- Username lookup now treats SQL pattern characters literally. An underscore or percent in a profile URL cannot select a different matching account. A database outage on a required read reaches the server error path. A genuinely absent destination returns 404.

## Retrieval, security and modified code

### Locating the US 18 sorting correction

Open `/drag-race/us/18/looks` and choose **Highest Public Approval**. Each card counts all valid community ballots for that individual look. The table gives one-based list positions among 193 looks. The before column applies the #8C whole-percent sorting key to the same counts as the after column.

| Card display name | Category route under `/drag-race/us/18/categories/` | Look UUID | TOOT / total | #8C position | #8D position |
| --- | --- | --- | ---: | ---: | ---: |
| Myki Meeks | `drag-family-resemblance` | `bc129d85-9d34-4093-b085-f01eb99f7d0f` | 16/21 | 54 | 48 |
| Discord Addams, “Supplied by Mandy Mango” | `party` | `0a412dc1-9292-4668-a800-0f2aef2f97c4` | 19/25 | 52 | 52 |

Myki’s card has five BOOTs and Discord’s has six. Both cards show 76%. Cross-multiplication gives 400 versus 399. The old participation tiebreak placed Discord first within this pair. The same family-resemblance category also contains a distinct **Morgan Meeks** card associated with Myki’s appearance, UUID `22521222-d2ca-46dd-a213-5899a6fd9472`, at 12/21. The queen leaderboard pools ballots across the appearance’s looks. The personal queen leaderboard further restricts those ballots to one user. Live positions can change with new votes.

### Cross-season catalog integrity

A category and its look’s queen appearance should belong to the same season. The read-only hosted catalog scan checked **858 looks and found zero mismatches**. Inspection of PostgreSQL constraints found separate foreign keys from looks to categories and appearances. They enforce existence individually. Neither the constraints nor the installed featured-selection pruning triggers enforce equality of the two season IDs.

If an administrative error creates a mismatch, the look follows its category for season approval, category totals, user participation and shared-look alignment. Its ballots contribute to neither season’s queen totals, bias candidates or queen rank population. The detail UI suppresses the invalid queen destination. The first query in `sql/proposals/rr_season_statistics_verify.sql` lists affected look IDs and both season IDs for administration.

For future database enforcement, a shared season ID on the look could participate in two composite foreign keys, one to the category and one to the appearance, with unique referenced ID/season pairs. That would also protect against changes to a parent’s season. This is a separate schema design decision. No catalog migration is included in #8D.

| Responsibility | Files |
| --- | --- |
| Count validation, display rounding, fraction comparison, competition rank and bias | `lib/exactStats.mjs`, `lib/leaderboards.mjs`, `lib/seasonApproval.js`, `lib/lookApprovalStats.js` |
| Shared server reads, optional snapshot, catalogs and Next SSR context | `lib/server/seasonStatistics.js`, `lib/readPages.mjs`, `lib/seasonResolver.js`, `lib/seasonPageProps.js` |
| Five season page loaders and public carousel selection | `lib/seasonHomeData.js`, `lib/userPageData.js`, `lib/lookDetailData.js`, `lib/looksPageData.js`, `lib/queenPageData.js`, `lib/categoryPageData.js`, `lib/featuredLooks.js` |
| Alignment streaming, eligibility and presentation | `lib/server/communityAlignment.js`, `lib/communityAlignment.mjs`, `components/CommunityAlignment.js` |
| Voting, account transitions and route refresh | `lib/useVotes.js`, `lib/voteRefresh.mjs`, `lib/session.js`, `lib/server/auth.js`, `pages/api/vote.js`, `pages/api/user-votes.js`, `pages/_app.js`, `components/Layout.js`. Removed `lib/useLookApprovals.js`. |
| Percentage and rank displays | `components/OverallApproval.js`, `components/SeasonHome.js`, `components/UserPage.js`, `components/FeaturedLooks.js`, `components/LookCard.js`, `components/QueenPage.js`, `components/CategoryPage.js`, `pages/drag-race/[franchise]/[season]/looks.js` |

The default implementation runs on the existing database schema. An embedded filtered count for each vote value returns both counts in the same database statement as its look. The public overview streams ballots once for user/appearance subtotals and checks per-look results against the grouped totals. The profile reuses the same current-season counts for its leaderboard, overall approval and alignment eligibility. Other seasons can be compared from paged grouped look counts. Catalog, navigation and independent data requests continue to share request-local promises.

Every paged statistics read requests an exact remaining-row count and uses a unique ordered cursor. Short nonempty pages continue when rows remain. Unexpected count changes, missing data and overlapping keys fail the read. Alignment retains its look/user keyset and per-look algorithm. Only its small username lookup uses batched ID filters. A failure of the separate comparison-season read leaves the measured active-season count available with a ranking-unavailable message.

Detail props contain only the current group’s cards, its server-calculated rank, and a look-ID-to-group membership list for the viewer’s personal rank. The authenticated votes endpoint supplies the viewer’s ballot. Its established full-account map uses a single database JSON result. No other voter’s ballot or vote timestamp is sent in detail props. Session cookies remain authoritative. The optional expected-account header detects a tab that still displays the previous account. Pending votes affect the immediate button state. Confirmed votes drive personal statistics. Conflicting or uncertain save results trigger fresh reads, and failed refreshes offer a retry.

Separate HTTP reads can observe different commits. Remaining-row checks and the overview reconciliation detect many changes. They cannot prove snapshot isolation across pages when concurrent edits leave counts unchanged. The proposed SQL supplies one PostgreSQL statement snapshot for the active public or personal overview, user/queen subtotals and comparison seasons. Navigation catalogs, curated favorites and the existing paged alignment scan remain independent reads. An observed subject-count mismatch makes alignment unavailable.

## #8D independent verification and performance

On December 8, 2026, a read-only offset-paged scan returned **20,639** authoritative records. The reference calculation checked every one of the **193** US 18 looks, public and personal queen/category rows and ranks, season comparisons, sample detail ranks, Featured Looks membership and ranks, and Andrew’s user entry and bias. A separate nested loop enumerated every ordered pair of distinct ballots on each shared look to check alignment.

| US 18 measurement | Independent result |
| --- | --- |
| Public approval | 2,564 TOOTs, 2,323 BOOTs, 4,887 total. 52.5%, third of five voted seasons. |
| Andrew’s approval | 125 TOOTs, 68 BOOTs, 193 total. 64.8%, first of five voted seasons in the franchise. |
| Andrew’s overall alignment | 3,145 agreements out of 4,694 comparisons, 67.0%. Overall ranking population 30. Individual listing population 29. |
| Public Featured Looks | Five eligible selections at the cutoff in this sample. A controlled fixture separately verifies a true tie crossing fifth place. |

Baseline was commit `510ad40` (#8C). The following rows measure a complete invocation of the SSR page-props loader, including navigation, against the same hosted data. Requests count Data API calls. Bytes are uncompressed UTF-8 JSON for the complete props object. Milliseconds are observed single runs and include database network latency. The after column uses the existing-schema path.

| US 18 page | Database requests before → after | Loader ms before → after | Props bytes before → after |
| --- | ---: | ---: | ---: |
| Public season | 26 → 10 | 3,090 → 2,851 | 15,445 → 13,227 |
| Vita Vontesse Starr | 7 → 4 | 1,049 → 372 | 815,057 → 17,054 |
| Party! | 7 → 4 | 925 → 357 | 591,784 → 14,011 |
| All Looks | 5 → 4 | 751 → 386 | 96,416 → 95,128 |
| Most active profile | 26 → 14 | 1,417 → 1,255 | 13,898 → 12,699 |

Separate full HTML GETs against the existing local development server used one warm-up followed by three measured requests. Median elapsed response times in milliseconds were public season **2,308 → 2,527**, Jane Don’t **947 → 538**, All Looks **1,709 → 1,582**, and Andrew **1,400 → 1,410**. Some routes were slower in the HTTP sample. These #8D results include Next development rendering. The hosted #8E loader measurements appear below.

The final Node regression run passed all 15 tests, including the cross-season queen rank denominator. ESLint and the whitespace check passed. An isolated Next production build and the localhost browser voting fixture also passed during implementation.

Verification entry points

- `node --test tests/*.test.mjs` covers comparison precision, rounding, pooled statistics, 9/10 thresholds, multiple and cutoff ties, differing alignment populations, capped responses, failures and refresh ordering.
- `node --env-file=.env.local scripts/verify-statistics.mjs` independently checks configured hosted data. `scripts/measure-statistics.mjs` measures the actual loader path with the same Node invocation. The recorded run used Node 24 with `--use-system-ca`.
- `scripts/verify-vote-browser.mjs` runs headless Chrome against localhost with fixture sessions and intercepted voting endpoints. It checks success, change, failed save, a duplicate click during a pending write, route changes, refreshed public counts and rank, and account switching. Point `RR_PLAYWRIGHT_PATH` at the Playwright Core module and `RR_CHROME_PATH` at the Chrome executable if they are supplied externally.
- The SQL proposal and both SQL checks ran in isolated PostgreSQL through PGlite. The scale fixture added 31 populated seasons and 500 voters. It checked public cross-franchise and personal within-franchise comparison, exact counts after inter-category and inter-season moves and deletion, and the restricted vote writer. Role checks and the independent SQL count comparison passed.

## #8E verification and rollout

### Local parity and permissions

[The migration](sql/proposals/rr_season_statistics.sql) creates one read-only `STABLE SECURITY INVOKER` SQL function with an empty search path and qualified table names. The database owner and `service_role` have execute privileges. The verifier checks effective access for the browser and restricted auth roles and rejects unexpected grants. The function reads only `user_id` and `username` from accounts, returns exact counts without ballots or ballot IDs, and adds no table grants or write routines. Public user-group order follows the earliest ballot UUID, matching the fallback when all displayed tie-breakers compare equal.

[The independent verifier](sql/proposals/rr_season_statistics_verify.sql) uses a read-only repeatable-read transaction as `service_role`. It trims and uppercases source ballots before testing validity and compares complete RPC look records, public user/appearance groups, and nonzero comparison-season totals. The fallback can emit comparison rows with zero votes. Both paths exclude those rows from ranking. Category membership controls season totals, categories, and public participation. The same app leaderboard code filters against the destination appearance roster for queen ranks and bias. [The rollback fixture](sql/proposals/rr_season_statistics_test.sql) also checks season and category moves, deletion, invalid and unvoted looks, and the restricted session vote writer.

On the stock local fixture, five scopes across two populated seasons had zero differences. At each synthetic scale, all 11 scopes had zero differences. Those scopes covered three populated seasons, one public zero-vote season with a look, four personal zero-vote scopes, three public and three personal season ties, one catalog mismatch, and votes spanning three franchises. All six permission checks and all 15 Node tests passed.

### Synthetic database performance

[The scale fixture](sql/proposals/rr_season_statistics_scale.sql) adds deterministic synthetic seasons to a disposable local auth fixture database. Run it once on a fresh fixture database for each scale. It defaults to 24 ballots per look. For the second run, execute `set rr.statistics_scale_ballots = '240';` in the same SQL session before the file. Both runs used 863 catalog looks, including 193 in the measured season.

The measurements use PostgreSQL 19.0 in PGlite 0.6.3 with a warm database, alternating order over five pairs. The fallback model uses paged SQL with per-look TOOT and BOOT counts, exact remaining-row counts, and current-season public ballots. The RPC column executes the installed function. Timings sum `EXPLAIN ANALYZE` execution time across overview queries, including text serialization. Bytes are compact UTF-8 JSON of the query payloads. Navigation, curated favorites, Alignment, Next rendering, and Data API transport are outside these synthetic figures.

| Total fixture votes | Overview | SQL statements, fallback → RPC | Median database ms, fallback → RPC | Payload bytes, fallback → RPC | Shared-buffer hits, fallback → RPC |
| ---: | --- | ---: | ---: | ---: | ---: |
| 20,605 | Public | 7 → 1 | 163.85 → 52.58 | 2,043,377 → 108,320 | 100,548 → 844 |
| 20,605 | Personal | 2 → 1 | 9.30 → 8.36 | 177,085 → 58,313 | 4,456 → 2,249 |
| 205,933 | Public | 49 → 1 | 3,229.00 → 502.56 | 18,233,146 → 555,687 | 3,105,688 → 4,670 |
| 205,933 | Personal | 2 → 1 | 9.17 → 8.79 | 177,085 → 58,313 | 4,398 → 2,220 |

The original personal RPC used two sequential scans on the smaller fixture and took 33.51 ms median. The final function probes the existing `(look_uuid, user_id)` index once per in-franchise look and reuses that ballot set for active and comparison counts. The captured plans did 592 probes at both volumes, with internal estimated cost about 2,621 and 2,624 respectively. Personal timing ranges overlap the modeled fallback on both fixtures.

The public RPC plan retains a vote-table scan for active look and user totals and a second scan for comparisons. Internal estimated cost was about 1,927 and 15,220, and the larger run read and wrote 425 temporary blocks. The outer function’s estimated cost of 0.26 hides this work. Forcing an active-look index scan increased shared-buffer hits substantially at both sizes, so the migration leaves public scan selection to the planner. The grouped RPC removes public ballot pagination and its exact recounts. The fallback retains its per-look reconciliation read. The profile Alignment scan still reads all active-season ballots for peer comparisons and has separate eligibility and inputs. Catalog and navigation share request-local reads, and curated favorites use their own data.

### Hosted test steps

1. Select **runway-review-test** in the Supabase dashboard and confirm its project reference in **Connect**. Use its SQL Editor or a TLS-verified administrator connection. Run the following preflight. The expected result is a null `installed`, plus the existing `season_featured_looks` table and `rr_private.rollout` table. If the RPC already exists, inspect its definition and confirm the approved revision before continuing. [Supabase psql connection instructions](https://supabase.com/docs/guides/database/psql)

   ```sql
   select to_regprocedure('public.rr_season_statistics(uuid,uuid)') as installed,
          to_regclass('public.season_featured_looks') as featured_looks,
          to_regclass('rr_private.rollout') as auth_rollout;
   ```

2. Apply [the migration](sql/proposals/rr_season_statistics.sql) as a single batch. Its transaction creates the function, restricts execution and requests a PostgREST schema reload. Then run [the verifier](sql/proposals/rr_season_statistics_verify.sql). Record all result sets. Require zero differences, at least one populated season, and all six security fields true. The coverage counts identify cases absent from the hosted data. Review any catalog mismatch reported in the first result set.
3. Create a local ignored `.env.statistics-test` with `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_PREVIEW_PROJECT_REF`, all from the confirmed test project. Put the secret or legacy service-role key in `SUPABASE_SERVICE_ROLE_KEY` and the publishable or legacy anon key in `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Use the matching test auth variables if starting test app instances. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [README hosted preflight](README.md#hosted-preflight-on-hobby)
4. In a shell using those test settings, run the following from the repository root. Use the most populated hosted routes and profiles, and repeat for a zero-vote route or account when available. Omitting usernames selects the most active user shown on that public page. The script checks server RPC success, anonymous RPC denial, exact public and personal page-prop parity, and reports actual Data API requests, uncompressed response bytes, SSR props bytes, and loader latency over seven alternating pairs. The optional HTTP check uses two loopback instances of the same build in a separate checkout with the same test settings and `RR_STATISTICS_RPC=0` and `1` respectively. Set `RR_STATISTICS_FALLBACK_ORIGIN` and `RR_STATISTICS_RPC_ORIGIN` to their distinct `http://127.0.0.1:<port>` addresses before running the script. It measures complete GETs and checks the serialized page props against the loader output.

   ```powershell
   node --use-system-ca --env-file=.env.statistics-test scripts/measure-statistics-rpc.mjs us 18 FixtureNova FixtureVela
   ```

5. Capture plans under the test `service_role` with [the plan script](sql/proposals/rr_season_statistics_plan.sql). The example uses the stock test fixture UUIDs. Use the admin session-pooler or direct connection with certificate verification and a password prompt. Record root costs, actual rows and loops, shared and temporary buffers, and execution times. Run a warm-up and several comparable repetitions. The script explains the installed RPC call and its exact SQL body, plus first-page SQL models of the fallback. If the administrator can load `auto_explain`, add `-v nested=on` to capture the actual nested function plan in that session. [PostgreSQL auto_explain](https://www.postgresql.org/docs/18/auto-explain.html)

   ```powershell
   $statisticsTestConn = "host=<runway-review-test session pooler host from Connect> port=5432 dbname=postgres user=postgres.fmczznfhgthiaumvannh sslmode=verify-full sslrootcert='C:/path/to/test-ca.crt'"
   psql -X -W --dbname $statisticsTestConn -v season_id=30000000-0000-4000-8000-000000000018 -v user_id=80000000-0000-4000-8000-000000000001 -f sql/proposals/rr_season_statistics_plan.sql
   ```

### Hosted test results

On December 13, 2026, the project owner applied the migration to **runway-review-test** (`fmczznfhgthiaumvannh`). The independent SQL check returned zero differences in all four counts across five scopes, including two populated seasons and three personal scopes, one of them with zero votes. The sampled catalog had zero mismatches, and all six SQL security checks were true.

Both effective Data API URLs matched the test project. The local key assignments were corrected before sending requests so the browser client used the publishable key and the server client used the secret key. Requests were restricted to that test origin. With the server key, the hosted RPC returned HTTP 200 and the three expected arrays. The anonymous client received HTTP 401 with PostgreSQL code `42501` and no data.

All six loaders had exact page-prop parity in both modes, including the zero-vote profile. Each mode had a warm-up followed by seven timed runs with alternating order. Requests count actual Data API calls from the complete SSR loader. Data API bytes are uncompressed response bodies from the warm-ups, with statistical bytes shown separately. Loader medians include database network time and application work. The benchmark called the loaders directly, so the timings exclude Next.js HTML rendering.

| Hosted route | Valid ballots | Data API requests | Median loader ms | All Data API bytes | Statistical Data API bytes | SSR props bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| US 18 season | 13 | 6 → 4 | 435.7 → 312.5 | 7,760 → 4,133 | 6,502 → 2,875 | 2,863 |
| US 18 FixtureNova | 3 | 7 → 6 | 270.3 → 253.5 | 2,703 → 2,301 | 1,366 → 964 | 1,645 |
| US 18 FixtureVela | 2 | 8 → 7 | 384.7 → 379.4 | 3,261 → 2,929 | 1,366 → 1,034 | 1,947 |
| US 17 season | 1 | 6 → 4 | 268.8 → 250.6 | 2,487 → 1,532 | 1,541 → 586 | 1,179 |
| US 17 FixtureNova | 0 | 7 → 6 | 255.7 → 253.6 | 2,174 → 1,446 | 1,149 → 421 | 1,094 |
| US 17 FixtureVela | 1 | 7 → 6 | 261.1 → 256.4 | 2,174 → 1,446 | 1,149 → 421 | 1,265 |

Each public loader replaced three overview reads with one. Each profile replaced two with one. Statistical response bodies shrank 56–62% on the public routes and 24–63% on the profiles. Latency ranges overlapped on every route. The public medians fell by 123.2 ms in US 18 and 18.2 ms in US 17, while the profile median reductions ranged from 2.1 to 16.8 ms. Neither hosted season had zero public votes, and the measured profiles were below the Alignment threshold. These measurements describe the hosted fixtures. The earlier scale results describe the disposable local database.

### Hosted PostgreSQL plans

The administrator capture ran all nine `EXPLAIN ANALYZE` statements from the plan script under `service_role` in a read-only transaction on **runway-review-test**. It covered US 18, with 13 valid ballots on three looks, and FixtureNova, with three valid ballots in that season. The comparison season had one public ballot and zero FixtureNova ballots. The Data API plan request had returned HTTP 406 with `PGRST107`. The administrator session provided the plans without a Data API configuration change.

| Hosted statement | Estimated total cost | Planning ms | Execution ms | Shared-buffer hits |
| --- | ---: | ---: | ---: | ---: |
| Installed public RPC call | 0.26 | 0.037 | 14.689 | 1,096 |
| Installed personal RPC call | 0.26 | 0.059 | 23.617 | 23 |
| Public function body, prepared directly | 29.07 | 3.975 | 1.068 | 91 |
| Personal function body, prepared directly | 12.99 | 3.213 | 0.418 | 23 |
| Fallback model, public active-look counts | 24.83 | 1.043 | 0.247 | 42 |
| Fallback model, public comparison counts | 61.74 | 1.114 | 0.231 | 24 |
| Fallback model, public ballots | 12.06 | 0.635 | 0.346 | 31 |
| Fallback model, personal active-look counts | 18.60 | 0.902 | 0.294 | 42 |
| Fallback model, personal comparison counts | 29.73 | 1.053 | 0.238 | 18 |

The public body used the existing `votes_look_uuid_user_id_key` for both ballot reads. It used bitmap lookups for the three active looks and reused the 13 ballots for look and user totals. The separate comparison branch visited four looks through the same index and filtered out the 13 active ballots before grouping the other season. The personal body made four look-and-user index probes across the franchise, reused its three matching ballots for both sections, and skipped the public vote reads and user lookup. The plans reported shared-buffer hits with zero reported shared reads or temporary I/O. Sorts stayed in memory.

The public and personal fallback-model statements summed to 0.824 ms and 0.532 ms of execution respectively. The public body took 1.068 ms and the personal body 0.418 ms. These are single observations on a small fixture. The fallback statements model the first database pages and omit PostgREST's response wrapper. The installed calls expose a single `Result` node with estimated cost 0.26 that hides the nested work. The separately prepared body shows the expected access paths. This capture cannot attribute the gap between the installed-call and body times, and it does not establish a database-only speedup. The plan timings exclude result transmission, the Data API and page loading. The repeated loader timings above measure the application effect on this hosted dataset, while the larger synthetic runs remain the evidence at scale. [PostgreSQL EXPLAIN timing and cost](https://www.postgresql.org/docs/current/using-explain.html)

**Rollout assessment.** The hosted plans showed no material defect. The #8D implementation and #8E optimization and preproduction verification are complete. Both are ready for production approval through the staged sequence below. Establish the #8D fallback deployment with `RR_STATISTICS_RPC` unset or `0`, then enable the #8E switch after the approved production migration and verification.

### Production sequence for approval

1. After production approval, establish a known-good fallback deployment of the approved application revision with the Production flag unset or `0`. Record its deployment ID for rollback.
2. In the confirmed **production** Supabase project, run the hosted preflight query and apply [`rr_season_statistics.sql`](sql/proposals/rr_season_statistics.sql) as one transaction. Run [`rr_season_statistics_verify.sql`](sql/proposals/rr_season_statistics_verify.sql) read-only. Require zero differences, populated coverage, and all security fields true. Using the production URL and keys in a private terminal, call `client.rpc("rr_season_statistics", { p_season: "<existing-season-UUID>", p_user: null })` with two Supabase clients. The service-role client should get the `looks`, `userGroups`, and `seasons` arrays. The anon client should be denied with `42501` or `PGRST202` and return no data. The disposable fixture and scale scripts are local tools.
3. In Vercel **Settings → Environment Variables**, set server-only `RR_STATISTICS_RPC=1` for **Production** and redeploy the approved revision. Smoke-test a populated season and profile, a zero-vote route when present, and the rank, Featured Looks and Alignment panels. Compare page status and server errors with the fallback baseline. Environment changes take effect on a new deployment. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)
4. For rollback, unset the Production variable or set it to `0` and redeploy the same revision. For immediate restoration use Vercel Instant Rollback to the recorded fallback deployment, then correct the environment setting before the next deployment. Leave the additive function installed during rollback. An enabled RPC error follows the existing page error path, so rollback is an explicit configuration change. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)

### Production rollout record

The fallback deployment is live at `www.donaam.app` with `RR_STATISTICS_RPC` off. Git revision `c772356e55ef87572064895469813fbed48df32a`, Next build `tJg9NsoyQayRSP8ZVGqJG`, and Vercel deployment `86iJPkZNHARKGZn4NpUZ5FxZ5u3y` identify the rollback target. [Vercel fallback deployment](https://vercel.com/andrew-donahues-projects/rpdr-18/86iJPkZNHARKGZn4NpUZ5FxZ5u3y)

Read-only smoke checks passed on the catalog, the US 17 and US 18 season pages, and the US 18 profile, All Looks, Party! category, and Vita Vontesse Starr queen pages. The US 18 public overview showed 4,887 ballots and five Featured Looks. The profile showed 193 ballots and calculated Community Alignment. An anonymous vote read returned HTTP 401.

The administrator applied the approved RPC migration to production project `bxkuyyabkkcmiujxddmp`. The production Data API returned HTTP 200 and the three expected arrays for `service_role`. The anonymous call returned HTTP 401 with `42501` and no data. Direct read-only comparisons of the approved SSR loaders found exact page-prop parity for public and personal US 17 and US 18. Those four loaders covered 5,175 and 4,887 public ballots and 225 and 193 personal ballots, respectively. Both profiles included calculated Community Alignment. The independent administrator SQL verifier reported zero differences across nine scopes, including three populated seasons and three zero-vote profiles. All six security checks passed, and the full-catalog mismatch query returned zero rows. Separate activation approval is pending.

Production activation was approved for revision `c772356e55ef87572064895469813fbed48df32a` with `RR_STATISTICS_RPC=1` scoped to Production. The redeploy URL is `rpdr-18-2yxtekuq2-andrew-donahues-projects.vercel.app`. The production alias served the new Next build `dVtWcmQWw9s4oGDfb_hiK`. The deployment URL redirected, so smoke tests ran on the production alias.

All seven fallback smoke routes passed on the new build. US 18 still showed 4,887 public ballots and five Featured Looks. The profile showed 193 ballots and calculated Community Alignment. Anonymous vote reads returned HTTP 401. The flag setting was confirmed by the administrator and the route checks used public HTTP responses.

For immediate rollback, use Vercel Instant Rollback to the recorded #8D deployment `86iJPkZNHARKGZn4NpUZ5FxZ5u3y`. Set the Production flag to `0` or remove it before the next redeploy. Leave the additive database migration in place.

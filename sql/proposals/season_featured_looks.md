# Personal season Featured Looks

Apply [season_featured_looks.sql](season_featured_looks.sql) after auth preparation and cutover, using the SQL Editor as the database owner. It starts with empty carousels and uses the same look → category → season relationship as All Looks. Eligibility does not depend on votes. The existing auth rollout gate also applies to saves.

## API

- `GET /api/season-featured-looks?user_id=<viewed-user-uuid>&season_id=<season-uuid>` is public. It returns `{ success: true, selections: [...] }` sorted by position. An empty carousel returns an empty array. Read the look metadata using the existing catalog data. Use the same project for catalog and auth when testing saves.
- `POST /api/season-featured-looks` uses the existing same-origin JSON guard and HttpOnly session cookie. Send `season_id` and the complete ordered `selections` array. An empty array clears the carousel. The database resolves ownership from the session in the same transaction as the write.

```json
{
  "season_id": "30000000-0000-4000-8000-000000000018",
  "selections": [
    { "look_id": "70000000-0000-4000-8000-000000000003", "note": "The shape is my favorite." },
    { "look_id": "70000000-0000-4000-8000-000000000001" }
  ]
}
```

The response contains the saved order with one-based positions and nullable notes. Render notes as text. Invalid payloads return 400, missing or revoked sessions return 401, and a foreign origin returns 403.

## Database behavior

Four IDs identify the owner, season, look and its category. Composite foreign keys enforce season membership. The redundant category ID supports those keys and is internal. Browser roles can select the public columns under RLS. The restricted backend role has execute permission on the private save function and no direct table access. Saves for the same user and season serialize, including when neither currently has rows. Conflicting catalog writes may require a retry if PostgreSQL aborts a deadlock.

Deleting a look, category, season or account removes affected selections. Moving a look within a season preserves selections and notes. Moving a look or category across seasons removes affected selections from the old season. Position gaps after catalog cleanup are valid and close on the next save. The public read policy matches the current All Looks catalog. If All Looks gains a separate publication predicate, update both featured-look reads and saves to match.

## Isolated test sequence

1. Use runway-review-test with the hosted fixture and both authentication scripts applied. Apply [season_featured_looks.sql](season_featured_looks.sql).
2. Run [season_featured_looks_test.sql](season_featured_looks_test.sql) as a single batch in the test SQL Editor before saving any hosted test selections. It checks effective grants without switching roles, exercises session ownership and atomic replacement with synthetic sessions, and rolls back its changes. Run `node --test tests/season-featured-looks.test.mjs` locally for the API contract checks.
3. With the app configured entirely against the test project, sign in as FixtureNova and POST the example above. Check that a logged-out GET returns the same order and notes. Sign in as FixtureVela in another browser and check that its carousel is independent. Clear Nova's picks with an empty array and verify Nova's GET returns an empty array. No UI is needed for these requests.

To verify actual backend execution, use the existing certificate-verified **test** pooler connection as `rr_auth_backend` and run:

```sql
select current_user, rr_private.save_season_featured_looks(
  null::bytea, '30000000-0000-4000-8000-000000000018'::uuid, '[]'::jsonb
) is null as rejects_missing_session;
```

Expect `rr_auth_backend` and `true`. Then run `delete from public.season_featured_looks where false;` as a separate statement. Expect `42501`. The predicate prevents row changes even if privileges are unexpectedly broad. These checks require no extra role memberships.

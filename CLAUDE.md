@AGENTS.md

# ritualrollers.com — rules for Claude

The line above pulls in `AGENTS.md` (this is not the Next.js you know). Portfolio-wide rules and the registry of every
site live in `davebussell/portfolio-hq` — read its CLAUDE.md too, then `README.md` here.

## Every chat
1. **First:** attach this repo (`list_repos`, then `add_repo` with push access) and clone it. Work in that clone.
2. **Last:** commit and push. `main` is what's live: Netlify builds every push to `main` (see below), so never push to
   `main` without Dave's OK in the chat. Work on a branch and open a pull request; Netlify builds a deploy preview for it.
   "Done" means merged **and** live, checked on https://ritualrollers.com.
3. If the repo, the deploy path or the Netlify project changes, update the `portfolio-hq` registry row.

## What the site is (2026-10-27)
A park finder: skateparks, pump tracks, BMX tracks and bike parks across Canada, the US and Mexico, for anything on wheels
(no motors). Each park: a 3D map, photos of people riding it, who's riding it this week. Riders tag the spot they're
riding and when (plans; sessions were folded in), add friends, and post photos. Races and contests by place with sourced
results, and the riders who won them (Kolby Parks first). Crews, shops and companies by city.
Dave dropped conditions entirely on 2026-10-27: **no weather, temperature or "is it dry" features** — don't bring them
back unless he asks. Nothing motorized, no road routes, and no trail networks outside the parks: trails are mapped
inside bike parks, pump tracks and BMX tracks only (README "Park lines"). Races down streets are shown as events at
their place (Dave asked for them), not as routes.
- The 3D ride game is gone (Dave: "a bust"); don't bring it back. The 3D park maps stay: keep their credits
  (OpenFreeMap/OpenStreetMap, Terrain Tiles, USGS) and the "heights exaggerated" note.
- Photos: only public domain, CC0, CC BY, CC BY-SA or Open Government Licence, credited, or with the photographer's
  written permission. Never copy from Instagram, TikTok, Facebook or news sites. No photos whose subject is a child.
- Riders/athletes: adults only, public competition results only, every result with a source.
  Pro profiles (Dave's yes, 2026-12-23): /athletes lists pro and national-level skaters, BMX riders and mountain bikers
  (research/athletes/pros.json, merged by scripts/build-events.mjs). Besides results they may carry what they're known for,
  sponsors as the source listed them, and park tags, each tag only with a source showing them at that spot. Still adults
  only, public professional info only: no ages, family, injuries or personal life.
- People rules (Dave, 2026-10-27): accounts 16+ (anyone can browse); no private messages; riders show their city and
  chosen spots, never where they live; rider pages are noindex. Friends (request and accept) see each other's tagged
  spots by name; everyone else sees only a count (migrations 005 and 006).
- Wheel picker (Dave, 2026-10-27): Board / Skates / Bike in the header; the whole site filters to the pick (cookie
  `rr_wheel`, see README). New features must respect it: filter by `fits()` / `parkFits()` from `lib/wheels.ts`.
- Samples (`lib/sample.ts`) are always tagged Sample and give way to real entries. Crews must be real groups with a
  source and recent activity; never invent one.

## Netlify
- Project `ritual-rollers` (`d7f5ed8e-0d7b-45cd-94b8-a452981b7044`). Linked to this repo, production branch `main`
  (allowed branches: main only), build `npm run build`, publish `.next`. Pull requests get deploy previews.
- Supabase project `jzswsyvilydebcmtsnsq` (org Clickshift, free plan): accounts and rider profiles, sessions, I'm in,
  comments (`supabase/migrations/004_riders_and_sessions.sql`), friends and plans (`005_friends_and_plans.sql`, after 004),
  riders' photos and area counts (`006_photos_and_area_plans.sql`, after 005).
  Dave runs migrations in the SQL editor; Claude may not.
  The old trips/photos/follows tables are left in place, unused. Drafts 002 and 003 were retired unapplied.
- Supabase must never hold a page (2026-12-09, PR #12): server-side clients use `lib/supabase/fetch.ts` (2.5 s timeout,
  failures raised as AbortError so PostgREST doesn't retry them 1 + 2 + 4 s, Supabase skipped for 60 s after a failure).
  Keep it on any new server-side client. Before it, the paused project made city pages take 7 s and spot pages 14 s.
- Netlify Forms: `crew` (/crews/add) and `report` (photo, profile and rider page report links), declared in `public/__forms.html`
  because Next renders the pages. Both should email dave@clickshift.ca (check the form notifications in Netlify).
- 2026-12-15: added /llms.txt (PR #13, deploy `6b21da6f5b4ea39c0166b99c` from `ee8e276`).

## Standards
- Check every change at 375px and at 1280px+ before saying done.
- Keep the SEO basics (title, description, canonical, Open Graph, `app/sitemap.ts`, `robots.txt`) intact.
- Featured spots need a real source and must not be invented: see README "Featured spots".
- Analytics: GA4 `G-QK0ETT28BD` and Clarity (`yjaeee242b`) are in `app/layout.tsx`. Netlify's `ga4-portfolio` snippet only
  reaches static HTML: it added a second GA4 to the old static pages (every view counted twice until 2026-10-26) and reaches
  none of the pages Next renders on request. So the layout's GA4 loader stands down when a gtag script is already on the
  page. Keep that guard, don't add another GA4 tag, and after a deploy check that GA4 loads once in a real browser.
- Map data and tiles are OpenStreetMap (ODbL; tile policy: light use, keep the credit). Keep the credit lines.

## Deploy log
- 2026-12-26: 10 more credited photos on eight featured parks (PR #18, merged at 43eceed, Dave's yes in chat: "Add the photos"): FDR 2, Underpass Park 3, Lake Cunningham, Grant, Historic Fourth Ward, Lower East Side, Azcapotzalco 1 each. All Commons CC0/CC BY/CC BY-SA, in research/photos/featured-2026-12.json and review.json ok. Images are the 960 px Commons renders (this session couldn't reach Wikimedia from the shell); the next build-photos run fetches them full size. Checked live at 500 px and 1280 px, credits and licence links show. Dunbat, Van Horne and China Creek have no free photos; satellite views stay off (Esri needs a licence, USGS is blurry or out of date, Philadelphia's 2024 aerial is all rights reserved).
- 2026-12-23: pro profiles live (PR #17, merged at b32ecd7, deploy `6b2c4ab5a25ce110c871cabd`, Dave's yes in chat: "Add them").
  /athletes lists 325 (313 new pros plus the 22 riders), filters by sport and country; profile pages show spots they ride,
  known for and sponsors; spot pages show "Pros who ride here" (116 sourced tags on 38 spots). Checked live: /athletes 200, 325 profiles.
- Live since 2026-12-23 (merged at 791108f, deploy `6b2c1ae560b5068ae1718312`, Dave's yes in chat; TEST update sent and read). An update to a
  listed crew gets its own thank-you and next steps, and only asks for what changed (`link` is optional on an update). `components/CrewForm.tsx` only.
- 2026-12-16: merged PR #12 (Supabase fail-fast) on Dave's OK to ship waiting work ("wrap up and push any work that is waiting for approval"); Git deploy `6b22053c52889957b905c944` from `ff786bf`. 20 tests pass, tsc clean. Checked live: home, /spots and three spot pages 200 in 0.4 to 0.7 s (were 7 to 14 s). The Supabase project ritual-rollers is still paused (restoring it was refused by this session's permission check) and migrations 004 to 006 are still Dave's to run.

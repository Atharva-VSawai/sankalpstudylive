# Worklog

## 2026-12-06

- Reviewed the web theme in the shared styles, navigation, and screen components, and inspected the public landing, pricing, and sign-in pages. Recommended warm off-white and deep forest green for light mode, green-tinted charcoal and mint for dark mode, and saffron for achievement and Plus highlights.

## 2026-09-25

- Fixed paid-plan display and checkout entitlement handling. Pending Monthly
  checkout creation no longer overwrites an active Focus Pass/paid
  subscription before Razorpay confirmation. Pricing now marks a plan current
  only when the server reports an active paid entitlement, so expired or
  pending records correctly show free access and the free-minute counter.
- Production verification for `atharvasawai38`: the captured Focus Pass ended
  at 2026-09-25 06:06 UTC; at verification time (08:01 UTC), the 28-minute
  free balance was expected because the pass had expired. Pending Monthly and
  6-month payment rows were present but unconfirmed.
- Updated recurring-payment webhooks to resolve pending Razorpay subscriptions
  through their Payment row and avoid canceling an unrelated active plan.
- Made Focus Pass expiry strict at exactly 24 hours from entitlement
  activation. Its fresh 30-minute free allowance is scheduled to begin at
  the expiry timestamp, so the free account starts only after the pass ends.
- Added an idempotent entitlement-read backfill for older expired Focus Pass
  records so their post-pass free window starts at the recorded expiry too.

- Hardened the server-authoritative 30-minute rolling free live-room allowance. The
  per-user allowance row is now a conditional database admission lock: only one
  concurrent tab/device can claim an active live-room session, and a competing
  join receives `LIVE_ROOM_ALREADY_ACTIVE` instead of replacing the first session.
  Window rollover no longer clears an active session; pre-window usage expires and
  post-window usage is measured from the server reset boundary. Heartbeats now
  update only the matching active room/session, preventing stale requests from
  reviving a closed session.
- Validation: `bunx tsc --noEmit`, `bun run lint`, and `bun test` all passed (6/6).
- Final verification closed two admission races: `/rooms/[id]/token` now refuses
  free users with an active session before issuing a LiveKit credential, and leave/
  heartbeat requests must identify the current session id so stale tabs cannot
  finalize or refresh a newer session. Authenticated HTTP tests covered persisted
  five-minute usage, relogin, concurrent admission, exhaustion, General Study and
  community rooms, 24-hour rollover, paid bypass, and solo Pomodoro non-consumption.
- Confirmed with an authenticated temporary free account that a solo Pomodoro
  session leaves `consumedFreeSeconds` unchanged (`0` before and after). Temporary
  test users were deleted and the test room was restored after verification.
- End-to-end near-cap verification found and fixed a heartbeat mismatch: the
  client interval is 20 seconds but the server stale timeout was 10 seconds,
  causing the second heartbeat to close a healthy room at 20 seconds. The
  server now uses a 45-second heartbeat timeout/grace. Re-test: seeded 1770
  seconds, joined General Study, heartbeats reached 0 with
  `FREE_ALLOWANCE_EXHAUSTED`, and both General Study and a community token
  request returned 403 with no token after leave/reload.
- Ran the final real-browser concurrent-session verification with two tabs and
  one temporary free account. Restored 20 free-user allowance rows to 1800
  seconds without changing 9 paid users; Tab A connected to General Study and
  displayed 30:00, while Tab B received HTTP 403 `LIVE_ROOM_ALREADY_ACTIVE`
  with no token. Tab A stayed connected for 35 seconds with heartbeats, then
  left; Tab B joined successfully afterward. Fresh reload and logout/login
  preserved the remaining allowance. General and community token checks used
  the same global remaining seconds, and solo Pomodoro left allowance usage
  unchanged. Temporary user and room state were cleaned up.
- Restored the two default rooms accidentally left with `isLive=false` during
  test cleanup (General Study Focus Room and GATE Focus Room). Both now have
  `isLive=true`, `isListed=true`, and no ended timestamp; authenticated token
  verification returned HTTP 200 for General Study instead of `ROOM_ENDED`.
- Repaired one stale free-user allowance left by an interrupted room exit:
  `jiocloud011@gmail.com` had a 79-second-old heartbeat, no matching active
  study session, and an orphaned `activeSessionId`. Finalized the server-capped
  45 seconds, cleared the active fields, and confirmed zero active allowance
  rows remain.

- Removed the unverified “As featured in” media claim and publication names
  from the landing page.

- Fixed Google OAuth callback routing for both Log in and Sign up: first-time
  Google users now go directly to onboarding after the Supabase account is
  synced, while completed users still return to their original destination.
- Fixed slow/stale onboarding completion by applying the authoritative profile
  returned by `PATCH /api/onboarding` directly to auth state instead of issuing
  a second `/auth/me` request. This removes the need to open a room before the
  welcome/dashboard transition is recognized.

- Fixed study timelapse saving on room exit by waiting for encoding and the authenticated upload before navigating away; the server session is stopped first so timelapse duration remains authoritative.
- Removed the timelapse-only 360p/500 kbps restriction. Capture now preserves the camera track's native dimensions and records with the browser's native MediaRecorder quality, storing the dimensions with the completed row.
- Updated timelapse duration mapping to 1–60 seconds based on server-computed study duration and increased the private storage/upload safety ceiling for HD files.
- Added three-attempt upload retry handling and exposed the actual server/storage error in the UI instead of masking it with a generic save failure.
- Fixed the one-minute "Invalid study session" failure by creating/uploading the timelapse before closing the study session; sub-minute session cleanup can otherwise delete the source row first.
- Made timelapse creation resilient to stale client session IDs by resolving the latest authenticated user's room session server-side; invalid client references no longer block saving.
- Changed the global free live-room allowance reset from 34 hours to 24 hours. Token issuance, presence joining, and the post-close recheck remain server-enforced; exhausted users are blocked and directed to purchase a pass.
- Fixed free-time accounting on reload/leave: clean server closes now charge the full session duration, while heartbeat-loss recovery still uses the last-heartbeat timeout cap. This prevents users from resetting the 30-minute allowance by closing or reloading the site.
- Simplified timelapse generation: it now continuously records the native camera stream and builds the saved video by seeking through that recording at accelerated positions, producing a true fast-forward video instead of sparse-frame slideshow output.
- Fixed the profile streak calendar to load timezone-aware data for one selected month at a time, with previous/next month arrows and the future-month navigation disabled.
- Updated live-room participant rendering: up to 8 participants stay in a responsive two-row grid; 9+ use a four-column scrollable/windowed grid, with off-screen remote tracks explicitly unsubscribed and resumed on scroll using the grid as the visibility root.
- Replaced the test badge catalog with realistic production milestones for study hours, streaks, daily goals, deep work, live-room participation, and hosting; added server-side award rules and reconciled the local database seed to remove obsolete test badges.
- Fixed continuous timelapse encoding for browsers that omit WebM duration metadata by falling back to the measured recording time; encoder errors now also clear the saving indicator.
- Added a server-side stale live-session reaper before token and presence access checks, preventing reloads or closed tabs from obtaining a fresh free-room session while old time is still active.
- Initialized the global free-room allowance during password signup and Supabase auth sync. The 30-minute allowance now starts at account creation, is shared across all rooms and devices, and is only refreshed by the server after the 24-hour window expires.
- Added an idempotent seed backfill for existing accounts; it creates missing allowance rows without overwriting usage or restarting an existing free window. Legacy users are also backfilled automatically by auth sync/entitlement checks.

- Fixed Tailwind v4 CSS resolution so the app no longer depends on a parent `Desktop` working directory; global styles now reference the repository's installed Tailwind and animation CSS files.
- Verified `bun run dev`: `/` returned HTTP 200 and `/api/health` returned HTTP 200 without compilation errors.
- Verified `bun run build`: Prisma generation, production compilation, TypeScript, static pages, and all routes completed successfully.
- Final checks: `bun test` passed 6/6, `bunx tsc --noEmit` passed, and lint passed after removing its configuration warning.

## 2026-09-24

- Completed repository-wide validation: added core regression tests, fixed compile/type inconsistencies across admin, room, payment, study, and UI code, enabled strict Next.js type validation, and configured canonical metadataBase.
- Validation completed: 6 regression tests pass, lint passes, TypeScript passes, production Next.js build passes, and local GET /api/health returned HTTP 200. The wrapper build's Prisma generate step remains sensitive to a Windows query-engine file lock when another Next process is running.
- Fixed stale live-room counts: discovery, community details, room lists, and room details now count only non-left members with a recent heartbeat instead of trusting stale isLive/participantCount snapshots.

## 2026-09-25

- Added the server-owned finalized study-session summary API at `/api/study/sessions/[id]/summary`. It validates the authenticated owner, requires `endedAt`, reads the persisted StudySession, and reports server-backed daily totals, goal progress, XP, and streak data. Unavailable participant/Pomodoro metrics are intentionally omitted.
- Added the responsive emerald/amber `SessionSummaryView` at `/session-summary/[sessionId]` with loading/error states, session-saved confirmation, finalized timestamps, room/type context, daily progress, and Study Again/Pomodoro/Dashboard actions.
- Updated End Session to wait for the idempotent server stop endpoint before navigating. Stop failures remain retryable and do not show a fabricated summary; successful finalization navigates to the owned summary page.
- Fixed instant-exit summary failures: sub-minute sessions are now finalized and retained at 0 minutes (without XP, streak, or goal credit) instead of being deleted, and timelapse encoding/upload no longer blocks server finalization or summary navigation.
- Verification: `bunx tsc --noEmit`, `bun run lint`, and `bun test` all passed (6/6 tests). Authenticated API smoke test created a temporary user/session, finalized a backdated 2-minute session, verified summary duration/today total matched the persisted session, verified the second stop returned `alreadyStopped` without duplicate XP, verified a different authenticated user received HTTP 404/`NOT_FOUND`, and removed only the temporary `codex-*` test users afterward.
- Fast-exit API test finalized a session in under a minute with HTTP 200 and `durationMin: 0`, then loaded its summary immediately with HTTP 200; the temporary test user was removed.
- Reduced live-room exit latency: the stop endpoint now returns after the authoritative StudySession claim, while allowance accrual and XP/streak/goal/badge work run in Next's post-response task. The room navigates immediately after firing finalization, and the summary retries briefly while that commit completes. Authenticated stop timing improved from approximately 7 seconds to approximately 1.6 seconds; UI navigation no longer waits for the request.
- Updated Session Summary session details to display dates as `DD/MM/YYYY` and timestamps as `DD/MM/YYYY, HH:MM`.
- Corrected dashboard study totals: today's goal progress, goal history, weekly completion, and lifetime "Total studied" now derive from finalized `StudySession.durationMin` records, combining solo and live-room sessions and ignoring stale counter drift.
- Accuracy verification with a temporary account: one finalized minute returned `goalAchieved=1` and `totalMinutes=1`. No shared users were reset because localhost uses the configured shared Supabase Postgres host, not an isolated local database.
- Validation: TypeScript, lint, 6/6 tests, and production build passed after stopping the local dev process that had locked Prisma's Windows query engine.
- Hardened daily/weekly/session-summary date bucketing around local midnight by filtering finalized sessions through the user timezone instead of UTC-midnight ranges. Re-ran TypeScript, lint, 6/6 tests, and production build successfully.
- Authorized study-state reset completed across all 29 users: 151 StudySessions, 9 Timelapse metadata rows, 31 UserBadge awards, and 0 leaderboard snapshots were cleared; all 29 profiles now have 0 minutes, 0 XP, level 1, and 0 legacy room minutes; all goals have 0 achieved minutes; all streaks are reset; and all live allowances have 0 consumed seconds with no active session. Users, authentication, subscriptions (29), payments (38), rooms, and communities were preserved.
- Added database-backed weekly leaderboard fixtures using all 29 existing users via `scripts/seed-weekly-leaderboard.ts`. Fixtures live only in `LeaderboardSnapshot(scope=global_demo, period=weekly)` and do not affect study totals, goals, XP, streaks, or badges. The global weekly API merges real finalized sessions dynamically, so logged-in users' real activity changes their ranking. API verification returned 10 ranked database users; TypeScript, lint, 6/6 tests, and production build passed.

- Fixed free live-room enforcement: the 30-minute allowance now resets after 34 hours, the presence join cannot bypass the token gate, and a final-session close is rechecked before a new room session starts. Exhausted users are blocked server-side and shown a pass link.

- Diagnosed Razorpay live-payment failure: the local environment is using an `rzp_test_` key, while live order creation requires matching `rzp_live_` credentials configured in Vercel Production and a redeploy. The order API does not use the website URL when creating orders.

- Created the native Expo/React Native Android project under `/app`; website source files were not imported or modified.
- Added secure token persistence, API-contract client targeting the existing website origin `https://www.sankalpstudylive.in/api`, onboarding, dashboard, communities, rooms, study/Pomodoro, profile/avatar picker, friends, leaderboard, notifications, settings, pricing, theme switching, and LiveKit room integration.
- Added native LiveKit WebRTC and companion WebRTC dependency; configured camera/microphone permissions, adaptive stream, dynacast, and release resource shrinking/minification settings.
- TypeScript check passes. Expo prebuild passes. Expo Doctor could not run because the bundled local CLI rejects its config command.
- Release compilation reached native LiveKit and JS bundle tasks; a subsequent build was interrupted while still compiling and needs one final uninterrupted run.

## 2026-09-25 � Capacitor Android Prototype

- Created Capacitor WebView wrapper at \c:\Users\athar\Desktop\sankalp-capacitor\ pointing to production https://www.sankalpstudylive.in. Zero changes to backend, APIs, database, or business logic.
- Added AndroidManifest.xml with camera/microphone/storage/network permissions and HTTPS deep links for sankalpstudylive.in.
- Added MainActivity.java with wake lock (screen stays on during study sessions) and hardware acceleration for WebRTC video.
- Added network_security_config.xml enforcing HTTPS-only for all domains.
- Added App Links verification file at public/.well-known/assetlinks.json with debug and release SHA256 fingerprints. This enables Android to redirect OAuth callbacks back into the app instead of Chrome.
- Debug APK built successfully (264 tasks, 2m44s). Email/password auth confirmed working.
- Known limitation: Google OAuth opens Chrome Custom Tab (expected behavior for Supabase PKCE flow); App Links + assetlinks.json fix routes the callback back to the app automatically once deployed to Vercel.


## 2026-10-07 — Scheduled session foundation

- Added additive `ScheduledSession` and `ScheduledSessionParticipant` Prisma models for community-linked accountability sessions. Planning intent is unique per user/session and is separate from verified `StudySession` records.
- Added `/api/scheduled-sessions` GET/POST and `/api/scheduled-sessions/[id]/intent` POST/DELETE. All community membership, room ownership, timing, and duplicate-intent checks remain server-side.
- Added the community detail Upcoming sessions section with separate real live-presence and planning-intent counts. Live session CTA routes through the existing room flow; planning intent does not consume allowance or award study credit.
- No migration or database push was executed. `prisma validate`, `prisma generate`, `bunx tsc --noEmit`, and `bun run lint` passed.

## 2026-10-07 — Native React Native application


- Added the isolated Expo Router React Native application under `application/`; existing website source and backend routes remain unchanged.
- Added native authentication/session persistence, onboarding, dashboard, study/Pomodoro session flow, rooms with the existing LiveKit token endpoint and native LiveKit renderer, communities, friends, leaderboard, notifications, profile, settings, session summary, privacy, and room creation surfaces.
- The app client uses the existing `/api` contract and bearer token; study duration, XP, streaks, badges, entitlements, and authorization remain server-owned.
- `application` type-check and lint pass; Expo Android export and prebuild pass. Native Gradle compilation reached dependency compilation but could not download Maven React Native artifacts because `repo.maven.apache.org` was not resolvable in the build environment.
- Resolved the Maven/DNS condition after repository/network verification and retained the Expo/RN versions; pinned LiveKit packages to the RN-compatible versions already used by the application. Debug and release Gradle builds completed successfully.
- Fixed the release-only native startup crash by pinning `react-native-svg` to `15.12.1`, whose Android native sources are present and autolink correctly. The crash was `RNSVGPath` missing from the native ViewManager registry.
- Release APK installed on `Medium_Phone` and reviewed with the supplied demo account. Captured screenshots under `application/verification/` for launch, authenticated dashboard, study timer, rooms, room detail, communities, profile, leaderboard, friends, notifications, settings, sign-out, and relogin.
- Verification found no live room participants for the demo account (rooms report offline/0 participants). The LiveKit join action remained pending against the local backend token path, so real participant video/camera permission and allowance enforcement could not be truthfully marked as passed. Website code was not changed by this verification work.

## 2026-10-07 — Native device API endpoint and LiveKit verification

- Fixed the mobile room join contract to consume the backend's `serverUrl` token response, admit study presence through `/api/rooms/[id]/presence`, heartbeat and leave server-side, and preserve the microphone-disabled rule.
- Updated the LiveKit client to `2.20.1`, registered React Native WebRTC globals, guarded placeholder tracks, and added a Hermes `DOMException` compatibility polyfill. This resolved the WebRTC detection error and release startup crash.
- Verified on `Medium_Phone`: authenticated room join, server-authoritative elapsed time and free allowance countdown, real LiveKit camera video, camera off/on, microphone disabled, host-only Pomodoro enforcement, native timelapse start/recording/stop UI, and leave/reconnect behavior. Screenshots are in `application/verification/`.
- Fixed physical-device API configuration by adding `application/.env` with the deployed HTTPS API endpoint and added a diagnostic network error containing the configured endpoint. For local backend testing on a phone, set `EXPO_PUBLIC_API_URL=http://192.168.1.42:3000` (or the current computer LAN address) before building; the phone and computer must be on the same Wi-Fi and the server must listen on the LAN interface.
- Final release build command: `application/android/gradlew.bat app:assembleRelease --no-daemon`. APK generated at `application/android/app/build/outputs/apk/release/app-release.apk`, 144,567,295 bytes. Installation on `Medium_Phone` succeeded.

## 2026-10-07 — Website parity pass and native home routing

- Compared the authenticated website dashboard/profile/login surfaces against emulator screenshots using the supplied demo account.
- Added native Google OAuth entry, email sign-up toggle, richer profile data (streak calendar, activity heatmap, badges, sessions, communities, referrals), native Study Journal, server-backed Pomodoro settings, notification preference toggles, and room tools for hand raise, reactions, chat, and friend invites.
- Added website-parity dashboard actions: `Solo study` routes to the native Study tab and `Join a room` routes to the native Live rooms list. Verified both routes on `Medium_Phone` with screenshots.
- Application type-check and lint pass; root `bun run lint` passes with one existing accessibility warning for the profile image.
- Final APK rebuilt and installed successfully. APK size: 145,144,441 bytes. Verification screenshots: `application/verification/dashboard-primary-actions-final-2.png`, `dashboard-solo-route.png`, `dashboard-room-route.png`, `login-google-signup.png`, `study-pomodoro-updated.png`, and `profile-badges-calendar-final.png`.

## 2026-10-07 — Android status-bar layout correction

- Increased the shared native screen top inset from 20dp to 44dp so dashboard and tab-screen headers no longer render underneath the Android status bar on physical phone layouts.
- Rebuilt and installed the release APK on `Medium_Phone`; verified the authenticated dashboard header, primary actions, stats, goal, and weekly activity after the change.
- Verification screenshot: `application/verification/dashboard-safe-area-fixed-2.png`.
## 2026-10-07 — Native LiveKit video controls and timelapse gating
- Updated only `/application` for the room-control request; the website code was left untouched.
- Added a Video action to the floating room toolbar with native LiveKit video on/off and front/back camera flip controls.
- Timelapse now requires room video to already be on and shows a clear “Turn on video first” alert otherwise; it no longer enables video implicitly.
- Turning room video off stops an active timelapse before cleanup.
- Application typecheck and lint pass; release APK rebuild is in progress/verification follows.

## 2026-10-07 — Auth and network responsiveness
- Added an in-memory auth-token cache so authenticated API calls do not hit AsyncStorage repeatedly.
- Added a 12-second request timeout with a user-readable timeout error instead of indefinite spinners.
- Login/session bootstrap now skips `/auth/me` when no token exists and runs auth sync plus profile hydration in parallel.
- Sign-out now clears the local session and app state immediately while Supabase sign-out continues in the background.
- Room leave now navigates/disconnects immediately while the server presence-leave request is sent asynchronously.
- Replaced mobile Google browser OAuth launch with native Google Sign-In account selection and Supabase `signInWithIdToken`; configured the existing public Supabase Google Web Client ID in the app environment.
- Emulator verification confirms Google now launches through Google Play Services inside the app, not Chrome. The configured OAuth project still returns `DEVELOPER_ERROR` until Android OAuth registration includes package `com.sankalp.study` and the APK signing SHA-1 `2E:AE:DC:E5:A8:47:5B:EC:0F:3F:1E:99:DE:69:C6:7A:D3:78:D7:AF`.
- Corrected the signing diagnosis: the actual release APK is signed by `application/android/app/debug.keystore`, SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`. The prior `2E:AE...` fingerprint was from the unrelated global debug keystore.

## 2026-10-07 — Room exit, admission resilience, and personal Pomodoro
- Room Leave now immediately replaces the route with Rooms and sends server presence cleanup asynchronously.
- Failed room admission now disconnects and exits the LiveKit surface immediately; the presence join request has a bounded 30-second allowance for backend cold starts.
- Replaced the floating room Pomodoro actions that incorrectly called the host-only shared timer with a personal Pomodoro bottom sheet: start, pause, resume, reset, timestamp-based countdown, rounds, short/long breaks, and persisted `/pomodoro/settings` values.
- Release APK rebuilt successfully and installed on the emulator. Typecheck and lint pass.

## 2026-10-18 — Native audit and correctness fixes

- Added `IMPLEMENTATION_AUDIT.md` with the website/native feature matrix, evidence limits, and remaining verification work. The requested mobile contract and architecture documents were absent from the checkout, so no contract text was invented.
- Fixed native auth bootstrap to complete `/auth/sync` before reading `/auth/me`, avoiding a first-login race.
- Fixed native solo-study sessions to retain the server-issued session ID and stop that exact session instead of selecting an arbitrary active session.
- Changed native study elapsed time to derive from wall-clock timestamps so backgrounding/resume does not lose or invent time. Server duration remains authoritative.
- Fixed the root timelapse multipart route's TypeScript compatibility cast for Next's legacy `FormData` type; runtime behavior remains the standard Web API `FormData`.
- Added native study start/stop in-flight guards and removed an inert room allowance button.

## 2026-10-18 — Release APK delivery

- Added a native room-list retry/error state and retained server-authoritative room/session behavior.
- Ran `application\android\gradlew.bat app:assembleRelease --no-daemon`; build succeeded.
- Copied the release artifact to `builds\Sankalp-StudyLive.apk` (145,488,533 bytes), package `com.sankalp.study`, version `1.0.0`.
- SHA-256: `B6E531113EB4AB13730578B8C61AD135A500DFB6FE9122D24C3ACD2CE1A86510`.
- `adb devices` found no attached emulator/device, so install and launch verification remain blocked. The APK is a release build signed with the existing local debug keystore configuration.

## 2026-11-30 — Live room allowance, exit, and Focus Pass

- Web and Android now start the countdown at presence admission, display the shared server balance, and check with the server when the countdown reaches zero.
- Leaving a room finalizes the identified study session and saves its free-room time before returning success. Normal exits stop the clock at the server’s receipt of the leave request. Lost connections use the existing heartbeat timeout.
- Web Pomodoro reset now resets the personal timer without ending room attendance. Both clients return to Rooms after zero-minute sessions and open the summary after the server confirms a session with recorded study minutes.
- Android now opens a Focus Pass purchase modal when the free allowance is exhausted, using the existing Razorpay checkout. Membership passes are accessible from Today and Rooms.
- Added regression coverage for leaving and rejoining with 27 minutes, duplicate/stale leave requests, heartbeat timeout, short-session finalization, and the first allowance read after several days away. The mobile contract and architecture files are absent from this checkout. The changes use the existing shared endpoints and database schema.
- All 12 tests passed. Web and Android TypeScript and lint checks passed. Built and signature-verified the Android APK at `application/android/app/build/outputs/apk/release/app-release.apk` with the project's existing signing setup. The backend changes were not deployed, and live room/device and Razorpay checkout verification remain pending.

## 2026-11-30 — Android study theme and motion

- Installed and applied `vercel-react-native-skills` to the existing Expo app. Introduced a paper-and-forest light theme and a matching dark theme, then redesigned sign-in, Today, the solo study timer, and bottom navigation around the main study actions.
- Added native-driven entry, press, tab, and daily goal animations with a shared system reduced-motion preference. Kept the existing authentication, API routes, study session handling, and server-provided progress data.
- The mobile contract and architecture documentation were absent from this checkout. Checked the Prisma models and existing API responses before updating the mobile UI.
- All 12 repository tests passed. Checked Today and its daily goal, the Study timer and Pomodoro selector, sign-in, dark mode, and navigation with Android animations disabled on an emulator. Restored the emulator’s theme and animation settings after testing.
- Root and mobile lint and mobile TypeScript checks passed. Built, signature-verified, and installed the final release APK at `application/android/app/build/outputs/apk/release/app-release.apk`, then confirmed the updated dashboard loaded with actual goal data.

## 2026-11-30 — GitHub release preparation

- Removed obsolete implementation reports and refreshed the root README for the existing web and Android apps. Excluded machine-local SDK files, signing material, audit captures, APKs, and tool caches from Git. Separated web and Android checks.
- Added release signing through environment variables and an additive SQL patch for the scheduled session tables. The SQL patch targets databases on the prior schema and is applied separately from Git.
- Removed the root `.env` from version control and retained the local copy. Credentials committed previously remain in Git history and require rotation.
- Moved shared notification and study-session helpers out of Next.js route modules so production route validation accepts the handlers.

## 2026-12-09 — StudyStream research

- Audited StudyStream’s public pages, guest room access and standalone Pomodoro. Tested key guest interactions, measured visible CSS motion and compared documented member features with Sankalp’s existing components and Prisma schema.
- Saved the research report and browser captures under `audit-output/studystream-2026-12-09/`. The mobile contract and architecture documents referenced in `AGENTS.md` are absent from this checkout. No product code changed. `bun run lint` passed.

## 2026-12-09 — Website password recovery

- Added a Forgot password link to sign-in and a public reset page using the existing Supabase Auth project. The Settings reset action uses the same flow. The email link completes PKCE in the browser that requested it, and replaying a used link returns the user to the request form.
- Disabled local password sign-in for accounts linked to Supabase so their old local password cannot bypass a Supabase password reset. Local-only accounts still use the existing sandbox login.
- Verified the browser flow with mocked Supabase responses, including password confirmation and rejection of a used link. The live site still needs a deployment and its `/reset-password` callback allowed in Supabase Auth redirect settings. Live email delivery was not tested.

## 2026-12-09 — Website audit remediation

- Worked through `audit-output/sankalp-live-2026-12-09/report.md` as an audit checklist. Kept the shared web API, Prisma schema, authorization and server-side session/XP rules; no mobile-only backend or new persistence was introduced.
- Reworked room entry, admission errors, already-active states and retries; hid room controls until admission/presence were confirmed; made exit persistence retryable and immediate re-entry idempotent. Added direct membership recovery and a neutral public host-name fallback across room and profile surfaces.
- Preserved requested sign-in destinations, made guest room/community discovery truthful, corrected leaderboard podium ranks, and added distinct scheduled-session loading, error and retry UI.
- Fixed small-screen dashboard/card widths. Added reduced-motion handling and an interruptible exam marquee; labeled example content and made icon controls and dialogs keyboard accessible.
- Aligned plan, allowance, expiry, community-limit and terms language. Reworked dashboard return actions and loading/error states; prevented duplicate solo sessions across tabs, added restored-session save/recovery, goal progress summaries, reflections and a private focus-task field. Fixed private timelapse thumbnail authorization and rendered ready, processing and failed items separately. Replaced the ambiguous zero-hour goal slider with validated daily-goal minutes.
- Browser verification used Chrome against an isolated app copy and disposable local PostgreSQL seeded with the demo account. Verified auth destinations, room join/leave/rejoin, membership denial recovery, short and credited session saves, timer reset while admitted, solo cross-tab and refresh recovery, summary/reflection/Journal, private timelapse states, profile/settings persistence, schedule unavailable/retry, leaderboard/friends empty state, keyboard sign-in and reduced motion. Captured screenshots and request/console results under `audit-output/sankalp-fixes-2026-12-09/` (gitignored).
- Final responsive browser matrix: all nine primary app routes at 320 px and 390 px, plus dashboard at 360 px and 430 px. No horizontal overflow, failed API responses, console errors or page errors. Dashboard goal/ranking/room/badge error states each recovered after retry.
- `bun run lint`, `bunx tsc --noEmit`, and `bun test` passed; 12 tests passed. Re-read `AGENTS.md` and `prisma/schema.prisma`; `docs/mobile-contract.md` and `docs/architecture.md` are absent from this checkout. Production deployment, real email delivery, purchases and live scheduling remain outside the local browser verification.
- Conditional ideas from the report that need verified user stories, usage evidence or a product decision (permissioned testimonials, retention instrumentation, public task sharing, scene motion, subgroups and persistent favorites) remain future evaluation items rather than being presented as completed audit fixes.

## 2026-12-09 — Live production verification

- Rechecked the deployed site in the connected browser. Public home, login, signup, reset-password, room list, GATE community, dashboard and leaderboard rendered; the browser console had no app errors or warnings during these checks.
- Joined General Study Focus Room. Click-to-connected took 27.3 seconds; the room token request took 7.4 seconds and the presence join request took 19.0 seconds. The first post-admission camera state was off; camera on and off both worked while the microphone remained muted.
- Leaving finalized a server-recorded one-minute session (+10 XP). The leave request took 13.8 seconds and the session-summary request took 10.4 seconds; the summary was visible about 22.6 seconds after leaving. A rejoin after the summary appeared succeeded in 26.3 seconds; that repeat session also saved one minute (+10 XP), and its exit summary appeared 22.0 seconds after the leave action. Sub-second rejoin was not measured.
- The GATE scheduled-sessions request returned HTTP 503 and the community page showed “Could not load scheduled sessions” with a Retry schedule button. The dashboard measured 390 px wide with a 390 px document width; the weekly leaderboard podium matched ranks 1–3.
- Signup and reset forms rendered and rejected empty submissions with required-field validation. No real signup or password-reset email was submitted; live email delivery still needs an approved test recipient. The reset callback uses `/reset-password`, which must be allowlisted in Supabase Auth redirect URLs.
- `bun run lint` passed. No product code changed during this verification; this entry records the production browser findings.

## 2026-12-09 — Room latency improvements

- Parallelized independent room/profile lookups during token issuance and parallelized community-membership and entitlement reads in both token issuance and presence admission. Admission checks and the server-side allowance claim remain authoritative.
- Moved the normal session-backed leave path ahead of an unnecessary room lookup, and narrowed room/community selections used during admission.
- Reused the already-authorized session row during finalization and used the atomic update result to avoid a follow-up session read on successful leave.
- Parallelized independent user/session and goal/history reads for the session summary response.
- These code changes reduce avoidable database round trips, but a 1–3 second production target still needs deployment and timing verification. The prior production trace showed multi-second token, presence, and leave requests; database/API region, connection pooling, and LiveKit network latency may require infrastructure changes too.

## 2026-12-10 — Room entry and exit latency

- Timed the deployed Sankalp and StudyStream guest flows in the browser. StudyStream showed a playable video in 6.47 seconds and returned home in 0.68 seconds. Sankalp room token and admission requests took 7.16–8.98 and 15.95–16.62 seconds in two samples. One leave request took 11.35 seconds and its summary request took another 6.74 seconds. Sankalp response headers showed a Mumbai edge and Washington, D.C. compute. The configured PostgreSQL pooler is in Singapore.
- Set the next Vercel deployment’s function region to Singapore. Parallelized independent token, admission and leave reads and reused checked allowance snapshots under conditional database writes. The unchanged REST endpoints still enforce membership, allowance, server-side timing and single-session admission.
- Web renders the authorized LiveKit grid while attendance is confirmed. Study controls still require confirmed admission. Exit disconnects media and immediately opens a save status with retry. A confirmed short exit returns to Rooms, and a credited exit retains the session summary. Pending saves survive refresh in the same tab and are resolved before another admission attempt.
- Tested the patch in an isolated localhost app with a disposable PostgreSQL database and uniquely named rooms in the existing LiveKit project. Warm room grid rendered in 0.70–1.19 seconds and admission completed in 1.15–1.51 seconds. The exit screen appeared in 0.38 seconds with a save still pending. Verified short-session return to Rooms, rejoining, and a credited one-minute session with 10 XP. The first local summary request included development compilation. Browser timings and captures are under `audit-output/room-latency-2026-12-10/`.
- `bun test` passed 13 tests, including the stale-snapshot admission regression. `bun run lint` and `bunx --no-install tsc --noEmit` passed. The Android contract and architecture documents are absent from this checkout. Production timing verification remains pending.

## 2026-12-12 — Admin pass access and reward notifications

- Added active plan links and name, username, and email search to Admin > Users. Administrators can confirm a standard-duration grant, replacement, or revocation for another account.
- Added PATCH /api/admin/users/[id]/pass with grant_pass or revoke_pass, plan for grants, and version (current subscription updatedAt or null). The transaction updates shared access, schedules the free allowance, records the audit event, and replaces unread pass notices. Gifts do not charge or renew. Existing external billing continues independently. A later confirmed recurring charge restores the monthly plan.
- Added GET /api/notifications?passChange=true and reused the existing read endpoint on web and mobile. Both clients check every 30 seconds and support reduced motion. Expired and superseded gifts are suppressed.
- The referenced docs/mobile-contract.md and docs/architecture.md were absent. Used the existing Prisma models and shared REST conventions. No schema changes.
- Passed bun test (30 tests including mocked API cases), web and mobile TypeScript checks, and bun run lint. No live payment, production database, or device testing.

## 2026-12-12 — Website theme and motion

- Replaced the green web theme with indigo and lavender surfaces, warm highlights and a navy dark mode. Kept the original logo, live status cues and community colors. Added an original WebP study illustration and retained the six-person sample room in an accessible dialog.
- Added responsive public navigation, progress on scroll, staggered section and card entrances, focus states, theme and timer transitions. Kept native scrolling and respected reduced motion for the new effects. Updated dashboard, pricing, rooms, community lists, Solo Study and SVG/chart styling. No app, service or schema edits in this design pass.
- Reviewed Motion useScroll/useInView, the web.dev animation guide, Radix color roles and WCAG contrast guidance. Used the existing Framer Motion dependency.
- Chrome checks with intercepted API fixtures covered desktop and mobile widths, both themes, reduced motion, room preview, exam search, FAQ, pricing, authentication redirects, dashboard, Solo Study, rooms and communities. Verified the scroll progress transform and that switching timer modes retained the typed task. On a 360 by 800 viewport the Stop and save button ended at y=658 above the bottom nav at y=735. No production payments or live calls tested.
- All 30 automated tests, TypeScript and lint passed.

## 2026-12-12 — Website guest room previews

- Added signed-out exam search, room links and active student totals refreshed every 15 seconds from admitted sessions. Preview access covers open, listed public default rooms only.
- Added a ten-minute signed browser pass shared across rooms, viewer-only LiveKit grants through the existing token route, countdown, disconnect and sign-in prompts. Guests never create memberships, study sessions or XP. Server timers are backed by sweeps on member heartbeats. Clearing cookies can reset anonymous access.
- Required authentication for member room details, chat, presence, whiteboard and reaction reads. No Android client or schema edits. The referenced mobile contract and architecture documents were absent.
- Verified local GATE and General Study guest connections, continuing countdown, exam search, camera sign-in prompt and 401s for protected endpoints. Both rooms were empty. Expiry was tested in unit tests. All 23 website tests, TypeScript and bun run lint passed.

## 2026-12-13 — Web typography and study room preview

- Reviewed public StudyStream destinations, Focusmate, Study Together and video accessibility/performance guidance. Recorded findings in docs/web-ui-review.md.
- Reworked landing hierarchy, guest entry, search, marketing navigation and shared small type sizes. Edited nine supplied videos into three silent crossfading loops with WebP posters, phone scene switching, pause controls and visibility, reduced-motion and data-saving checks.
- No backend, schema or Android changes. docs/mobile-contract.md and docs/architecture.md were absent.
- Checked Chrome at 320, 390, 640, 768, 1024 and 1440 CSS pixels, mobile scene changes, pause, offscreen playback, reduced motion and guest navigation. All 23 web tests, TypeScript and lint passed. Physical devices and authenticated pages were not tested.

## 2026-12-13 — Direct General Study entry and private sound controls

- Linked the public homepage, signed-in dashboard and Android Today screen to the official General Study room using existing discovery and admission flows. Guest access stays view-only.
- Removed guest collaboration prompts and the Android chat, whiteboard, hand and reaction controls and message polling. Kept invites and shared timers. Added local rain, waves, brown noise and white noise with volume and stop controls. Closing the panel keeps playback running.
- Checked Chrome guest and demo sign-in, direct admission and Web Audio levels for all four sounds. Installed the debug build on Medium_Phone. Confirmed all four player states, one active audio track and zero after leaving. Fixed a released-player error found on first exit. Local screenshots are under application/verification/general-study. Demo visits used room allowance.

## 2026-12-13 · Public website navigation and study tools

- Reviewed StudyStream home and seven public menu destinations through their footers. Saved screenshots and motion notes in the sibling Sankalp-review directory outside the app.
- Removed Pricing from both public menus. Kept billing routes and the footer link. Added section links, a first-session walkthrough, support email, interactive Pomodoro plans and an opt-in ambient sound sampler. Guest visitors can browse exam communities before sign-in.
- Shared existing Solo Study presets with the landing preview. Pass only an allowed preset to the existing timer through the sign-in destination. No backend or session accounting changes.
- Checked desktop and mobile navigation, reduced motion, preset selection, audio start/stop and the sign-in destination. Ran ESLint and TypeScript. The mobile contract and architecture docs named in AGENTS.md were absent from this checkout.

## 2026-12-13 · Sankalp identity
- Created a folded-page S and custom wordmark in public/logo.svg and public/branding/wordmark.svg. Regenerate lockups and platform exports with node scripts/export-brand.mjs.
- Updated web light/dark headers, compact mark, favicons and social artwork, Expo sign-in, launcher and splash assets. No API or schema changes.
- Checked both website themes at 375, 440 and 1360 pixels. Lint, web and app type checks and Android x86_64 debug build passed. Left the active emulator session running.

## 2026-12-13 · Original lettering
- Restored the original Sankalp and STUDY LIVE outlines from the prior light logo, using indigo and violet on light backgrounds and white and lavender on dark backgrounds. Re-exported web and app wordmarks. The folded-page symbol and launcher icons are unchanged.

Reduced the original two-line lettering by 26% relative to the symbol in web and app exports. Verified light and dark headers at three widths and checked the app wordmark.

## 2026-12-13 · Signed-in web experience
- Reviewed local screenshots with synthetic account data before editing. Recorded findings, research and scope in docs/member-ui-review.md.
- Updated dashboard hierarchy, responsive navigation, page search, study controls, room discovery, communities, profiles, journal, friends, rankings and shared typography and motion. Kept public landing design, API, auth, Prisma and session accounting unchanged.
- Checked desktop and mobile screenshots, keyboard and mobile navigation, reduced motion, dashboard expansion and timer task retention. bun run lint and bunx tsc --noEmit passed. The two contract and architecture files named by AGENTS.md remain missing.

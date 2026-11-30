# Sankalp

Sankalp is a study platform for students preparing for exams. It offers solo focus sessions, LiveKit study rooms, community scheduling, study goals, and progress tracking. The Next.js website and Expo Android app share the same API, Supabase authentication, and PostgreSQL database. The server calculates verified study time, XP, streaks, and badges.

## Website

Install dependencies with `bun install`. Configure `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Configure the server-side LiveKit, Razorpay, and email credentials for the features your deployment uses. Run `bun run dev` for local development and `bun run build` for the production build.

For a database provisioned from the previous Prisma schema, apply [the scheduled sessions SQL patch](prisma/patches/20261130_scheduled_sessions.sql) before enabling the new scheduling endpoints. Fresh databases can use the current [Prisma schema](prisma/schema.prisma).

## Android

In `application/`, run `npm ci` and copy `.env.example` to `.env`. Use the website’s API URL and the same Supabase project. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` if enabling Google sign-in. Use `npm run android` for local development.

For an Android release, configure the signing credentials outside Git using `SANKALP_ANDROID_KEYSTORE`, `SANKALP_ANDROID_STORE_PASSWORD`, `SANKALP_ANDROID_KEY_ALIAS`, and `SANKALP_ANDROID_KEY_PASSWORD`. Run `./gradlew app:bundleRelease` from `application/android/` (`gradlew.bat` on Windows). Release builds without signing credentials produce unsigned artifacts.

Run `bun run lint` and `bun test` at the repository root. Run `npm run lint` and `npm run typecheck` in `application/`. See [AGENTS.md](AGENTS.md) for shared backend rules.

# Home Hub

One web app for the kitchen tablet and phones, plus a small Android launcher that makes it the tablet's home screen.

- `web/`: the Next.js app. Run `npm install`, then `npm run dev` (port 3100). Vercel deploys this folder.
- `launcher/`: the Android launcher. Run `gradlew assembleDebug` with JDK 17, then copy the APK to `web/public/home-hub.apk`. The web address is set in `gradle.properties`.
- `supabase/migrations/`: the `home_hub` database schema.
- `data/`: scripts that imported the old recipes.
- `WRITING.md`: how the app's words are written. Shadows and other design tokens are in `web/src/app/tokens.css`.

## Access

The server needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (in `web/.env.local` here, and in Vercel). Never commit the key.

- The tablet is approved once with a setup code: `node --env-file=.env.local scripts/setup.mjs tablet` in `web/`.
- A phone is approved once with the tablet's **Add phone** QR code, then signs in with a profile and 4-digit code.
- Five wrong codes lock that profile for 15 minutes.
- To remove a device, set `revoked_at` on its row in `home_hub.devices`.

`scripts/smoke.mjs` checks all of this against the real database and cleans up after itself.

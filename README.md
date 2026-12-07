# Home Hub

One web app for the kitchen tablet and phones, plus a small Android launcher that makes it the tablet's home screen.

- `web/`: the Next.js app. Run `npm install`, then `npm run dev` (port 3100). Vercel deploys this folder.
- `launcher/`: the Android launcher. Run `gradlew assembleDebug` with JDK 17, then copy the APK to `web/public/home-hub.apk`. The web address is set in `gradle.properties`.
- `supabase/migrations/`: the `home_hub` database schema.
- `data/`: scripts that imported the old recipes.

The shopping list is sample data in server memory and isn't connected to the database yet.

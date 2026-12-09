<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# BellCraft Automatic School Bell System

BellCraft contains a React/TypeScript dashboard, an Express API, Firebase Realtime Database integration, and generated ESP32 firmware.

## Local development

**Prerequisites:** Node.js 24.12.0 or later

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env`; if using a non-default Firebase project, set both `FIREBASE_PROJECT_ID` and `FIREBASE_DATABASE_URL`.
3. Configure Google Application Default Credentials for a Firebase service account with only the required Realtime Database access. For local Google Cloud SDK use, run `gcloud auth application-default login`.
4. Start the complete Vite/Express development server with `npm run dev:all` (`npm run dev` is an alias). One process serves both the API and frontend.
5. Run `npm test` for schedule time tests, `npm run lint` for the TypeScript check, and `npm run build` for the frontend production build.

The backend uses Application Default Credentials; Firebase Admin credentials must never be placed in frontend variables or committed. Do not expose a service-account JSON file in a public deployment.

## Firebase and ESP32 deployment

1. Review and publish `database/database.rules.json` in a staging Firebase Realtime Database first. Rules are not deployed automatically by this repository.
2. Provision the backend identity with Firebase Admin access to the configured project and set both `FIREBASE_PROJECT_ID` and that project's `FIREBASE_DATABASE_URL`. The backend stores hardware bridge records, device registry records, and school registry metadata under the server-only `backendData` branch. User, school, and schedule records already use Firebase Realtime Database. Lamp settings are stored per school under `lampSettings/{schoolId}` and mirrored to the ESP32 live feed; the firmware caches them in flash-backed NVS.
3. On first startup, BellCraft idempotently imports any legacy `hardware-bridge.json`, `esp32-devices.json`, and `schools-registry.json` files from `BELLCRAFT_LEGACY_DATA_DIR` (or the old `BELLCRAFT_DATA_DIR` location). Existing Firebase records are preserved; the source files remain untouched as backups. Check server logs for the migration result.
4. For local development, point `FIREBASE_DATABASE_EMULATOR_HOST` to a running Realtime Database Emulator so development and migration tests cannot mutate production data. Then run `npm run dev:all`; it starts the API and Vite frontend together.
5. Hardware-feed access is restricted to signed-in school members in Firebase; ESP32 firmware accesses its live/schedule streams and status-write endpoint through the BellCraft API. In Firmware Settings, set **BellCraft Server URL for ESP32** to a host reachable from the board. Do not use `localhost` or `127.0.0.1`; for local development use the server computer's LAN IP and allow port 3000 through its firewall, or use the deployed HTTPS host. Reflash controllers after changing the URL. Firmware V2.46 performs asynchronous Wi-Fi scans, gives the strongest configured visible network up to 10 connection attempts before moving on, retries indefinitely in new cycles, and resumes API and schedule synchronization after reconnecting. Keypad PIN changes require an HTTPS backend; firmware reports full success only when the server confirms the update and the new hash is read back from NVS. For local HTTP development, change the PIN through the web settings instead.
6. Test each school and board in a staging project first. Verify persistence after backend restarts, multi-instance record visibility, network loss/recovery, command acknowledgement, and service-lock behavior before rollout.

The device key is a bearer credential embedded in controller firmware and stored in each school's hardware configuration. The API scopes that key to the matching device's live/schedule reads and status updates; it cannot write commands or other feed paths. Treat firmware and database access as sensitive. Rotate the key and reflash the board if it is exposed.

## Operational limits and verification

- Firmware stores at most 60 schedule entries per board; the application rejects additional entries and reports oversized sync requests.
- A database write confirms that a command was queued, not that the ESP32 received it or that a relay/bell physically operated. The firmware heartbeat reports device presence and command acknowledgement, but there is no acoustic or relay-position sensor confirmation.
- `npm test` covers schedule-time and inquiry rate-limit logic. Backend API, migration, and Firebase Emulator integration tests are still needed. A successful build does not verify production Firebase rules, backend credentials, network behavior, or physical hardware.
- Do not approve commercial production solely from local checks. Complete staging Firebase rules tests, database migration verification, end-to-end board testing, and operational monitoring first.

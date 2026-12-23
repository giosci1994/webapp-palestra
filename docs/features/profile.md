# Profile

## Overview

The Profile page (`frontend/src/pagine/Profilo.jsx`) holds the user's data and settings, in tabs:

| Tab | What it holds |
|-----|---------------|
| Profilo | Photo, name, birth date, weight, height, gender, bio, fitness goal, gym, request to become a trainer |
| Notifiche | Push notifications on this device and which ones to get |
| Privacy | What other members can see, gamification on/off, how long the chat messages you send are kept, data export |
| Personal Trainer | Your trainer, or finding and joining one |
| Sicurezza | Password, passkeys, linked devices |
| Fatturazione (billing) | The plan (free, every feature included) and a Buy Me a Coffee button to support the project (`LINK_DONAZIONI` in `utils/costanti.js`) |
| Legal & Compliance | Terms, privacy and cookie policies, app info |
| Elimina Account | Deletes the account and its data |

## Backend API (`/api/v1/utenti`)

### `PATCH /profilo`

Updates the profile. Allowed fields:

| Field | Type | Description |
|-------|------|-------------|
| `nome` | string | Display name |
| `immagineProfilo` | string | Base64 JPEG (up to about 300 KB) |
| `dataNascita` | date | Birth date |
| `pesoKg` | float | Weight in kg |
| `altezzaCm` | int | Height in cm |
| `genere` | string | "M", "F", "Altro" |
| `bio` | string | Up to 200 characters |
| `obiettivoFitness` | string | "Massa Muscolare", "Definizione", … |
| `pesoObiettivoKg` | float \| null | Weight goal, 30 to 300 kg; removing it removes the pace |
| `ritmoSettimanaleKg` | float \| null | Chosen pace in kg per week, -1.5 to 1 (negative to lose) |
| `preferenzeVisibilita` | string (JSON) | `{"palestra":true,"peso":false,...}` |
| `gamificationAttiva` | boolean | XP, levels and badges on or off |
| `palestraId` | int \| null | The user's gym |

### Other endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/profilo` | The signed-in user |
| POST | `/cambia-password` | `{ "vecchiaPassword": "...", "nuovaPassword": "..." }` |
| GET | `/info-app` | Version, stack and changelog from `version.json` |
| GET | `/esportazione` | Every piece of the user's data, as a JSON file |
| DELETE | `/account` | Deletes the account |

## Frontend

- **Photo**: cropped to a square (`componenti/comuni/RitaglioFoto.jsx`), redrawn at 400×400 and saved as JPEG at 85% quality.
- **Visibility switches**: saved as soon as they are tapped.
- **App info**: a drawer with the app and server versions, the stack and the changelog.

## Versions

`version.json`, at the root of the repository, is the app's version: number, build date, user-facing changelog and stack. The backend reads it at startup, and Vite publishes it as `/version.json` at every build. Clients download it every 2 minutes and update themselves when it changes. How a version reaches the server is in [`deploy/README.md`](../../deploy/README.md).

## Progress photos

On the body composition page (`/composizione`, `FotoProgressi.jsx`), under the measurements. Only their owner sees them: there is no route for a personal trainer or an admin, API tokens are refused, and they are never logged or shared.

- The phone resizes them (`utils/riduciFoto.js`): a JPEG with the longest side of 1080 px, about 250 KB, and a small one for the gallery. Redrawing them drops the camera's metadata, location included.
- The server (`/api/v1/foto-progressi`) takes JPEGs up to 400 KB, at most 100 per user, and stores them in the database (`foto_progressi`).
- `GET /foto-progressi/esportazione` is the ZIP file of Profile → Privacy; the JSON export lists only dates and notes.
- They are deleted with the account.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/foto-progressi` | The list, newest first, with the small images |
| GET | `/foto-progressi/:id` | One photo in full size |
| GET | `/foto-progressi/esportazione` | All of them in a ZIP file |
| POST | `/foto-progressi` | Add one: `data` (YYYY-MM-DD), `immagine`, `miniatura` (JPEG data URLs), `nota` |
| DELETE | `/foto-progressi/:id` | Delete one |

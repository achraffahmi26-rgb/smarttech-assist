# Lancer SmartTech Assist

## Lancer le projet (commandes terminal)

### Prérequis

- **Node.js 20 ou plus** (développé et testé avec Node 24) et npm.
- Git. Aucun MySQL requis en développement : SQLite suffit.

### 1. Cloner et installer

```bash
git clone https://github.com/achraffahmi26-rgb/smarttech-assist.git
cd smarttech-assist
```

### 2. Backend (terminal 1) — http://localhost:4000

```bash
cd backend
npm install
cp .env.example .env  # configuration locale SQLite (Windows PowerShell : Copy-Item .env.example .env)
npm run db:generate   # client Prisma (schéma SQLite de développement)
npm run db:push       # crée les tables dans la base SQLite locale
npm run db:seed       # données de démonstration + comptes démo ci-dessous
npm run dev           # API sur http://localhost:4000 — Swagger : http://localhost:4000/api/docs
```

Vérification rapide : `curl http://localhost:4000/api/health` doit répondre
`{"status":"ok",...}`. Arrêt : `Ctrl+C` dans le terminal.

### 3. Mobile / web (terminal 2)

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start        # Expo Go (QR code)
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start --web  # navigateur
```

- **Téléphone physique (même Wi-Fi)** : remplacez `localhost` par l'IP LAN
  de la machine qui héberge le backend, par exemple
  `EXPO_PUBLIC_API_URL=http://192.168.1.10:4000 npx expo start`.
- **Windows PowerShell** : la variable se définit ainsi avant la commande :

```powershell
$env:EXPO_PUBLIC_API_URL="http://localhost:4000"
npx expo start
```

- **Tunnel** (réseaux différents) : exposez le backend
  (ex. `npx localtunnel --port 4000`), puis
  `EXPO_PUBLIC_API_URL=https://VOTRE-TUNNEL-BACKEND npx expo start --tunnel`.

Arrêt : `Ctrl+C` dans chaque terminal.

> **« Erreur serveur » à la connexion ?** Vérifiez d'abord
> `http://localhost:4000/api/health` : s'il répond `{"status":"ok"}`,
> le backend tourne — relancez alors le mobile avec
> `EXPO_PUBLIC_API_URL` défini **avant** `npx expo start`, dans le même
> terminal (sur le web local, l'app vise `http://localhost:4000` par
> défaut). Si le port 4000 est déjà pris (`EADDRINUSE`), un backend
> tourne déjà : ne le relancez pas. Aucun XAMPP/MySQL n'est requis en
> local : la base de développement est SQLite.

## Expo Go (test sur téléphone)


1. Installez **Expo Go** (App Store / Google Play).
2. Démarrez le backend (ci-dessus), puis exposez-le au téléphone :
   même Wi-Fi → IP LAN ; sinon un tunnel (ex. `npx localtunnel --port 4000`).
3. Lancez Metro en tunnel avec l'URL publique du backend :

```bash
cd mobile
EXPO_PUBLIC_API_URL=https://VOTRE-TUNNEL-BACKEND npx expo start --tunnel
```

4. Scannez le QR code affiché avec l'appareil photo (iOS) ou Expo Go
   (Android). La session tunnel est temporaire : elle vit tant que la
   commande tourne.

`mobile/eas.json` contient les profils EAS (development/preview/
production). Pour EAS Update / builds cloud : `npx eas login` (compte Expo
personnel), puis `npx eas init` pour lier le projet, et remplacez
`REPLACE_WITH_YOUR_API_DOMAIN` par le domaine réel de l'API.

### Comptes de démonstration (seed local uniquement)

| Rôle | E-mail | Mot de passe |
|---|---|---|
| Administrateur | `admin@smarttech.local` | `Admin123!` |
| Technicien | `tech@smarttech.local` | `Tech123!` |
| Étudiant | `student@smarttech.local` | `Student123!` |

Ces comptes n'existent qu'après le seed de développement ; il n'y a aucun
compte par défaut en production.

## Production (MySQL 8)

```bash
docker compose up -d   # MySQL 8 + backend sur :4000
```

Ou manuellement : définissez `DATABASE_URL=mysql://…` et `JWT_SECRET` dans
`backend/.env` (voir `backend/.env.example`), puis
`npm run db:generate:mysql && npm run db:push:mysql && npm run build && npm start`.

## Tests

```bash
cd backend && npm run typecheck && npm test   # 70 tests : priorité, diagnostic, Gemini, OCR, incidents, santé PC, PDF, chronologie, tableaux de bord, notifications, rendez-vous, QR, satisfaction, CSV, recherche, 2FA, API
cd mobile && npx tsc --noEmit && npx expo export --platform web
```

La CI GitHub Actions exécute typecheck + tests backend et typecheck mobile.


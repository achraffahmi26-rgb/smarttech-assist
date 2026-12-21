# SmartTech Assist — Mobile (Expo)

Application Expo + React Native + TypeScript, interface en français, pour le support
gratuit des PC personnels des étudiants EMSI. Rôles : STUDENT / TECHNICIAN / ADMIN.
Diagnostic, aide logicielle et main-d’œuvre gratuits ; une pièce n’est remplacée
qu’après acceptation explicite du devis (main-d’œuvre : 0 MAD).

## Démarrer

```bash
npm install
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start        # QR code / Expo Go
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start --web  # navigateur
```

Sur téléphone physique, remplacez `localhost` par l’IP LAN de la machine du backend,
par ex. `EXPO_PUBLIC_API_URL=http://192.168.1.10:4000`.

## Vérifier

```bash
npx tsc --noEmit
npx expo export --platform web   # sortie dans dist/
```

## Comptes de démonstration (backend local, seed)

- Étudiant : `student@smarttech.local` / `Student123!`
- Technicien : `tech@smarttech.local` / `Tech123!`
- Admin : `admin@smarttech.local` / `Admin123!`

Ils sont proposés en chips sur l’écran de connexion (« Comptes de démonstration (local) »).

## Structure

- `App.tsx` — shell : auth, navigation par rôle (bottom nav mobile, sidebar ≥ 900 px), pile d’écrans
- `src/api.ts` — client API (Bearer JWT, `EXPO_PUBLIC_API_URL`, défaut `http://localhost:4000`)
- `src/store.ts` — Zustand : session, préférences notifications, langue
- `src/theme.ts` — tokens design (voir `../docs/DESIGN-RESEARCH.md`)
- `src/icons.tsx` — icônes Lucide (`lucide-react-native`)
- `src/components.tsx` — composants partagés, statuts/priorités FR, confirmations, skeletons
- `src/screens.tsx` — auth, accueil, tickets, assistant IA, rendez-vous, centre d’aide, Mon PC, profil
- `src/pro.tsx` — espaces technicien et admin

État serveur : TanStack Query. Police : Inter (`@expo-google-fonts/inter`), fallback système.

# QuizzBook

Réseau social de quiz et de défis. Next.js 15 (App Router) · TypeScript · Tailwind · Supabase · Vercel.

## Démarrage
```bash
cp .env.example .env.local   # renseigner NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install && npm run dev
```

## Architecture
- `supabase/migrations/` : schéma SQL, RLS, fonctions serveur (`start_attempt`, `submit_attempt`, `publish_quiz`).
- Les bonnes réponses sont dans `quiz_answer_keys`, illisible par les joueurs (RLS). Le score est calculé uniquement côté serveur.
- `src/middleware.ts` : rafraîchit la session et protège les routes privées.
- Aucune clé secrète dans le frontend (seule la clé publique anon est utilisée).

## État
Fait : auth, fil infini, jeu, création manuelle, likes, profil, records.
À venir : défis, IA, messagerie, statuts, classements, notifications, commentaires UI.

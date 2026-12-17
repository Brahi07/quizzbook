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
Fait : auth, fil infini avec première question jouable, jeu (réponse verrouillée + score serveur), création manuelle, génération IA (Edge Function `generate-quiz`, jusqu'à 20 questions), statuts type WhatsApp (texte, image, vidéo, lien, quiz ; visibilité vérifiée par RLS), espace admin des sons, likes, abonnements, profils, records.
À venir : défis, messagerie et groupes, classements, notifications, commentaires (UI), signalement/blocage.

## IA
Secrets de l'Edge Function : `AI_API_KEY` (obligatoire), `AI_PROVIDER` (`gemini` par défaut ou `openai` pour une API compatible), `AI_MODEL`, `AI_BASE_URL`.
Limites : 15 générations / 24 h / utilisateur, 20 questions max, 20 000 caractères de texte max.

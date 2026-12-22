# Sécurité de QuizzBook

## Principes
- RLS activée sur toutes les tables publiques ; `anon` n'a aucun droit sur le schéma `public`.
- Logique sensible (score, défis, messagerie, publication, signalements, suppression de compte) dans des fonctions SECURITY DEFINER avec `search_path` figé, exécutables uniquement par `authenticated`.
- Aucune clé secrète dans le frontend : seule la clé publique Supabase (publishable) est exposée. La clé IA est dans Supabase Vault (`get_ai_key()` réservé à `service_role`).
- Les bonnes réponses d'un quiz sont dans `quiz_answer_keys` (non lisible côté client) ; le score est calculé côté serveur.

## Limites côté serveur (non contournables depuis le navigateur)
Quiz 30/jour, 30 questions/quiz, 8 réponses/question, commentaires 10/min, likes 60/min, abonnements 60/min, conversations 30/h, messages 20/10 s, statuts 30/24 h, tentatives 20/min, défis 20/jour, IA 15/24 h, signalements 10/h.

## Fichiers
Chaque envoi (statut, fond de quiz, vocal, son admin) est vérifié par sa signature réelle (`src/lib/filecheck.ts`) en plus du type MIME et de la taille imposés par les buckets. Les photos sont ré-encodées en JPEG avant envoi. Limite connue : ce contrôle est côté navigateur ; un contrôle serveur impose une Edge Function de validation (voir rapport).
Les vocaux supprimés sont aussi retirés du stockage par leur auteur.

## En-têtes HTTP
CSP, HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy (voir `next.config.ts`).

## Réglages à faire dans les tableaux de bord (non automatisables ici)
1. Supabase > Auth > Passwords : activer « Leaked password protection » et relever la longueur minimale.
2. Supabase > Auth > Rate limits : vérifier les limites de connexion/inscription ; activer un CAPTCHA (Turnstile/hCaptcha).
3. Décider de réactiver la confirmation d'e-mail (risque de pré-détournement de compte avec l'auto-confirmation).
4. Supabase > Realtime > Settings : désactiver « Allow public access » (le canal de présence est déjà privé côté code).
5. Faire pivoter la clé Gemini (elle a été partagée dans une conversation).
6. Sauvegardes : vérifier l'offre (sauvegardes quotidiennes / PITR) et réaliser un test de restauration dans un projet séparé.

## Dépendances
`package.json > overrides` force `postcss@8.5.35` dans Next 15 (correctif GHSA postcss) ; `npm audit --omit=dev` = 0 vulnérabilité.

## Restauration
Sauvegardes Supabase : Dashboard > Database > Backups > Restore. Les migrations `supabase/migrations/` recréent le schéma. Ne jamais considérer une sauvegarde comme fiable avant un test de restauration réussi.

## Agents IA (migrations 0017 à 0019)

- Un agent est un vrai profil (`profiles.is_agent`) dont le compte ne peut pas se connecter (banni, mot de passe aléatoire).
- Tables `ai_agents`, `agent_jobs`, `agent_usage`, `agent_logs`, `agent_global` : lecture réservée aux administrateurs, aucune écriture directe.
- Toutes les actions passent par des fonctions `admin_*` qui vérifient `is_admin()` ; les fonctions du moteur sont réservées à `service_role`.
- Fonction serveur `agent-engine` (`verify_jwt = false`) : elle accepte soit un administrateur connecté, soit le secret interne du planificateur (coffre Vault), qui ne permet que de lancer une tâche déjà enregistrée.
- Planification : `pg_cron` (`agent-tick` chaque minute, `agent-prune` chaque nuit).
- Les sujets, les faits issus du web et le texte généré sont traités comme des données.

## Conformité et données personnelles (22/12/2026)

Migrations 0022 à 0024 et fonction Edge `account`. Ceci n'atteste pas la conformité juridique.

### Inventaire des traitements (base du registre à valider)

| Données | Finalité | Où | Accès | Conservation |
|---|---|---|---|---|
| E-mail, mot de passe haché | compte | Supabase Auth (Paris) | titulaire, admin | jusqu'à suppression |
| Profil (pseudo, nom, photo) | réseau social | Supabase (Paris) | public | jusqu'à suppression |
| Quiz, réponses, scores, défis | jeu | Supabase | selon RLS | jusqu'à suppression |
| Messages, vocaux, fonds de discussion | messagerie | Supabase, stockage privé | membres | jusqu'à suppression (pas de chiffrement de bout en bout) |
| Statuts | partage | Supabase, stockage privé | selon visibilité | restent stockés après expiration |
| Consentements, demandes de droits | preuve, suivi | Supabase | titulaire, admin | demandes closes : 3 ans |
| Visites, installations | audience (consentement) | Supabase | admin | visites : 13 mois |
| Texte envoyé à l'IA | génération de quiz | Google Gemini | Google | selon les conditions Gemini |
| Journaux techniques | sécurité | Vercel, Supabase | fournisseurs | selon le fournisseur |

Transferts hors Burkina Faso : Supabase (France), Vercel (fonctions à Paris, réseau mondial), Google.

### À faire hors code
- Formalités auprès de la CIL (ou de l'ARCOD une fois installée), dont les transferts.
- Faire valider les textes par un juriste (loi 037-2026/ALP : texte officiel non consulté).
- Accepter/archiver les accords de traitement de Supabase, Vercel et Google ; offre Gemini payante.
- Définir la procédure en cas de violation de données ; évaluer DPO et analyse d'impact.

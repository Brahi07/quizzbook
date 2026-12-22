// Documents juridiques : version 1 livrée ici ; les versions suivantes sont publiées depuis l'administration (table legal_documents).
// {{champ}} est remplacé par les coordonnées saisies dans l'administration, sinon par un emplacement « À COMPLÉTER ».
export const DOCS = [
  { slug: "conditions", title: "Conditions générales d'utilisation" },
  { slug: "confidentialite", title: "Politique de confidentialité" },
  { slug: "charte", title: "Charte communautaire" },
  { slug: "cookies", title: "Cookies et traceurs" },
  { slug: "ia", title: "Intelligence artificielle" },
  { slug: "mentions", title: "Mentions légales" },
] as const;
export type Slug = (typeof DOCS)[number]["slug"];
export const V1_DATE = "22 décembre 2026";

export const FIELDS: [string, string][] = [
  ["publisher_name", "Nom de l'éditeur (personne ou société)"], ["publisher_address", "Adresse de l'éditeur"],
  ["contact_email", "E-mail de contact"], ["publication_director", "Directeur de la publication"],
  ["controller_name", "Responsable du traitement des données"], ["registration", "Immatriculation (RCCM / IFU)"],
  ["authority_receipt", "Récépissé de l'autorité de protection des données"],
];

export function fill(body: string, s: Record<string, string> | null) {
  return body.replace(/\{\{(\w+)\}\}/g, (_, k) => s?.[k]?.trim() || `[À COMPLÉTER : ${FIELDS.find(([f]) => f === k)?.[1] ?? k}]`);
}

export const V1: Record<Slug, string> = {
conditions: `## 1. Objet
QuizzBook permet de créer, publier et jouer des quiz et des défis, et d'échanger avec d'autres membres. Utiliser le service vaut acceptation de ces conditions.

## 2. Âge et inscription
- Un compte est réservé aux personnes de 18 ans ou plus. Tu le déclares à l'inscription.
- Tu fournis une adresse e-mail que tu contrôles et tu gardes ton mot de passe secret.
- Une personne ne doit pas créer de faux compte ni se faire passer pour quelqu'un d'autre.
- Sans compte, on peut seulement parcourir le fil et jouer ; le score n'est pas enregistré.

## 3. Tes contenus
- Tu restes propriétaire de ce que tu publies.
- Tu autorises QuizzBook, gratuitement et pour la durée de publication, à l'héberger, l'afficher et le partager dans le service.
- Tu garantis avoir le droit de publier ces contenus (textes, images, sons, vidéos).
- Les quiz doivent être honnêtes : pas de réponses volontairement fausses présentées comme vraies.

## 4. Comportements interdits
Tout ce que la Charte communautaire interdit, ainsi que : contourner la sécurité, automatiser des actions sans autorisation, truquer des scores ou des classements, collecter des informations sur d'autres membres.

## 5. Modération
- Tu peux signaler un profil, un quiz, un statut ou un message et bloquer une personne.
- QuizzBook peut retirer un contenu, suspendre ou supprimer un compte qui viole ces règles.
- Tu peux contester une décision en écrivant à {{contact_email}}.

## 6. Responsabilités
- Chaque membre répond de ce qu'il publie et envoie.
- Les quiz, y compris ceux générés par IA, peuvent contenir des erreurs : ne les utilise pas comme seule source pour un examen ou une décision importante.
- Le service est fourni en l'état, sans garantie de disponibilité continue. Rien ici ne limite les droits que la loi t'accorde.

## 7. Fin du compte et du service
Tu peux supprimer ton compte à tout moment dans les Paramètres ou depuis la page publique de suppression. Si le service doit fermer, les membres seront prévenus dans la mesure du possible.

## 8. Modifications et droit applicable
Une nouvelle version te sera présentée pour acceptation. Le droit du Burkina Faso s'applique, sans priver l'utilisateur des protections obligatoires de son pays.`,

confidentialite: `## Qui est responsable
{{controller_name}}, {{publisher_address}}. Contact : {{contact_email}}.

## Données collectées et pourquoi
- Compte : e-mail, mot de passe (haché), pseudo, identifiant QB. Base : exécution du service.
- Profil facultatif : photo, présentation. Base : ta demande.
- Quiz, réponses, scores, défis, classements : faire fonctionner le jeu.
- J'aime, commentaires, abonnements, blocages : fonctions sociales.
- Messages écrits et vocaux, groupes, statuts et fichiers : les transmettre aux destinataires que tu choisis.
- Signalements : protéger les membres. Base : intérêt légitime et obligations légales.
- Connexion et sécurité : adresse IP, date, type d'appareil, dans les journaux de nos hébergeurs. Base : sécurité.
- Mesure d'audience (facultative) : identifiant aléatoire d'appareil, jour de visite, installation. Base : ton consentement.
- Texte envoyé au générateur de quiz : créer le quiz demandé.

QuizzBook ne demande ni ta localisation ni tes contacts, et n'affiche pas de publicité.

## Qui peut voir quoi
- Public : pseudo, photo, présentation, quiz publiés, nombres d'abonnés.
- Les images de profil, de groupe et de fond de quiz sont accessibles à toute personne qui en possède le lien.
- Statuts : les personnes que tu autorises, pendant 24 heures. Ils restent ensuite stockés, masqués, jusqu'à leur suppression ou celle du compte.
- Messages et vocaux : les membres de la discussion. Ils ne sont pas chiffrés de bout en bout : l'exploitant y a techniquement accès. Dans l'administration, seul un message signalé est affiché.
- Les administrateurs autorisés traitent les demandes et signalements ; ces consultations sont journalisées.

## Prestataires
- Supabase : base de données, connexion, fichiers. Serveurs à Paris (France).
- Vercel : hébergement du site (région de Paris, réseau mondial).
- Google (API Gemini) : génération de quiz. Traitement possible dans d'autres pays, notamment aux États-Unis.
- Google ou Apple, seulement si tu te connectes avec eux.
Les données ne sont pas vendues.

## Transferts hors du Burkina Faso
Les prestataires ci-dessus sont situés hors du Burkina Faso : tes données y sont donc transférées. Les formalités auprès de l'autorité de protection des données sont en cours d'examen. Récépissé : {{authority_receipt}}.

## Durées de conservation
- Compte et contenus : jusqu'à leur suppression ou celle du compte.
- Message supprimé : son texte est effacé de la base ; son fichier vocal est retiré par l'application.
- Mesure d'audience : 13 mois au plus.
- Demandes traitées : 3 ans au plus.
- Journaux et sauvegardes des hébergeurs : selon leurs propres délais ; une donnée supprimée peut y subsister un temps.
- Après suppression d'un compte, seuls la date, le nombre de fichiers effacés et la trace des demandes sont gardés.

## Sécurité
Connexions chiffrées (HTTPS), règles d'accès en base, fichiers privés pour les vocaux et statuts. Aucun système n'est infaillible.

## Tes droits
Accès, copie, rectification, suppression, opposition et retrait du consentement : dans « Confidentialité et autorisations », ou à {{contact_email}}. Tu peux aussi saisir l'autorité burkinabè de protection des données (CIL, puis ARCOD dès son installation).`,

charte: `## Ici, on joue et on apprend
Sont interdits :
- le harcèlement, les insultes et les menaces ;
- les discriminations et les appels à la haine ou à la violence ;
- les contenus sexuels ou pornographiques ;
- toute mise en danger, exploitation ou sexualisation d'un mineur ;
- les arnaques, le spam et la publicité non sollicitée ;
- l'usurpation d'identité et les faux comptes ;
- les faux quiz trompeurs et la désinformation ;
- les contenus dangereux ou illégaux ;
- la publication d'informations personnelles d'autrui sans son accord.

## Signaler
Touche « Signaler » sur un profil, un quiz, un statut ou un message. Décris le problème. Tu peux aussi bloquer la personne.

## Traitement
L'équipe examine les signalements, en priorité ceux qui concernent un danger ou un mineur. Elle peut rejeter le signalement, retirer le contenu ou suspendre le compte. En cas de danger immédiat, contacte aussi la police ou la gendarmerie.`,

cookies: `## Ce qui est strictement nécessaire
- Cookies de session (Supabase) : te garder connecté.
- Stockage sur ton appareil : thème, son, brouillon de quiz, cache pour aller plus vite, liens temporaires de fichiers, rappels déjà fermés.
- Cache de l'application (service worker) : chargement rapide des images et des fichiers.
Ils ne servent pas à la publicité.

## Mesure d'audience, avec ton accord seulement
Un identifiant aléatoire est créé sur ton appareil pour compter les visites et les installations. Il n'est relié à ton compte que si tu l'acceptes en étant connecté. Aucun outil publicitaire ni traceur tiers n'est utilisé.

## Changer d'avis
Dans « Confidentialité et autorisations », ou en effaçant les données du site dans ton navigateur.`,

ia: `## Contenus générés par IA
- Certains quiz sont générés par une intelligence artificielle, à ta demande ou par des agents automatiques.
- Les profils marqués « Agent IA » sont des comptes automatisés gérés par QuizzBook, pas des personnes.
- L'IA peut se tromper. Vérifie avant de publier et signale les erreurs.

## Ce qui est envoyé à Google (Gemini)
- Le générateur : le sujet ou le texte que tu saisis, la langue, la difficulté et le nombre de questions.
- Les agents : leurs consignes et les titres et questions de quiz déjà publiés.
Ton e-mail, ton identifiant et tes messages privés ne sont pas envoyés.

## Précautions
Ne mets aucune information personnelle ou confidentielle dans le générateur. Selon l'offre utilisée chez Google, les contenus envoyés peuvent servir à améliorer ses produits et être lus par des personnes chargées de la relecture.`,

mentions: `## Éditeur et exploitant
{{publisher_name}}
{{publisher_address}}
Immatriculation : {{registration}}
Contact : {{contact_email}}

## Directeur de la publication
{{publication_director}}

## Responsable du traitement des données
{{controller_name}}

## Hébergement
- Site : Vercel Inc.
- Base de données et fichiers : Supabase (serveurs à Paris, France).`,
};

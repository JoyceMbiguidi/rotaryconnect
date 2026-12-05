# RotaryConnect

Application web installable (PWA) pour la gestion des réunions du Rotary Club Reims : confirmation de présence des membres,
suivi et pointage par l'équipe dirigeante, statistiques de participation.

- **Front** : HTML/CSS/JS sans dépendance, hébergé sur **GitHub Pages**, responsive (mobile d'abord).
- **API** : **Google Apps Script** ([apps-script/Code.gs](apps-script/Code.gs)).
- **Données** : **Google Sheet** (onglets `Membres`, `Reunions`, `Reponses`, `Relances`, `Config`).
- **Relances automatiques** : déclencheur Apps Script quotidien, e-mails aux membres sans réponse.

## Les rôles et leurs accès

| Rôle | Accès |
|------|-------|
| **Membre** | Prochaines réunions, « Je viens / Je ne viens pas » (+ remarque), historique, profil |
| **Secrétaire**, **Président**, **Protocole** | Mêmes vues et droits : tableau de bord, statistiques par réunion / mois / membre (année rotarienne), export CSV, réunions, suivi et pointage, relances, gestion des membres et réglages |

Ces trois rôles disposent des mêmes permissions dans l'interface et l'API. Le rôle `protocole` peut être attribué
depuis la gestion des membres.

## Démarrage à chaud (mode démo / dev)

### Version originale (HTML/JS vanille + GAS)

`js/config.js` contient `API_URL: ''` : l'application fonctionne alors avec des données fictives stockées dans le
navigateur (le vrai `Code.gs` est exécuté dans un simulateur local via `js/gas-shim.js` et `js/demo-seed.js`).
Comptes démo, mot de passe `demo1234` : `secretaire`, `president`, `claire.dubois`.

Le projet est 100 % statique (pas de build, pas de dépendances) : il suffit de servir le dossier avec n'importe quel
serveur HTTP local (ouvrir `index.html` directement en `file://` ne fonctionne pas à cause du service worker et des
modules JS).

```bash
python -m http.server 8080   # puis http://localhost:8080
```

Alternatives :

```bash
npx serve .                  # Node.js
php -S localhost:8080        # PHP
```

## Déploiement automatisé

Le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) déploie à chaque push :

| Branche | Environnement GitHub | Compte Google propriétaire | Frontend |
|---|---|---|---|
| `dev` | `test` | Gmail personnel | `/rotaryconnect/test/` |
| `master` | `production` | Gmail du Rotary Club | `/rotaryconnect/` |

### Accéder aux versions

- **Test** (branche `dev`) : [https://joycembiguidi.github.io/rotaryconnect/test/](https://joycembiguidi.github.io/rotaryconnect/test/)
- **Production** (branche `master`) : [https://joycembiguidi.github.io/rotaryconnect/](https://joycembiguidi.github.io/rotaryconnect/)

Les deux versions ont des Sheets, des APIs et des comptes distincts : utilisez les identifiants de l'environnement correspondant.

Chaque environnement possède son propre Sheet, projet Apps Script et URL API. Le dépôt Pages peut être partagé :
`master` publie la production à la racine et `dev` publie le test dans `/test/`, sans écraser la production. Les deux
environnements peuvent donc utiliser `PAGES_REPOSITORY=JoyceMbiguidi/rotaryconnect`; la version test est alors
`https://joycembiguidi.github.io/rotaryconnect/test/`.

L'URL `API_URL` est injectée dans la copie publiée du frontend; `js/config.js` reste vide en local pour le mode démo.
Le client passe par un pont iframe Apps Script pour contourner l'absence de prise en charge CORS par les réponses
`ContentService`. Le dépôt Pages doit servir la branche `gh-pages` à la racine.

### Initialisation (une seule fois par environnement)

1. Sous le Gmail correspondant, créez un Sheet, ouvrez **Extensions > Apps Script** et activez l'API Apps Script
   dans les paramètres de l'utilisateur (`script.google.com/home/usersettings`).
2. Dans les propriétés du script, définissez `SPREADSHEET_ID` avec l'ID de ce Sheet. Installez
   [apps-script/Code.gs](apps-script/Code.gs) et [apps-script/appsscript.json](apps-script/appsscript.json),
   exécutez `setup()` et autorisez les accès. Cela initialise le Sheet et le déclencheur de relances sous le bon compte.
3. Créez un déploiement initial **Application Web** (exécuter en tant que vous, accès tout le monde). Notez son URL
   `/exec`, son ID de script et l'ID du déploiement. Ce déploiement stable sera mis à jour par le workflow.
4. Créez les environnements GitHub `test` et `production` dans **Settings > Environments**. Dans chacun, le workflow
   accepte `SCRIPT_ID`, `DEPLOYMENT_ID`, `API_URL` et `PAGES_REPOSITORY` (`propriétaire/dépôt-pages`) comme secrets
   ou variables d'environnement. Ajoutez aussi les secrets `CLASP_CREDENTIALS` (fichier JSON `.clasprc.json` obtenu
   par `clasp login` sous le Gmail correspondant) et `PAGES_DEPLOY_TOKEN` (jeton avec accès en écriture au dépôt Pages).
5. Activez Pages sur le dépôt cible depuis `gh-pages` / racine. Configurez une approbation requise
   pour l’environnement `production`, puis poussez sur `dev` ou `master`.

Le mot de passe provisoire du compte `secretaire` créé par `setup()` apparaît dans le journal Apps Script :
transmettez-le de manière sûre et changez-le à la première connexion. Renseignez aussi `URL_APP` dans l'onglet
`Config` de chaque Sheet avec l'URL du site Pages correspondant.

> Les jetons OAuth et Pages restent dans les secrets GitHub, jamais dans le dépôt. L'accès « tout le monde » concerne
> l'URL de l'API ; les données restent protégées par l'authentification de l'application.

### Installation sur smartphone

- **Android / Chrome** : bouton « Installer l'application » (ou menu ⋮ > *Installer l'application*).
- **iPhone / Safari** : **Partager > Sur l'écran d'accueil**.

## Relances automatiques

Réglables par la secrétaire (bouton **Réglages** du Secrétariat) ou dans l'onglet `Config` :

- `JOURS_RELANCE` (défaut `7,2`) : un rappel à J-7 puis J-2 pour chaque membre actif **sans réponse** ayant une adresse e-mail.
  Chaque palier n'est envoyé qu'une fois par membre (traçabilité dans l'onglet `Relances`).
  Une réunion créée à J-5 déclenche directement le palier J-2, pas J-7.
- `HEURE_RELANCE` (défaut `9`) : heure du déclencheur quotidien (`envoyerRelances`).
- `RELANCES_ACTIVES` : `oui` / `non`.
- La secrétaire peut aussi **relancer manuellement** une réunion (limité à une fois par heure).

Quotas Google : environ 100 e-mails/jour avec un compte gratuit, 1 500 avec Google Workspace. Au-delà, les envois s'arrêtent
et reprennent au prochain passage du déclencheur.

## Données

Les e-mails, créations de membres et réglages passent par l'API ; ne modifiez le Sheet à la main que pour dépanner.
La suppression d'un membre n'existe pas (on le **désactive**) afin de conserver l'historique des statistiques.
Une adresse e-mail ne peut être associée qu'à un seul membre (comparaison sans tenir compte de la casse).
Lors d'une réponse « oui », un membre peut inscrire jusqu'à 10 invités en indiquant leurs noms. Les colonnes
`invitesNombre` et `invitesNoms` sont ajoutées automatiquement à l'onglet `Reponses`. Les invités sont comptés dans
les présences et taux statistiques uniquement si leur membre hôte est pointé présent.
Les dates et heures sont normalisées par l'API à la lecture (`aaaa-mm-jj`, `hh:mm`), même si Google Sheets les
interprète comme des valeurs de date.

## Structure

```
index.html · manifest.webmanifest · sw.js   PWA (installable, fonctionne hors ligne pour la coque)
css/style.css                               styles responsive
js/app.js · js/ui.js · js/api.js            application, composants, client API
js/config.js                                URL de l'API
js/gas-shim.js · js/demo-seed.js            mode démo (simulateur Apps Script + données fictives)
apps-script/Code.gs                         API (à coller dans Apps Script)
apps-script/Bridge.html                     pont navigateur ↔ Apps Script (déployé par clasp)
```

## Sécurité – points d'attention

- Identifiants réels non publiés dans le dépôt. Le secret de session est stocké dans les propriétés du script, pas dans le Sheet.
- Les mots de passe provisoires sont affichés une seule fois à la secrétaire ; changement obligatoire à la première connexion.
- Le partage du Google Sheet est limité aux seuls administrateurs : il contient les e-mails et téléphones des membres.
- Conformité RGPD (information des membres sur les données conservées).

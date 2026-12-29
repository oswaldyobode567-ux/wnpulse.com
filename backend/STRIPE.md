# WinPulse · Stripe Checkout

Un règlement par carte achète une période Pro de 30 jours, 6 mois ou 12 mois. Aucun renouvellement automatique. Le serveur fixe les montants dans `_regional_plans` en centimes pour les euros et en francs entiers pour le XOF.

## Pays et devises

Le site présélectionne le pays via Vercel. Le client peut corriger ce choix. Le pays de facturation guide le parcours de paiement, sans constituer une preuve de résidence. Les clients des pays africains conservent le parcours en XOF. Les autres marchés utilisent le tarif de référence en EUR et trois durées fixes.

[Adaptive Pricing](https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing) est demandé par session WinPulse. Stripe détermine si la conversion est disponible et affiche le total avant le paiement. Le prix en devise locale peut inclure des frais de change. Les contrôles sur la session et le PaymentIntent utilisent le montant et la devise de la commande d’origine. Les champs facultatifs `presentment_amount` et `presentment_currency` conservent le montant en unités mineures et la devise présentés au client.

Le catalogue du serveur et celui du site doivent rester synchronisés. Pour retirer un marché, retirer son code des variables Railway et conserver le catalogue pour les commandes en cours. Les zones sous restrictions en Ukraine ne sont pas distinguées par le sélecteur national. Les codes UA, RU et BY sont donc exclus du circuit carte par précaution. Le Japon est exclu du catalogue en raison des restrictions spécifiques aux pronostics.

## Paiements africains

Une seule offre de 10 500 XOF pour 30 jours. FedaPay conserve le Bénin, le Togo et le parcours MTN en Côte d’Ivoire. Lorsque le pays est activé, Stripe Checkout propose la saisie directe de la carte. [Link](https://docs.stripe.com/payments/link/checkout-link) permet de réutiliser un moyen de paiement enregistré si le compte et la session sont éligibles. Il reste facultatif, y compris en Côte d’Ivoire, au Sénégal, au Nigeria et au Cameroun. Le site envoie le choix `card` pour les deux parcours. Le client choisit sur Stripe.

Lorsque Stripe est désactivé, la carte passe par le parcours FedaPay existant. Le choix du client est transmis comme métadonnée. Les instructions WinPulse indiquent la méthode à sélectionner sur la page hébergée par FedaPay, qui contrôle la liste finale et peut présenter d’autres méthodes. Ne pas interpréter le choix comme la preuve de la méthode utilisée.

## Préparation

- [Stripe exige des comptes distincts](https://docs.stripe.com/get-started/account/multiple-accounts) pour les sites qui fonctionnent indépendamment. Le contrôle de démarrage compare le domaine public du profil à wnpulse.com sans journaliser l’adresse. Cette comparaison est informative. Elle ne bloque pas Checkout et ne confirme pas l’éligibilité. Deux clés du même compte partagent le même profil marchand.

- Faire confirmer au support Stripe l’éligibilité de la vente d’analyses et de pronostics sportifs par abonnement sur wnpulse.com. Préciser le fonctionnement des pronostics et les exemples de gains présentés sur le site.
- Utiliser un environnement de test avec une base distincte et des utilisateurs fictifs. L’activation de test écrit dans sa base. Ne jamais le relier à la base de production.
- Utiliser une clé restreinte serveur avec accès en écriture aux sessions Checkout, en lecture aux PaymentIntents et aux paiements (Charges). Valider ces permissions dans la sandbox. Ne placer aucune clé dans Git, Vite ou le navigateur.
- Dans Stripe Workbench, enregistrer une destination HTTPS sur le serveur de l’environnement concerné au chemin `/api/payments/stripe/webhook`. Sélectionner les événements de compte `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded` et `checkout.session.async_payment_failed` au format complet. Utiliser le secret de signature propre à cette destination.

## Variables du service serveur

| Variable | Rôle |
| --- | --- |
| STRIPE_SECRET_KEY | Clé restreinte de l’environnement, à sceller dans Railway |
| STRIPE_WEBHOOK_SECRET | Secret de signature de la destination, à sceller dans Railway |
| STRIPE_EUROPE_COUNTRIES | Codes pays de facturation européens autorisés pour ce compte, séparés par des virgules |
| STRIPE_INTERNATIONAL_COUNTRIES | Autres codes autorisés hors Afrique, séparés par des virgules |
| STRIPE_AFRICA_COUNTRIES | Pays africains ouverts à la carte Stripe en XOF, hors Bénin et Togo |
| STRIPE_SANDBOX | true en test uniquement. Une clé de test est refusée dans l’environnement Railway production |
| STRIPE_TEST_ORIGIN | Origine HTTPS du site de test. Par défaut http://127.0.0.1:5193 en local |
| STRIPE_ENABLED | verified autorise les nouvelles commandes dans les pays configurés après vérification au démarrage des cartes, des encaissements et de la destination webhook WinPulse complète et unique. La clé doit pouvoir lire le profil du compte et les destinations. La signature est vérifiée à chaque notification. Sans activation, les commandes hors Afrique sont fermées |

Les anciennes demandes Wero restent vérifiables par l’administrateur. Aucun réglage ne réactive les virements.

## Vérification avant ouverture

Tester les trois tarifs, un refus, une annulation, une authentification 3D Secure, un retour sans notification et une notification sans retour. Rejouer la notification pour vérifier l’absence de double prolongation. Contrôler le compte destinataire, les dates, les ventes en euros et la disponibilité de FedaPay au Bénin. Les remboursements et litiges après activation demandent un suivi manuel dans Stripe.

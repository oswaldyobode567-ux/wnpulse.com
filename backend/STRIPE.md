# WinPulse · Stripe Checkout

Un règlement par carte achète une période Pro de 30 jours, 6 mois ou 12 mois. Aucun renouvellement automatique. Les montants en centimes viennent de la fonction serveur `_regional_plans`. Le parcours Afrique reste indépendant.

## Préparation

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
| STRIPE_SANDBOX | true en test uniquement. Une clé de test est refusée dans l’environnement Railway production |
| STRIPE_TEST_ORIGIN | Origine HTTPS du site de test. Par défaut http://127.0.0.1:5193 en local |
| STRIPE_ENABLED | false conserve Wero. Passer à true une fois la configuration complète pour remplacer Wero sur les nouvelles commandes européennes |

Le réglage Stripe actif interdit les nouvelles commandes Wero même dans les pays non configurés. Les demandes Wero précédentes restent vérifiables par l’administrateur. En cas de retour à Wero, désactiver STRIPE_ENABLED et conserver les secrets et la destination Stripe pour terminer les encaissements ouverts.

## Vérification avant ouverture

Tester les trois tarifs, un refus, une annulation, une authentification 3D Secure, un retour sans notification et une notification sans retour. Rejouer la notification pour vérifier l’absence de double prolongation. Contrôler le compte destinataire, les dates, les ventes en euros et la disponibilité de FedaPay au Bénin. Les remboursements et litiges après activation demandent un suivi manuel dans Stripe.

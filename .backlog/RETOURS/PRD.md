# Lot RETOURS — Corrections après les essais de la 0.2.0

Status: 🔄 in-progress
Branch: une branche par PR → develop

## Problem Statement

Le mainteneur a essayé la version sur iPhone le 2026-12-28.
Tout marche, sauf les points de ce lot.
Rien n'a été essayé sur Android.

## Solution

Six tickets : les cinq premiers dans une seule PR, le sixième dans la sienne.

1. **BIZ-056** : dire toute la phrase, et un message d'erreur juste.
2. **BIZ-057** : exercice au micro hors ligne.
3. **BIZ-058** : confirmation avant de remplacer une séance en pause, export dans « Mon compte et l'app ».
4. **TEC-026** : « hospital » prononcé « vospital ».
5. **CHR-006** : retour d'un admin qui a perdu son mot de passe.
6. **BIZ-059** : une nouvelle version s'annonce sur l'accueil.

Seconds essais, le même jour : les corrections marchent sur iPhone.
Deux tickets s'y ajoutent, dans une seule PR :

- **BIZ-060** : prévenir quand un audio manque hors ligne, télécharger le dictionnaire.
- **BIZ-061** : onglet « Dico » dans la barre du bas.

## Décisions

Validées par le mainteneur le 2026-12-28.

- Le mot dit seul n'est pas accepté : la phrase entraîne mieux l'oral.
  Il ne compte pas non plus comme un échec.
- La 0.2.0 se publie après ce lot, pour contenir ces corrections.

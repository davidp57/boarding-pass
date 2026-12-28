# TEC-007 — Calcul de l'état depuis le journal

Status: ✅ done
Type: feature · P1
Files: `frontend/src/core/state/`, `frontend/src/core/events.ts`, tests associés

## What to build

`computeState(events, profile, catalog, today): GameState`, fonction pure et déterministe, qui rend :

- XP totale et du jour, avec la règle anti-farming par clé `(type, id, jour)` ;
- niveau, titre accordé selon le `genre` du profil, progression dans le niveau ;
- série et jokers (un par semaine ISO, consommé automatiquement) ;
- boîtes Leitner par mot et liste des révisions dues ;
- missions du jour (tirage déterministe, graine profil + jour) et leur avancement ;
- badges obtenus avec leur date ;
- récompenses réelles débloquées et réclamées.

Le jour se calcule dans le fuseau du profil.
Toutes les règles et valeurs sont dans [docs/architecture.md](../../../docs/architecture.md#gamification).
Un store Pinia expose l'état et le recalcule quand le journal change.
Ce store vient avec la coquille du front (TEC-004) : ce ticket livre la fonction pure.

Dans le même dossier, `accorder(texte, genre)` : fonction pure qui remplace chaque groupe `{masculin|féminin|neutre}` d'un texte de thème par la forme du genre (`m`, `f` ou `neutre`).
Elle sert aux traductions et aux titres de niveau ; la syntaxe est décrite dans [docs/architecture.md](../../../docs/architecture.md#schéma-dun-thème).

## Acceptance criteria

- [x] Rejouer le même mot dix fois le même jour rapporte 3 XP une seule fois.
- [x] Un jour manqué consomme le joker de la semaine ; un deuxième jour manqué la même semaine casse la série.
- [x] Le même journal donne toujours le même état, quel que soit l'ordre d'arrivée des événements.
- [x] Recalculer 10 000 événements prend moins de 100 ms sur un téléphone moyen.
  Mesuré par un test : 11 ms sur un PC de bureau, soit une marge de 9× pour le téléphone (pas mesuré sur téléphone).
- [x] `accorder` est testé : chaque genre, plusieurs groupes dans un texte, texte sans groupe rendu tel quel.

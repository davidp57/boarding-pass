# Design tokens — maquette BIZ-001

Tokens retenus pour la maquette [`index.html`](index.html).
Ils alimentent le design system du front (TEC-004).
Tant que BIZ-001 est en 🧑, ils peuvent encore changer selon les retours.

## Direction

- Univers : carte d'embarquement, tampons de passeport, tableau des départs.
- Une seule audace par écran : la carte d'embarquement (accueil), la carte du mot, le micro, le tampon, le tableau des départs.
- Rendu « jeu » par des boutons épais qui s'enfoncent (ombre pleine sous le bouton), des chiffres en grand et des récompenses animées.
- Le texte sur les couleurs vives est sombre (`on-bright`), jamais blanc : c'est ce qui tient le contraste AA sur le mandarine et le soleil.

## Couleurs

Chaque token a une valeur claire et une valeur sombre (`light-dark()` en CSS).

| Token | Clair | Sombre | Rôle |
|---|---|---|---|
| `tangerine` | `#FF6A3D` | `#FF7D55` | Couleur dominante : en-tête d'accueil, bouton principal, micro |
| `lagoon` | `#0B7375` | `#3CC7C4` | Couleur d'appui : barre d'XP, carte du mot, chiffres de progression |
| `sun` | `#FFC93C` | `#FFC93C` | Accent : XP gagnée, titre débloqué, lettres du tableau des départs |
| `visa` | `#6A35CF` | `#B79BFF` | Passeport et bilan, anneau de focus |
| `ok` | `#11804A` | `#4ADE95` | Micro réussi, mission faite |
| `bad` | `#C2262E` | `#FF8088` | Micro « à refaire », encre du tampon |
| `bg` | `#FFFFFF` | `#17112B` | Fond d'écran |
| `surface` | `#FFFFFF` | `#241B3F` | Cartes |
| `sunk` | `#F3EEFA` | `#1E1636` | Zones en retrait (missions, bulles, pistes de barre) |
| `ink` | `#1A1230` | `#F6F1FF` | Texte |
| `muted` | `#5B5272` | `#BDB3D6` | Texte secondaire |
| `line` | `#E4DCF0` | `#3A2F5C` | Bordures, pointillés |
| `on-bright` | `#1A1230` | `#1A1230` | Texte sur `tangerine` et `sun` |
| `on-state` | `#FFFFFF` | `#1A1230` | Icône sur `ok` et `bad` |
| `board` | `#15101F` | `#15101F` | Fond du tableau des départs (identique dans les deux thèmes) |
| `board-ink` | `#FFC93C` | `#FFC93C` | Lettres du tableau des départs |

En sombre, l'en-tête du bilan passe de `#6A35CF` à `#4B2A94`.

### Contrastes vérifiés (WCAG 2.1)

| Paire | Rapport |
|---|---|
| `on-bright` sur `tangerine` clair / sombre | 6,3 / 7,1 |
| blanc sur `lagoon` clair | 5,6 |
| `#0C2A2A` sur `lagoon` sombre | 7,4 |
| `muted` sur `bg` clair / sombre | 7,3 / 9,2 |
| `lagoon` clair sur `sunk` | 4,95 |
| `sun` sur `board` | 12,1 |
| `sun` sur `visa` clair (le « +75 XP », 76 px) | 4,5 |
| `bad` clair sur la page du passeport | 4,8 |
| `on-state` sur `ok` / `bad`, clair et sombre | 5,0 / 5,8 en clair, plus de 7 en sombre |

## Typographies

| Rôle | Police | Graisses | Pourquoi |
|---|---|---|---|
| Affichage : titres, chiffres, codes de vol, tampons, boutons principaux | Barlow Condensed | 600, 700, 800 | Lettres étroites de la signalétique d'aéroport et des tableaux des départs |
| Texte courant et interface | Figtree | 400, 600, 700, 800 | Lisible en petit, ronde sans être enfantine |

Repli : `"Arial Narrow", system-ui` pour l'affichage, `system-ui, -apple-system, "Segoe UI"` pour le texte.

### Échelle

| Usage | Taille | Police |
|---|---|---|
| Gain d'XP du bilan | 76 px | Barlow Condensed 800 |
| Mot anglais de la carte | 68 px | Barlow Condensed 800 |
| Traduction (dos de la carte) | 46 px | Barlow Condensed 800 |
| Codes d'aéroport, titres d'écran | 40 à 44 px | Barlow Condensed 800 |
| Chiffres des champs et des stats | 26 à 34 px | Barlow Condensed 800 |
| Titre de section, état du micro | 24 à 26 px | Barlow Condensed 800 |
| Bouton principal | 22 px | Barlow Condensed 800 |
| Réplique de scène | 19 px | Figtree 700 |
| Texte courant | 16 px | Figtree 400 à 600 |
| Libellés, aides | 13 à 15 px | Figtree 600 à 700 |

Rien en dessous de 13 px dans la maquette.
Ces tailles sont celles du réglage par défaut du téléphone.
Dans l'app, elles sont des variables `--text-N` qui suivent ce réglage jusqu'à 200 % ([design system](../docs/design-system.md#taille-de-texte)) ; la maquette, elle, garde ses pixels.
Pas de capitales forcées, sauf sur les tampons et le tableau des départs, où elles imitent l'objet réel.

## Rayons

| Token | Valeur | Usage |
|---|---|---|
| `r-s` | 10 px | Petits éléments |
| `r-m` | 18 px | Boutons, cartes, missions, bulles |
| `r-l` | 28 px | Carte du mot, cadre du téléphone |
| `r-pill` | 999 px | Pastilles, barres d'XP, série |

Les bulles de dialogue gardent un coin à 4 px côté locuteur.

## Ombres

| Token | Valeur | Usage |
|---|---|---|
| `shadow-ticket` | `0 1px 0 line, 0 18px 40px -18px` violet à 35 % (noir à 70 % en sombre) | Carte d'embarquement, carte du mot |
| `shadow-press` | `0 5px 0` mandarine foncé (`#C94A22`, `#B4452A` en sombre) | Boutons « jeu » : l'ombre se réduit à 1 px quand on appuie |

Les boutons d'état reprennent le même principe avec leur couleur foncée (soleil `#C9951A`, succès, erreur).

## Durées et courbes

| Token | Valeur | Usage |
|---|---|---|
| `t-fast` | 160 ms | Appui sur un bouton |
| `t-mid` | 420 ms | Apparition du nouveau titre |
| `t-slow` | 1100 ms | Remplissage de la barre d'XP |
| retournement de carte | 700 ms | `ease-bounce` |
| tampon qui s'abat | 620 ms | `ease-out`, suivi d'une secousse de 300 ms de la page |
| lettres du tableau | 500 ms, décalage de 35 ms par lettre | `ease-out` |
| `ease-out` | `cubic-bezier(.22,1,.36,1)` | Courbe par défaut |
| `ease-bounce` | `cubic-bezier(.34,1.56,.64,1)` | Rebond léger (carte, titre) |

Sous `prefers-reduced-motion: reduce`, toutes les animations et transitions sont coupées : le bilan affiche directement l'état final.

## Espacements et cibles

- Marge latérale de l'écran : 18 px ; écart entre blocs : 18 px ; écart dans un groupe : 8 à 12 px.
- Cible tactile : 44 px au moins ; boutons principaux à 56 px ; micro à 104 px.
- Largeur de colonne : 420 px au plus (mobile d'abord).

## Ce que la maquette montre et ne tranche pas

- Les titres sont accordés au féminin (« Voyageuse », « Passagère »), comme le réglage d'accord du profil le permettra.
- La barre « Maquette » en haut (choix d'écran, bascule clair/sombre) et les boutons d'état du micro n'existent que pour la démonstration.

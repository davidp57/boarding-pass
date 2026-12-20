// Types des props des composants ui, importables sans le composant.

export interface PassField {
  label: string
  value: string | number
}

export interface PassCity {
  /** Code d'aéroport en trois lettres (« CDG »). */
  code: string
  /** Nom de la ville, en petit dessous. */
  name: string
}

export interface DepartureRow {
  id: string
  /** Numéro de vol, sans le « BP » (« 102 »). */
  code: string
  /** Destination en capitales sur le tableau. */
  city: string
  /** Sous-titre : le thème en clair. */
  sub: string
  /** Thème actif (« À bord »). */
  on: boolean
  /** Thème annoncé mais pas encore jouable (« Bientôt ») : la ligne ne se touche pas. */
  soon?: boolean
}

export interface SegmentOption<V extends string> {
  value: V
  label: string
}

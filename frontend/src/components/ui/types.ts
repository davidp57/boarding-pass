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
  /** Sous-titre : l'accroche du thème ; vide, il ne s'affiche pas. */
  sub: string
  /** Thème actif (« À bord »). */
  on: boolean
  /** Thème annoncé mais pas encore jouable (« Bientôt ») : la ligne ne se touche pas. */
  soon?: boolean
  /** Niveaux du thème (« A1 », « A2 », « B1 ») ; `off` pour un niveau pas encore écrit. */
  levels?: DepartureLevel[]
}

export interface DepartureLevel {
  /** Code court affiché : A1, A2, B1. */
  code: string
  /** Nom lu par les lecteurs d'écran : Débutant, Intermédiaire, Avancé. */
  label: string
  off: boolean
}

export interface SegmentOption<V extends string> {
  value: V
  label: string
  /** Choix pas encore possible : la pastille est grisée et ne se touche pas. */
  disabled?: boolean
  /** Petit mot sous le libellé, par exemple « Bientôt » pour un choix grisé. */
  note?: string
}

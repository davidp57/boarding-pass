// À importer dans un test qui lit le contenu d'un thème sans s'occuper de son chargement.
import { loadTheme, themes } from '../themes'

await Promise.all(themes.map(({ id }) => loadTheme(id)))

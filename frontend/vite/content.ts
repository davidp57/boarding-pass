// Découpe le contenu à la construction, un morceau par thème :
// - `virtual:themes` : le sommaire de tous les thèmes et de quoi charger chacun ;
// - `virtual:theme/<id>` : un thème et l'index de ses fichiers audio ;
// - `virtual:audio-app` : l'index des quelques phrases de l'interface ;
// - `virtual:audio-vocabulary` : l'index du dictionnaire, complet.
// Les fichiers de `content/` ne changent pas : le générateur audio les écrit et les vérifie.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Plugin } from 'vite'

import { summarize } from '../src/content/summary'
import { fillCallsign, FLIGHTS } from '../src/core/callsign'
import type { ThemeFile } from '../src/core/levels'
import { APP_PHRASES, speechKey, themeSpeechKeys } from '../src/core/speech'

type Voices = Record<string, Record<string, string>>

const PREFIX = 'virtual:'
/** Marque des modules virtuels de Rollup. */
const RESOLVED = '\0'
const THEME = 'virtual:theme/'
const NAMES = ['virtual:themes', 'virtual:audio-app', 'virtual:audio-vocabulary']

/** Valeur JSON en expression : `JSON.parse` d'une chaîne se lit plus vite qu'un gros littéral. */
const parsed = (value: unknown) => `JSON.parse(${JSON.stringify(JSON.stringify(value))})`

export function splitContent(contentDir: string): Plugin {
  const themesDir = join(contentDir, 'themes')
  const read = <T>(path: string) => JSON.parse(readFileSync(path, 'utf-8')) as T
  const themePath = (id: string) => join(themesDir, `${id}.json`)

  /** L'index écrit par le générateur, ou `null` : l'app se construit aussi sans fichiers audio. */
  function readVoices(name: string): Voices | null {
    const path = join(contentDir, name)
    return existsSync(path) ? read<{ voices: Voices }>(path).voices : null
  }

  /** La part de `voices` qui sert à ces textes. */
  function pick(voices: Voices | null, keys: Iterable<string>): { voices: Voices } | null {
    if (!voices) return null
    const wanted = [...keys]
    return {
      voices: Object.fromEntries(
        Object.entries(voices).map(([accent, files]) => [
          accent,
          Object.fromEntries(wanted.flatMap((key) => (files[key] ? [[key, files[key]]] : []))),
        ]),
      ),
    }
  }

  return {
    name: 'split-content',
    configureServer(server) {
      // Un thème ajouté ou retiré change la liste des modules : `npm run dev` repart avec
      const restart = (path: string) => {
        if (dirname(path) === themesDir) void server.restart()
      }
      server.watcher.add(themesDir).on('add', restart).on('unlink', restart)
    },
    resolveId(id) {
      return NAMES.includes(id) || id.startsWith(THEME) ? RESOLVED + id : undefined
    },
    load(resolved) {
      if (!resolved.startsWith(RESOLVED + PREFIX)) return undefined
      const id = resolved.slice(RESOLVED.length)
      const watch = (...paths: string[]) => paths.forEach((path) => this.addWatchFile(path))
      const main = join(contentDir, 'audio-index.json')

      if (id === 'virtual:themes') {
        const ids = readdirSync(themesDir)
          .filter((name) => name.endsWith('.json'))
          .map((name) => name.slice(0, -'.json'.length))
        watch(...ids.map(themePath))
        const summaries = ids.map((theme) => summarize(read<ThemeFile>(themePath(theme))))
        const loaders = ids.map((theme) => {
          const name = JSON.stringify(theme)
          return `${name}: () => import(${JSON.stringify(THEME + theme)})`
        })
        return `export const summaries = ${parsed(summaries)}
export const loaders = { ${loaders.join(', ')} }`
      }

      if (id.startsWith(THEME)) {
        const path = themePath(id.slice(THEME.length))
        watch(path, main)
        const file = read<ThemeFile>(path)
        // Un fichier audio par patrouille pour un texte qui porte l'indicatif
        const keys = new Set(
          FLIGHTS.flatMap((flight) => themeSpeechKeys(fillCallsign(file, flight))),
        )
        const audio = pick(readVoices('audio-index.json'), keys)
        return `export const file = ${parsed(file)}
export const audio = ${parsed(audio)}`
      }

      if (id === 'virtual:audio-app') {
        watch(main)
        const audio = pick(readVoices('audio-index.json'), APP_PHRASES.map(speechKey))
        return `export default ${parsed(audio)}`
      }

      if (id === 'virtual:audio-vocabulary') {
        const vocabulary = join(contentDir, 'vocabulary.json')
        const name = 'audio-index-vocabulary.json'
        watch(main, vocabulary, join(contentDir, name))
        const own = readVoices(name)
        if (!own) return 'export default null'
        // Un mot déjà lu dans un thème n'a son fichier que dans l'index des thèmes
        const shared = pick(readVoices('audio-index.json'), themeSpeechKeys(read(vocabulary)))
        const voices = Object.fromEntries(
          Object.entries(own).map(([accent, files]) => [
            accent,
            { ...shared?.voices[accent], ...files },
          ]),
        )
        return `export default ${parsed({ voices })}`
      }
      return undefined
    },
  }
}

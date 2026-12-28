// Séance sans micro (« Je ne peux pas parler ») : la page l'annonce une fois, et chaque `MicButton`
// en dessous laisse le micro tranquille. Il fait écouter, puis propose « Je l'ai dit ».
import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

const SILENT: InjectionKey<Readonly<Ref<boolean>>> = Symbol('silent-mode')

/** La page décide : ses activités se font sans micro tant que `silent` est vrai. */
export function provideSilentMode(silent: Readonly<Ref<boolean>>): void {
  provide(SILENT, silent)
}

/** Vrai quand l'apprenant ne peut pas parler ; faux hors d'une page qui l'annonce. */
export function useSilentMode(): Readonly<Ref<boolean>> {
  return inject(SILENT, () => ref(false), true)
}

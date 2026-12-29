# TEC-028 — Un silence au micro n'est pas une bonne réponse

Status: ✅ done
Type: bug · P2
Files: `frontend/src/components/voice/MicButton.vue`, `frontend/src/activities/ListeningQuiz.vue`, `frontend/src/core/answers.ts`

## Pourquoi

Au quiz inversé, deux silences faisaient apparaître « Je l'ai dit » sans être comptés par le quiz : la réponse passait pour juste et rapportait 5 XP.

## Acceptance criteria

- [x] « Je l'ai dit » après un silence ne rapporte rien.
- [x] La phrase dite au micro après un silence reste juste.
- [x] Une panne (réseau, micro refusé ou absent) et une séance sans micro gardent leur règle.

## Hors du ticket

L'activité Mots en révision a la même règle, et ne change pas : la phrase y est affichée, il n'y a pas de réponse à trouver.
Un micro qui n'entend rien y ferait retomber à tort tous les mots en boîte 1.

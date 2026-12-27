// Apparence choisie sur cet appareil, posée avant le premier affichage pour éviter un éclair de
// la mauvaise couleur. Fichier à part, chargé dans le <head> : la politique de sécurité (CSP)
// refuse les scripts écrits dans la page. Le réglage lui-même vit dans src/design/appearance.ts,
// et un test vérifie que les deux font la même chose.
;(function () {
  try {
    var choice = localStorage.getItem('bp.appearance')
    if (choice !== 'light' && choice !== 'dark') return
    document.documentElement.dataset.theme = choice
    var metas = document.querySelectorAll('meta[name="theme-color"]')
    for (var i = 0; i < metas.length; i += 1) {
      metas[i].content = choice === 'dark' ? '#17112b' : '#ff6a3d'
    }
  } catch {
    // localStorage indisponible : l'app suit le téléphone
  }
})()

<template>
  <!-- Le rechargement n'est pas venu : au prochain lancement, la nouvelle version s'installe seule -->
  <p class="stalled" role="alert">
    La mise à jour n’a pas abouti. Ferme l’app, puis rouvre-la : elle se fera toute seule.
  </p>
</template>

<style scoped>
.stalled {
  margin: 0;
  font-weight: 600;
}
</style>

#!/data/data/com.termux/files/usr/bin/bash
# Instalador de gerpersonal en el celular (app Termux). Se pega esto en Termux:
#
#   curl -fsSL https://raw.githubusercontent.com/JustSpangles/gerpersonal/main/scripts/termux/instalar.sh | bash
#
# Instala Node.js y git, baja el programa en ~/gerpersonal, instala lo que
# necesita el núcleo, deja el arranque automático (Termux:Boot), trae los
# datos si encuentra el zip y prende el núcleo. Se puede volver a correr:
# actualiza y repara, sin tocar los datos.
#
# Todo va dentro de funciones y se llama en la última línea: el script llega
# por un caño desde curl, y así bash lo lee entero antes de empezar.

REPO_URL="https://github.com/JustSpangles/gerpersonal.git"

paso() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
falla() {
  printf '\n\033[1;31m❌ %s\033[0m\n' "$*" >&2
  exit 1
}

# Node.js 22.18 o más nuevo: corre TypeScript sin compilar y trae node:sqlite.
node_ok() {
  command -v node >/dev/null 2>&1 &&
    node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null
}

# pkg = apt de Termux. Sin preguntas: si un paquete trae un archivo de
# configuración nuevo, se queda el que había.
pkg_si() {
  pkg "$@" -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold </dev/null
}

main() {
  set -euo pipefail
  local dir="${GERPERSONAL_DIR:-$HOME/gerpersonal}"

  if [[ "${PREFIX:-}" != *com.termux* ]]; then
    falla "Esto se pega en la app Termux del celular."
  fi

  paso "1/4 · Actualizando Termux (puede tardar varios minutos)…"
  pkg_si upgrade || falla "No pude actualizar Termux. ¿Hay internet? Probá de nuevo; si sigue, escribí termux-change-repo, elegí otro servidor y volvé a pegar el comando."

  paso "2/4 · Instalando Node.js y git…"
  pkg_si install git || falla "No pude instalar git."
  # nodejs-lts es la versión estable (en diciembre de 2026, la 24). npm viene aparte.
  node_ok || pkg_si install nodejs-lts || true
  node_ok || pkg_si install nodejs || true
  node_ok || falla "Necesito Node.js 22.18 o más nuevo y hay $(node -v 2>/dev/null || echo 'ninguno')."
  command -v npm >/dev/null 2>&1 || pkg_si install npm || falla "No pude instalar npm."
  echo "Node.js $(node -v) · npm $(npm -v) · $(git --version)"

  paso "3/4 · Bajando el programa en $dir…"
  if [ -d "$dir/.git" ]; then
    git -C "$dir" fetch --depth 1 origin main || falla "No pude bajar de GitHub. ¿Hay internet?"
    # Los datos (data/), config.json y los registros (logs/) no están en git: no se tocan.
    git -C "$dir" reset --hard FETCH_HEAD
  elif [ -e "$dir" ]; then
    falla "Ya hay algo en $dir que no es el programa. Cambiale el nombre (mv $dir $dir-viejo) y pegá el comando de nuevo."
  else
    git clone --depth 1 "$REPO_URL" "$dir" || falla "No pude bajar de GitHub. ¿Hay internet?"
  fi

  paso "4/4 · Preparando el núcleo…"
  exec bash "$dir/scripts/termux/nucleo.sh" instalar </dev/null
}

main "$@"; exit $?

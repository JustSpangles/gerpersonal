#!/data/data/com.termux/files/usr/bin/bash
# nucleo: el núcleo de gerpersonal en el celular (Termux). El instalador deja
# el comando `nucleo` listo para escribir en Termux. Ver `nucleo ayuda`.
#
# Para probarlo en otra máquina: GERPERSONAL_DIR (carpeta del programa) y
# GERPERSONAL_DESCARGAS (dónde buscar el zip con los datos).

DIR="${GERPERSONAL_DIR:-$HOME/gerpersonal}"
SCRIPTS="$DIR/scripts/termux"
LOGS="$DIR/logs"
LOG="$LOGS/nucleo.log"
PID_FILE="$LOGS/supervisor.pid"
CONFIG="$DIR/config.json"
DATA="$DIR/data"
TERMUX_BIN="${PREFIX:-/data/data/com.termux/files/usr}/bin"
BOOT_FILE="$HOME/.termux/boot/gerpersonal"

titulo() { printf '\n\033[1m%s\033[0m\n' "$*"; }
bien() { printf '\033[32m✅ %s\033[0m\n' "$*"; }
aviso() { printf '\033[33m⚠️  %s\033[0m\n' "$*"; }
falla() {
  printf '\033[31m❌ %s\033[0m\n' "$*" >&2
  exit 1
}

# ── Ayudas ───────────────────────────────────────────────────────────────────

node_ok() {
  command -v node >/dev/null 2>&1 &&
    node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null
}

puerto() {
  local port=""
  [ -f "$CONFIG" ] && port=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).port ?? "")' "$CONFIG" 2>/dev/null)
  echo "${port:-3210}"
}

# Si el núcleo responde, escribe su versión.
salud() {
  local respuesta
  respuesta=$(curl -fsS -m 3 "http://127.0.0.1:$(puerto)/health" 2>/dev/null) || return 1
  echo "$respuesta" | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'
}

# El número del supervisor, si está corriendo.
pid_supervisor() {
  local pid
  pid=$(cat "$PID_FILE" 2>/dev/null) || return 1
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null || return 1
  # Que sea de verdad el supervisor: Android reusa los números de procesos viejos.
  if [ -r "/proc/$pid/cmdline" ] && ! tr '\0' ' ' <"/proc/$pid/cmdline" | grep -q supervisor.sh; then return 1; fi
  echo "$pid"
}

whatsapp_vinculado() {
  [ -f "$DATA/whatsapp/creds.json" ] && grep -q '"account"' "$DATA/whatsapp/creds.json"
}

# Espera hasta `segundos` a que el registro, desde el byte `desde`, tenga una
# línea que cumpla `patron` (grep -E), y la escribe.
esperar_en_log() {
  local desde=$1 patron=$2 segundos=$3 linea
  for _ in $(seq 1 "$segundos"); do
    if [ -f "$LOG" ] && linea=$(tail -c +"$((desde + 1))" "$LOG" | grep -E -m 1 "$patron"); then
      echo "$linea"
      return 0
    fi
    sleep 1
  done
  return 1
}

# Ayudante en JavaScript para config.json (usa las reglas del núcleo).
config_js() { node --disable-warning=ExperimentalWarning "$SCRIPTS/config.mjs" "$@"; }

tamano_log() { [ -f "$LOG" ] && wc -c <"$LOG" | tr -d ' ' || echo 0; }

# ── Prender y apagar ─────────────────────────────────────────────────────────

arrancar() {
  if pid_supervisor >/dev/null; then
    bien "El núcleo ya estaba prendido."
    return 0
  fi
  if salud >/dev/null; then
    aviso "Hay un núcleo prendido a mano en otra pestaña de Termux. Cerralo ahí (CTRL + C) y después escribí: nucleo arrancar"
    return 1
  fi
  [ -d "$DIR/node_modules" ] || falla "Falta instalar. Pegá de nuevo el comando de instalación."

  # Que Android no lo duerma (queda el aviso de Termux "wake lock held").
  command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
  mkdir -p "$LOGS"
  local desde
  desde=$(tamano_log)
  # setsid: el supervisor queda aparte de esta pestaña; cerrarla no lo apaga.
  if command -v setsid >/dev/null 2>&1; then
    setsid nohup bash "$SCRIPTS/supervisor.sh" >/dev/null 2>&1 </dev/null &
  else
    nohup bash "$SCRIPTS/supervisor.sh" >/dev/null 2>&1 </dev/null &
  fi

  echo "Prendiendo el núcleo…"
  local version
  for _ in $(seq 1 90); do
    if version=$(salud); then
      bien "Núcleo prendido (versión $version)."
      return 0
    fi
    # Si se cerró enseguida (config.json roto, por ejemplo), no hace falta esperar más.
    if tail -c +"$((desde + 1))" "$LOG" 2>/dev/null | grep -q 'el núcleo se cerró'; then break; fi
    sleep 1
  done
  aviso "El núcleo no responde. Lo último que escribió:"
  tail -c +"$((desde + 1))" "$LOG" 2>/dev/null | tail -n 15
  echo "Para ver más: nucleo logs"
  return 1
}

parar() {
  local pid
  if ! pid=$(pid_supervisor); then
    bien "El núcleo ya estaba apagado."
    return 0
  fi
  echo "Apagando el núcleo…"
  # Al grupo entero (supervisor y núcleo); si no se puede, al supervisor, que apaga el núcleo.
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
  for _ in $(seq 1 30); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if kill -0 "$pid" 2>/dev/null; then
    kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null
  fi
  rm -f "$PID_FILE"
  bien "Núcleo apagado."
}

reiniciar() {
  parar && arrancar
}

# ── Ver cómo anda ────────────────────────────────────────────────────────────

estado() {
  titulo "Núcleo de gerpersonal"
  local version
  if pid_supervisor >/dev/null; then
    if version=$(salud); then
      bien "Anda (versión $version), prendido desde el $(cat "$LOGS/arranque" 2>/dev/null || echo '?')."
    else
      aviso "Está prendiendo, o tiene un problema y no responde. Mirá: nucleo logs"
    fi
  elif salud >/dev/null; then
    aviso "Hay un núcleo prendido a mano en otra pestaña de Termux (si se cae, no vuelve solo)."
  else
    aviso "Apagado. Para prenderlo: nucleo arrancar"
  fi

  if whatsapp_vinculado; then
    bien "WhatsApp vinculado."
  else
    aviso "WhatsApp sin vincular. Para vincularlo: nucleo vincular"
  fi
  if [ -f "$LOG" ]; then
    local ultima reinicios
    ultima=$(grep 'WhatsApp:' "$LOG" | tail -n 1)
    [ -n "$ultima" ] && echo "   Lo último de WhatsApp: ${ultima#WhatsApp: }"
    reinicios=$(grep -c 'el núcleo se cerró' "$LOG")
    [ "$reinicios" -gt 0 ] && echo "   Se cayó y volvió solo $reinicios vez/veces (en este registro)."
  fi

  if [ -f "$BOOT_FILE" ]; then
    bien "Prende solo cuando se prende el celular (Termux:Boot)."
  else
    aviso "Falta el arranque automático. Arreglo: nucleo actualizar --forzar"
  fi

  [ -d "$DATA" ] && echo "   Datos: $DATA ($(du -sh "$DATA" 2>/dev/null | cut -f1))."
  echo "   Programa: $(git -C "$DIR" log -1 --format='%h del %cd' --date=format:'%d/%m/%Y' 2>/dev/null || echo '?')."

  if [ -f "$LOG" ]; then
    titulo "Lo último del registro"
    tail -n 10 "$LOG"
    echo
    echo "Para ver más: nucleo logs"
  fi
}

logs() {
  [ -f "$LOG" ] || falla "Todavía no hay registro: el núcleo nunca se prendió. Escribí: nucleo arrancar"
  echo "Registro del núcleo, en vivo. Para salir: CTRL + C (CTRL está en la fila de teclas de arriba; tocala y después la C)."
  echo
  tail -n 60 -F "$LOG"
}

# ── Instalar y actualizar ────────────────────────────────────────────────────

# Solo lo del núcleo: sin el programa de PC (Electron, React…), sin lo de
# desarrollo y sin `sharp` (Baileys lo pide como peer; en Termux no anda y
# no hace falta: las fotos salen igual, sin miniatura).
instalar_dependencias() {
  node_ok || falla "El núcleo necesita Node.js 22.18 o más nuevo (hay $(node -v 2>/dev/null || echo 'ninguno')). Pegá de nuevo el comando de instalación."
  titulo "Instalando lo que necesita el núcleo (puede tardar unos minutos)…"
  (cd "$DIR" && npm ci --omit=dev --omit=peer --workspace @ger/core --no-audit --no-fund) ||
    falla "Falló la instalación. Probá de nuevo con: nucleo actualizar --forzar"
}

# Comando `nucleo` y arranque automático con Termux:Boot.
preparar_arranque() {
  mkdir -p "$LOGS" "$(dirname "$BOOT_FILE")"
  local bash_bin
  bash_bin=$(command -v bash)

  if [ -d "$TERMUX_BIN" ] && [ -w "$TERMUX_BIN" ]; then
    cat >"$TERMUX_BIN/nucleo" <<EOF
#!/bin/sh
# Comando de gerpersonal (lo crea scripts/termux/nucleo.sh).
exec "$bash_bin" "$SCRIPTS/nucleo.sh" "\$@"
EOF
    chmod 755 "$TERMUX_BIN/nucleo"
  fi

  cat >"$BOOT_FILE" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
# Prende el núcleo de gerpersonal cuando arranca el celular (Termux:Boot).
termux-wake-lock
exec "$bash_bin" "$SCRIPTS/nucleo.sh" arrancar >>"$LOGS/arranque-automatico.log" 2>&1
EOF
  chmod 700 "$BOOT_FILE"
  bien "Comando nucleo y arranque automático listos."
}

# Lo llama instalar.sh (el comando que se pega) después de bajar el programa.
instalar() {
  parar >/dev/null
  instalar_dependencias
  preparar_arranque
  traer_datos --si-hay
  local sin_datos=false
  [ -f "$CONFIG" ] || sin_datos=true
  arrancar || true

  titulo "Listo"
  if $sin_datos; then
    aviso "No encontré el zip con los datos, así que el núcleo empezó vacío y con un token nuevo."
    echo "   Si tenés el zip: ponelo en Descargas y escribí: nucleo traer-datos"
  fi
  whatsapp_vinculado || echo "• Falta vincular WhatsApp. Escribí: nucleo vincular"
  echo "• Para ver cómo anda: nucleo estado     · Ayuda: nucleo ayuda"
}

actualizar() {
  cd "$DIR" || falla "No encuentro el programa en $DIR."
  titulo "Buscando lo nuevo en GitHub…"
  git fetch --depth 1 origin main || falla "No pude bajar de GitHub. ¿Hay internet?"
  local antes nuevo
  antes=$(git rev-parse --short HEAD)
  nuevo=$(git rev-parse --short FETCH_HEAD)
  if [ "$antes" = "$nuevo" ] && [ "${1:-}" != "--forzar" ]; then
    bien "Ya estaba al día ($antes)."
    return 0
  fi
  parar
  # data/, config.json y logs/ no están en git: no se tocan.
  git reset --hard FETCH_HEAD || falla "No pude poner la versión nueva."
  bien "Programa actualizado: $antes → $nuevo."
  # Sigue con el script nuevo: puede que la versión nueva se instale distinto.
  exec bash "$SCRIPTS/nucleo.sh" _terminar-actualizacion
}

terminar_actualizacion() {
  instalar_dependencias
  preparar_arranque
  arrancar
}

# ── Traer los datos de la PC ─────────────────────────────────────────────────

# Carpetas donde puede estar el zip: la de Termux (si se compartió el archivo
# con Termux) y Descargas de Android.
carpetas_descargas() {
  [ -n "${GERPERSONAL_DESCARGAS:-}" ] && echo "$GERPERSONAL_DESCARGAS"
  echo "$HOME/downloads"
  echo "$HOME/storage/downloads"
  echo "/storage/emulated/0/Download"
  echo "/sdcard/Download"
}

descargas_android_legible() {
  ls /storage/emulated/0/Download >/dev/null 2>&1 || ls "$HOME/storage/downloads/" >/dev/null 2>&1
}

pedir_permiso_archivos() {
  descargas_android_legible && return 0
  command -v termux-setup-storage >/dev/null 2>&1 || return 1
  aviso "Android va a preguntar si Termux puede ver tus archivos: tocá Permitir."
  yes 2>/dev/null | termux-setup-storage >/dev/null 2>&1
  for _ in $(seq 1 60); do
    descargas_android_legible && return 0
    sleep 1
  done
  return 1
}

# El zip (o la carpeta ya descomprimida) más nuevo que tenga la base adentro.
# No importa el nombre del zip: se mira qué tiene.
buscar_datos() {
  local carpeta archivo zips=()
  while read -r carpeta; do
    for archivo in "$carpeta"/*.zip; do
      [ -f "$archivo" ] && zips+=("$archivo")
    done
  done < <(carpetas_descargas)
  if [ ${#zips[@]} -gt 0 ]; then
    while read -r archivo; do
      # Algunos zips de Windows separan las carpetas con \ en vez de /.
      unzip -Z1 "$archivo" 2>/dev/null | grep -qE '(^|[/\])app\.db$' && {
        echo "$archivo"
        return 0
      }
    done < <(ls -t "${zips[@]}")
  fi
  while read -r carpeta; do
    for archivo in "$carpeta"/gerpersonal-celular*/; do
      [ -f "$archivo/data/app.db" ] && {
        echo "${archivo%/}"
        return 0
      }
    done
  done < <(carpetas_descargas)
  return 1
}

es_sqlite() { [ "$(head -c 15 "$1" 2>/dev/null)" = "SQLite format 3" ]; }

# Pone en su lugar los datos que vienen de la PC: un zip con `config.json` y
# la carpeta `data` (la mudanza), o con `app.db` y `media` (un respaldo).
# Lo que había antes no se borra: queda en data-antes-<fecha>.
traer_datos() {
  local si_hay=false
  [ "${1:-}" = "--si-hay" ] && si_hay=true
  titulo "Buscando los datos de la PC (gerpersonal-celular.zip)…"

  local origen
  if ! origen=$(buscar_datos); then
    pedir_permiso_archivos || aviso "Sin permiso para ver Descargas: solo busqué en la carpeta de Termux."
    if ! origen=$(buscar_datos); then
      if $si_hay; then
        echo "No hay ningún zip con datos. Si lo tenés, ponelo en Descargas y escribí: nucleo traer-datos"
        return 0
      fi
      falla "No encontré el zip con los datos ni en Descargas ni en la carpeta de Termux."
    fi
  fi
  echo "Encontré: $origen"

  local tmp="$DIR/.traer-temporal"
  rm -rf "$tmp"
  mkdir -p "$tmp"
  if [ -f "$origen" ]; then
    # 1 = advertencias (por ejemplo, un zip de Windows con \ en las rutas): se abre igual.
    unzip -q -o "$origen" -d "$tmp" 2>/dev/null
    [ $? -le 1 ] || falla "No pude abrir el zip. ¿Se bajó entero? Probá bajarlo de nuevo."
  else
    cp -r "$origen/." "$tmp/" || falla "No pude copiar $origen."
  fi

  # ¿Mudanza (config.json + data/) o respaldo (app.db + media/)?
  local base raiz datos config=""
  base=$(find "$tmp" -name app.db -type f | head -n 1)
  [ -n "$base" ] || falla "El zip no tiene app.db."
  es_sqlite "$base" || falla "El app.db del zip no es una base válida."
  datos=$(dirname "$base")
  raiz=$(dirname "$datos")
  [ -f "$raiz/config.json" ] && config="$raiz/config.json"
  [ -z "$config" ] && [ -f "$datos/config.json" ] && config="$datos/config.json"

  # El config.json se revisa antes de tocar nada, y se aparta (si estaba junto a la base, no va en data/).
  if [ -n "$config" ]; then
    config_js revisar "$config" || falla "El config.json del zip está roto."
    mv "$config" "$tmp/config-traido.json"
    config="$tmp/config-traido.json"
  fi

  local trae_whatsapp=false
  [ -d "$datos/whatsapp" ] && trae_whatsapp=true

  parar >/dev/null
  local fecha
  fecha=$(date +%Y-%m-%d_%H-%M-%S)
  if [ -e "$DATA" ]; then
    mv "$DATA" "$DIR/data-antes-$fecha"
    # Si el zip no trae la sesión de WhatsApp, se sigue usando la de este celular.
    if ! [ -d "$datos/whatsapp" ] && [ -d "$DIR/data-antes-$fecha/whatsapp" ]; then
      mv "$DIR/data-antes-$fecha/whatsapp" "$datos/whatsapp"
    fi
    echo "Lo que había antes quedó en $DIR/data-antes-$fecha"
  fi
  mv "$datos" "$DATA" || falla "No pude poner los datos en $DATA."
  if [ -n "$config" ]; then
    [ -f "$CONFIG" ] && mv "$CONFIG" "$DIR/config-antes-$fecha.json"
    config_js copiar "$config" "$CONFIG" || falla "No pude escribir config.json."
  fi
  rm -rf "$tmp"
  # El zip lleva el token (y quizás la sesión de WhatsApp): no se deja en Descargas.
  rm -rf "$origen"
  bien "Datos traídos. Borré el zip de Descargas porque tiene el token."

  if $trae_whatsapp; then
    aviso "El zip traía la sesión de WhatsApp: desde ahora la usa este celular. No prendas el núcleo de la PC con esa misma sesión."
  fi
  $si_hay || arrancar
}

# ── WhatsApp ─────────────────────────────────────────────────────────────────

vincular() {
  [ -f "$CONFIG" ] || falla "Falta config.json: primero traé los datos (nucleo traer-datos)."
  if whatsapp_vinculado; then
    bien "WhatsApp ya está vinculado."
    echo "Para vincularlo de nuevo: en WhatsApp → Dispositivos vinculados → tocá este dispositivo → Cerrar sesión. Después: nucleo reiniciar y nucleo vincular."
    return 0
  fi

  local bot="${1:-}" ger=""
  if [ -z "$bot" ]; then
    read -r -p "Número del chip del bot, con 549 y sin el 15 (ej.: 5491122334455): " bot </dev/tty || falla "Falta el número."
  fi
  if ! config_js tiene-numeros "$CONFIG"; then
    read -r -p "Tu número (el que le escribe al bot), igual: " ger </dev/tty || falla "Falta tu número."
  fi
  config_js whatsapp "$CONFIG" "$bot" "$ger" || return 1

  local desde
  desde=$(tamano_log)
  parar >/dev/null
  arrancar || return 1
  echo "Pidiéndole el código a WhatsApp…"
  local linea codigo
  if ! linea=$(esperar_en_log "$desde" 'código para vincular|conectado como|no se vinculó|se cerró la sesión' 90); then
    falla "WhatsApp no mandó el código. Mirá el registro: nucleo logs"
  fi
  case "$linea" in
    *conectado\ como*)
      bien "WhatsApp ya estaba vinculado y conectado."
      return 0
      ;;
    *código\ para\ vincular*) ;;
    *) falla "No se pudo pedir el código: ${linea#WhatsApp: }. Probá de nuevo: nucleo vincular" ;;
  esac
  codigo=${linea##*: }

  printf '\n   ┌─────────────────────────┐\n'
  printf '   │   Código:  \033[1m%-12s\033[0m │\n' "$codigo"
  printf '   └─────────────────────────┘\n\n'
  echo "1. Abrí WhatsApp (el del número del bot, en este celular)."
  echo "2. ⋮ (arriba a la derecha) → Dispositivos vinculados → Vincular un dispositivo."
  echo "3. Abajo: «Vincular con el número de teléfono», y escribí el código."
  echo
  echo "Esperando que lo escribas (hasta 4 minutos)…"

  desde=$(tamano_log)
  if linea=$(esperar_en_log "$desde" 'conectado como|no se vinculó|se cerró la sesión|código para vincular' 240) &&
    [[ "$linea" == *conectado\ como* ]]; then
    bien "¡Listo! WhatsApp vinculado: ${linea#*conectado como }"
    echo "Ahora borrá el dispositivo viejo de la PC: WhatsApp → Dispositivos vinculados → el de la PC → Cerrar sesión."
  else
    aviso "No se vinculó (se venció el código o se cortó). Probá de nuevo: nucleo vincular"
    return 1
  fi
}

token() {
  [ -f "$CONFIG" ] || falla "Todavía no hay config.json: prendé el núcleo una vez (nucleo arrancar)."
  echo "Token del núcleo (va en Ajustes del programa de PC, en «Token»):"
  echo
  node -e 'console.log("   " + JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).apiToken)' "$CONFIG"
  echo
  echo "Es secreto: no lo compartas."
}

ayuda() {
  cat <<'EOF'
nucleo: el núcleo de gerpersonal en este celular.

  nucleo estado         si anda, WhatsApp y lo último que pasó
  nucleo logs           el registro en vivo (salir: CTRL + C)
  nucleo reiniciar      lo apaga y lo vuelve a prender
  nucleo actualizar     baja lo nuevo de GitHub, instala y reinicia
  nucleo vincular       vincula WhatsApp con un código de 8 letras
  nucleo traer-datos    pone en su lugar el zip con los datos de la PC
  nucleo token          el token para Ajustes del programa de PC
  nucleo arrancar       lo prende (si estaba apagado)
  nucleo parar          lo apaga (hasta que lo prendas o reinicies el celular)

Guía completa: https://github.com/JustSpangles/gerpersonal/blob/main/docs/celular.md
EOF
}

main() {
  local comando="${1:-ayuda}"
  shift || true
  case "$comando" in
    estado) estado ;;
    logs | log | registro) logs ;;
    arrancar | prender) arrancar ;;
    parar | apagar) parar ;;
    reiniciar) reiniciar ;;
    actualizar) actualizar "$@" ;;
    _terminar-actualizacion) terminar_actualizacion ;;
    instalar) instalar ;;
    traer-datos | traer) traer_datos ;;
    vincular) vincular "$@" ;;
    token) token ;;
    ayuda | -h | --help | help) ayuda ;;
    *)
      echo "No conozco «$comando»."
      ayuda
      return 1
      ;;
  esac
}

# En la misma línea que main: si `actualizar` cambia este archivo mientras
# corre, bash no sigue leyendo el archivo nuevo.
main "$@"; exit $?

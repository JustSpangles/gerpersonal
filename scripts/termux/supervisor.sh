#!/data/data/com.termux/files/usr/bin/bash
# Mantiene prendido el núcleo: lo arranca y, si se cae, lo vuelve a arrancar.
# No se usa a mano: lo lanza `nucleo arrancar` (y Termux:Boot al prender el
# celular). Todo lo que escribe el núcleo va a logs/nucleo.log.
#
# Corre el núcleo igual que `npm run core` (sin --watch), pero sin npm en el
# medio: ahorra memoria en el celular y al apagarlo la señal le llega directo.

set -u
DIR="${GERPERSONAL_DIR:-$HOME/gerpersonal}"
LOGS="$DIR/logs"
LOG="$LOGS/nucleo.log"
PID_FILE="$LOGS/supervisor.pid"
# Cuando el registro pasa de 5 MB, lo anterior queda en nucleo.log.anterior.
MAX_LOG_BYTES=$((5 * 1024 * 1024))

mkdir -p "$LOGS"

# Uno solo a la vez.
otro=$(cat "$PID_FILE" 2>/dev/null)
if [ -n "$otro" ] && [ "$otro" != "$$" ] && kill -0 "$otro" 2>/dev/null; then exit 0; fi
echo $$ >"$PID_FILE"

marca() { echo "──── $(date '+%d/%m/%Y %H:%M:%S') · $* ────" >>"$LOG"; }

# Copiar y vaciar (no mover): el núcleo sigue escribiendo en el mismo archivo.
rotar_log() {
  if [ -f "$LOG" ] && [ "$(wc -c <"$LOG")" -gt "$MAX_LOG_BYTES" ]; then
    cp "$LOG" "$LOG.anterior" && : >"$LOG"
  fi
}

parar=0
hijo=""
trap 'parar=1; [ -n "$hijo" ] && kill -TERM "$hijo" 2>/dev/null' TERM INT

# Si se cae enseguida (config.json roto, por ejemplo), espera cada vez más: 10 s, 20 s… hasta 5 minutos.
espera=5
while [ "$parar" = 0 ]; do
  rotar_log
  marca "arranca el núcleo"
  date '+%d/%m/%Y %H:%M' >"$LOGS/arranque"
  inicio=$(date +%s)
  node --disable-warning=ExperimentalWarning "$DIR/packages/core/src/main.ts" >>"$LOG" 2>&1 </dev/null &
  hijo=$!

  # Espera a que termine el núcleo; cada minuto mira el tamaño del registro.
  codigo="?"
  while [ "$parar" = 0 ]; do
    sleep 60 &
    durmiendo=$!
    termino=""
    wait -n -p termino "$hijo" "$durmiendo"
    estado=$?
    kill "$durmiendo" 2>/dev/null
    # Si lo cortó una señal (nucleo parar), wait deja `termino` sin definir.
    if [ "${termino:-}" = "$hijo" ]; then
      codigo=$estado
      hijo=""
      break
    fi
    rotar_log
  done

  # Apagado con `nucleo parar`: el núcleo ya recibió la señal; se espera a que cierre bien.
  if [ -n "$hijo" ]; then
    wait "$hijo" 2>/dev/null
    hijo=""
  fi
  [ "$parar" = 1 ] && break

  if [ $(($(date +%s) - inicio)) -ge 300 ]; then espera=10; else espera=$((espera * 2 > 300 ? 300 : espera * 2)); fi
  marca "el núcleo se cerró (código $codigo); lo vuelvo a prender en $espera s"
  sleep "$espera" &
  wait $!
done

marca "núcleo apagado"
rm -f "$LOGS/arranque"
[ "$(cat "$PID_FILE" 2>/dev/null)" = "$$" ] && rm -f "$PID_FILE"
exit 0

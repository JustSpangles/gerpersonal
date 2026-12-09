# El núcleo en el celular

Guía paso a paso para que el núcleo (la base de datos, la API y el bot de WhatsApp) viva en el celular Android del bot, siempre prendido. El programa de la PC se conecta a él por la red de tu casa o, desde cualquier lado, por Tailscale.

Al final vas a tener:

- el bot contestando desde el celular, aunque la PC esté apagada;
- el núcleo prendiéndose solo cuando se prende el celular, y volviendo solo si se cae;
- el programa de la PC conectado al celular y guardando un respaldo por día.

> Lo marcado con 🔎 no se pudo probar sin el celular: si algo no sale como dice acá, avisá qué pasó.

---

## 0. Antes de empezar (una sola vez)

1. **Termux y Termux:Boot desde F-Droid**, no desde Play Store. Tienen que venir los dos del mismo lugar: si no, Termux:Boot no puede prender nada.
2. **Abrí Termux:Boot una vez**: tocá su ícono y cerralo. Sin eso, Android no lo deja arrancar solo.
3. **Batería sin restricciones** para Termux y para Termux:Boot: Ajustes → Aplicaciones → Termux → Batería → *Sin restricciones*. Lo mismo con Termux:Boot (y, más adelante, con Tailscale).
4. **No uses el ahorro de energía** en ese celular. En Samsung, además: Ajustes → Batería → Límites de uso en segundo plano → sacá Termux de "Aplicaciones en suspensión" y "Aplicaciones en suspensión profunda" (o agregalo a "Aplicaciones que nunca se suspenden").
5. El celular queda **enchufado y con Wi-Fi**.

## 1. Pasar los datos de la PC al celular

Hacelo justo antes de instalar: lo que el bot guarde en la PC después de esto no pasa al celular.

En la PC:

1. **Apagá el núcleo de la PC** (la ventana donde corre `npm run dev:core`: CTRL + C, o cerrala). No lo vuelvas a prender.
2. En el Escritorio, creá una carpeta llamada `gerpersonal-celular`.
3. Desde `C:\Users\cacad\Escritorio\gerpersonal`, **copiá** a esa carpeta:
   - el archivo `config.json` (tiene el token y tu número de WhatsApp);
   - la carpeta `data` entera.
4. Entrá a `gerpersonal-celular\data` y **borrá solo la carpeta `whatsapp`**. Quedan `app.db`, `app.db-shm`, `app.db-wal` y `media`. No borres los `app.db-…`: son parte de la base.
5. Clic derecho en `gerpersonal-celular` → **Comprimir en archivo ZIP**.
6. Subí **ese zip** a tu Drive (el archivo, no la carpeta).

En el celular:

7. Bajá el zip desde la app de Drive. Sirve de cualquiera de estas formas:
   - "Descargar": queda en Descargas;
   - "Abrir con" o "Compartir" → Termux: queda en la carpeta de Termux. Si aparece un cartel rojo de *TermuxFileReceiver*, tocá Aceptar: el zip ya quedó guardado.
8. Borralo del Drive: tiene el token.

¿Por qué sin `whatsapp`? Es la sesión del bot. Así no queda en la nube y nunca hay dos núcleos usándola a la vez. En el paso 3 se vincula de nuevo, con un código.

## 2. Instalar (un solo comando)

1. Mandate este comando por WhatsApp (a vos mismo), así lo copiás en el celular:

   ```
   curl -fsSL https://raw.githubusercontent.com/JustSpangles/gerpersonal/main/scripts/termux/instalar.sh | bash
   ```

2. En WhatsApp: mantené apretado el mensaje → **Copiar**.
3. Abrí **Termux**, mantené apretado en la pantalla negra → **Pegar** → tocá **Enter**.
4. Esperá. Tarda varios minutos (actualiza Termux, instala Node.js y git, baja el programa e instala lo que necesita). No cierres Termux mientras tanto.
5. Si Android pregunta si Termux puede acceder a tus archivos, tocá **Permitir** (es para encontrar el zip en Descargas).

Al final tiene que decir **"Datos traídos"** y **"Núcleo prendido"**. El zip se borra solo del celular.

> Si se corta con un error de `pkg` o de un servidor ("mirror"): escribí `termux-change-repo`, elegí otro servidor y volvé a pegar el comando. Pegarlo de nuevo nunca borra los datos.

## 3. Vincular WhatsApp

Tené a mano el **número del chip del bot**, con 549 adelante y sin el 15 (por ejemplo `5491122334455`).

1. En Termux escribí `nucleo vincular` y Enter.
2. Escribí el número del bot y Enter.
3. Aparece un **código de 8 letras**. Sin cerrar Termux, andá a WhatsApp (el del bot, en este celular):
   ⋮ (arriba a la derecha) → **Dispositivos vinculados** → **Vincular un dispositivo** → abajo, **"Vincular con el número de teléfono"** → escribí el código.
4. Volvé a Termux: tiene que decir **"¡Listo! WhatsApp vinculado"**.
5. En WhatsApp → Dispositivos vinculados, **cerrá la sesión del dispositivo viejo de la PC**.

Si dice que se venció el código, escribí `nucleo vincular` otra vez. 🔎

## 4. Probar

1. Desde tu celular, mandale `ayuda` al bot: tiene que contestar.
2. **Reiniciá el celular del bot** una vez. Esperá un par de minutos (no hace falta abrir Termux) y volvé a mandarle `ayuda`. Si contesta, arranca solo. 🔎

## 5. Conectar el programa de la PC (Tailscale)

Tailscale arma una red privada entre la PC y el celular: anda en casa y afuera, y la dirección del celular no cambia.

1. Instalá **Tailscale** en el celular (Play Store) y en la PC (tailscale.com/download). Entrá **con la misma cuenta** en los dos.
2. En el celular, Tailscale tiene que quedar **conectado** siempre. Ponele batería *Sin restricciones*.
3. En la app de Tailscale del celular vas a ver su dirección: empieza con **100.** (por ejemplo `100.101.102.103`).
4. En el programa de la PC → **Ajustes** → URL del núcleo: `http://100.101.102.103:3210` (con la dirección de tu celular). El token es el mismo de siempre: no cambia.
5. **Probar conexión** → tiene que decir "Conectado". **Guardar**. 🔎

En casa también sirve la IP del Wi-Fi del celular (Ajustes → Wi-Fi → tu red → Dirección IP, algo como `192.168.0.50`), pero puede cambiar cuando se reinicia el router. Con Tailscale no cambia.

## 6. Respaldo diario (automático)

Cada día, la primera vez que abrís el programa de la PC, se guarda una copia de la base y de las fotos del celular en `Documentos\Ger Personal\backups`. Se conservan las últimas 30; las fotos se bajan una sola vez. La sesión de WhatsApp nunca se copia.

- En **Ajustes → Respaldo diario** se ve cuándo fue el último, la carpeta (con un botón para abrirla) y **Hacer respaldo ahora**.
- Si el celular no responde, se vuelve a intentar cada 15 minutos mientras el programa esté abierto.
- Tu carpeta Documentos está en OneDrive, así que el respaldo también queda en la nube.

## Uso diario

Abrí Termux y escribí (después, Enter):

| Comando | Qué hace |
|---|---|
| `nucleo estado` | Si anda, si WhatsApp está vinculado y lo último que pasó |
| `nucleo logs` | El registro en vivo. Para salir: **CTRL** (fila de teclas de arriba) y después **C** |
| `nucleo reiniciar` | Lo apaga y lo vuelve a prender |
| `nucleo actualizar` | Baja lo nuevo de GitHub, instala y reinicia (cuando te avise que hay cambios) |
| `nucleo token` | El token, para Ajustes del programa de la PC |
| `nucleo vincular` | Vincula WhatsApp con el código de 8 letras |
| `nucleo traer-datos` | Pone en su lugar un zip con datos (de la PC o de un respaldo) |
| `nucleo` | La lista de comandos |

Cerrar Termux (o la pestaña) **no** apaga el núcleo. **No toques "Exit"** en el aviso de Termux de la barra de notificaciones: eso sí lo apaga todo (hasta que reinicies el celular o escribas `nucleo arrancar`).

## Si algo falla

| Pasa esto | Hacé esto |
|---|---|
| El bot no contesta | `nucleo estado`. Si dice "Apagado": `nucleo arrancar`. Si WhatsApp está "sin vincular": `nucleo vincular`. Si no, `nucleo reiniciar` y mirá `nucleo logs` |
| La PC dice "sin conexión" | ¿Tailscale está conectado en los dos? ¿El celular tiene internet? En Termux: `nucleo estado` |
| La PC dice que el token no coincide | `nucleo token` y copialo en Ajustes del programa |
| Después de reiniciar el celular no arranca solo | Abrí Termux:Boot una vez y revisá la batería (paso 0). Mientras: `nucleo arrancar` 🔎 |
| En Termux aparece `[Process completed (signal 9)]`, o el núcleo se corta solo cada tanto | Es Android cerrando procesos en segundo plano (Android 12 o más nuevo). En Android 14 o más nuevo: Ajustes → Opciones de desarrollador → activá la opción para desactivar las restricciones de procesos secundarios (el nombre exacto cambia según el celular). Si no está, avisá: hay un arreglo con la PC 🔎 |
| WhatsApp avisa "otra copia del núcleo se conectó con esta misma sesión" | Hay dos núcleos con la misma sesión. No prendas el núcleo de la PC |
| La instalación se corta por un error de `pkg` | `termux-change-repo`, elegí otro servidor y pegá el comando de nuevo |
| Cualquier otra cosa | `nucleo estado`, sacale una captura y pasala |

## Si se rompe o se pierde el celular

En un celular nuevo, hacé los pasos 0 a 5 con un zip armado desde el respaldo de la PC:

1. Abrí `Documentos\Ger Personal\backups`.
2. Creá una carpeta `gerpersonal-celular` y copiá adentro:
   - el `app.db` de la carpeta del día más nuevo (por ejemplo `2026-12-20\app.db`);
   - la carpeta `media` (está al lado de las carpetas de los días);
   - el `config.json` de `C:\Users\cacad\Escritorio\gerpersonal` (tiene el token y tu número).
3. Comprimila en un zip y seguí desde el paso 1.7.

Lo que había en el celular antes de traer datos nunca se borra: queda en `~/gerpersonal/data-antes-<fecha>`.

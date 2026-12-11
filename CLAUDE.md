# CLAUDE.md — App Personal + Bot de WhatsApp

Guía del proyecto para Claude. Leela completa antes de tocar código.
Idioma del proyecto: **español** (UI, mensajes del bot, comentarios). Nombres de código en inglés o español, pero consistentes dentro de cada archivo.

---

## 1. Qué es

Sistema personal de organización de vida de Ger, con dos puertas de entrada a la misma lógica:

1. **Bot de WhatsApp**: carga rápida de datos por comandos de texto y fotos, y recordatorios automáticos.
2. **Programa de PC**: interfaz visual para ver, editar y analizar todo (gráficos, historial y fotos).

Regla de oro: **una acción = una función de servicio**. El bot y la UI llaman a los mismos servicios. Nunca se duplica lógica de negocio.

---

## 2. Arquitectura

```
                ┌──────────── NÚCLEO (Node + TypeScript) ────────────┐
WhatsApp  ───►  │  bot/ (Baileys) ──┐                                │
                │                   ├──► areas/*/service ──► SQLite  │
PC (UI)   ───►  │  api/ (HTTP) ─────┘                      + /media  │
                │  scheduler/ (node-cron): resumen 7 AM, avisos      │
                └────────────────────────────────────────────────────┘
```

### Despliegue
- **Núcleo** (bot + API + scheduler + DB): corre en un **celular Android dedicado** con chip propio, usando **Termux**. Siempre prendido, enchufado, con Wi-Fi.
  - `termux-wake-lock` y optimización de batería desactivada para Termux.
  - Arranque automático con **Termux:Boot**.
- **Programa de PC** (Electron): es un **cliente**. No tiene base propia; consume la API del núcleo.
  - En casa: por IP local.
  - Fuera de casa: con **Tailscale**.
  - La URL del núcleo es configurable (`config.json` o pantalla de ajustes).
- El núcleo también debe poder correr en la PC (modo desarrollo) o en un VPS sin cambios de código.

### Fuente de verdad y respaldos
- La base **original** vive en el núcleo (celular): `data/app.db` + `data/media/`.
- **Respaldo diario**: al abrir el programa de PC, este pide al núcleo una copia (`GET /backup`) de la DB y de las fotos nuevas, y la guarda en `Documentos/Ger Personal/backups/AAAA-MM-DD/app.db` (las fotos, una sola vez para todos los días, en `backups/media/`). Conserva las últimas **30** copias. Nunca copia la sesión de WhatsApp ni `config.json`.
- Restaurar = el `app.db` de un día + `backups/media/` → `data/` de un núcleo nuevo (en el celular: un zip y `nucleo traer-datos`, ver `docs/celular.md`).

---

## 3. Stack

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript (strict) en todo el proyecto |
| Núcleo | Node.js 22.18+ (corre los `.ts` directo, sin compilar) |
| DB | SQLite con `node:sqlite` nativo (no compila nada: anda en Termux) |
| Validación | Zod (los esquemas de campos se reutilizan en bot, API y UI) |
| API | Fastify (o Express), JSON sobre HTTP |
| Bot | Baileys (WhatsApp no oficial, vinculado por QR) |
| Tareas programadas | node-cron |
| PC | Electron + React + Vite |
| Gráficos | Recharts (o Chart.js) |
| Tests | Vitest |

Monorepo con **npm workspaces**:

```
/
├─ CLAUDE.md
├─ package.json
├─ packages/
│  ├─ shared/        # tipos, definiciones de áreas/campos (Zod), parser de comandos
│  ├─ core/          # núcleo: db, api, bot, scheduler, servicios
│  └─ desktop/       # Electron + React
└─ data/             # (gitignored) app.db, media/
```

---

## 4. Estructura modular por áreas

Cada área es autocontenida y se **registra sola** en el registro central. Agregar un área = agregar una carpeta. No se toca el resto.

```
packages/shared/src/areas/<area>/definition.ts   # campos, comandos, prefijo de código
packages/shared/src/areas/<area>/<registros>.ts  # campos y tipos de la API (ej.: finanzas/movimientos.ts)
packages/core/src/areas/<area>/migrations/NNN_<area>.sql  # tablas (ver §11: numeración global)
packages/core/src/areas/<area>/service.ts        # lógica (crear, listar, editar, borrar, stats)
packages/core/src/areas/<area>/routes.ts         # API del área, en /areas/<area>/ (capa fina)
packages/core/src/areas/<area>/records.ts        # el área para el bot: buscar, editar, borrar y crear con cada comando (capa fina)
packages/desktop/src/areas/<area>/View.tsx       # pantalla del área (si falta, vista vacía)
packages/desktop/src/areas/<area>/charts.tsx     # gráficos
packages/desktop/src/assets/icons/<area>.svg     # ícono del cuadro del menú
```

Cada definición de comando declara **sus campos una sola vez**, y de ahí se derivan:
- el mensaje de formato del bot,
- el parser del comando,
- la validación,
- el formulario de la UI.

Ejemplo de definición (orientativo):

```ts
defineCommand({
  area: 'comida',
  keywords: ['comí', 'comi'],
  prefix: 'C',
  fields: [
    { key: 'nombre',   type: 'text',   required: true },
    { key: 'cantidad', type: 'enum',   options: ['poco', 'normal', 'mucho'], default: 'normal' },
    { key: 'hora',     type: 'time',   default: 'now' },
  ],
  example: 'comí milanesa con puré - normal - 13:30',
});
```

---

## 5. Áreas

| Área | Prefijo | Ícono en menú | Contenido |
|---|---|---|---|
| Finanzas | `F` | Billetera | Ingresos y egresos: monto, tipo, categoría, fecha y nota. Gráficos: saldo mensual, torta por categoría, evolución. |
| Gimnasio | `G` | Barra con discos | Ejercicios (series × repeticiones × peso), peso corporal y fotos de progreso (medidas: afuera por ahora, a pedido de Ger). Gráficos por ejercicio, récords y comparador de fotos. |
| Alimentación | `C` | Plato de comida | Comida, cantidad, hora y características (etiquetas; nutrientes a futuro). Registro diario y resumen semanal. |
| Salud | `S` | Cuerpo humano (rectángulo grande) | Zona del cuerpo, síntoma, intensidad 1–10, estado (activo/consultar/resuelto), notas y fotos. Historial por zona. Marcar "para el médico" y generar un resumen. |
| Calendario | `E` | Calendario | Eventos y responsabilidades con fecha y hora. Avisos previos. |
| Sobre mí | `D` | Texto "SOBRE MI" | Diario libre + ánimo 1–5. Línea de tiempo y gráfico de ánimo. **Exportable** (JSON/Markdown) para análisis con IA. |
| Trabajo (gasista) | `T` | Texto "GAS" | **Historial**: trabajos hechos (fecha, cliente, qué se hizo, comentarios, fotos y videos). **Clientes** (nombre, apellido, dirección, teléfono, info adicional y sus trabajos). **Herramientas** (las que tiene y las que le faltan, para qué sirven). **Procedimientos** (detalles y paso a paso). Pendiente: **Estudio** (temas cargados por Ger; cada día el sistema elige uno, pregunta y registra la respuesta, con repetición espaciada) y **Experiencia** (aprendizajes, con fotos y etiquetas). |
| Tareas | `A` | Tablilla con tildes | Cosas para hacer, con o sin fecha límite; pendientes (vencidas resaltadas) y hechas. Las que vencen hoy van en el resumen de la mañana. |
| Objetivos | `O` | Blanco con flecha | Personales o de plata (meta y cuánto se lleva, con barra de progreso), con fecha límite opcional; se marcan cumplidos. |

---

## 6. Códigos de registro

- Cada registro recibe un código **prefijo + número correlativo por área**: `C14`, `F203`, `S3`.
- Los números nunca se reutilizan, aunque se borre el registro.
- Se muestran en el bot (en cada confirmación) y en la UI (en cada fila o tarjeta).

Tabla común de adjuntos para fotos de cualquier área:

```sql
attachments(id, record_code, file_path, mime, created_at)
```

---

## 7. Bot de WhatsApp — reglas

### Formato de comandos
- Sintaxis: `<palabra clave> campo1 - campo2 - campo3`
- Separador: **` - `** (guion con espacios), para que un nombre como "pan-queque" no se rompa.
- Palabras clave insensibles a mayúsculas y tildes (`comí` = `comi` = `Comí`).
- **Solo la palabra clave** (`comí`) → el bot responde con el formato y un ejemplo.
- Los campos opcionales van al final y toman su valor por defecto si se omiten (por ejemplo, hora = ahora).
- Si un campo es inválido, el bot dice **cuál** y repite el formato.
- Solo responde al **número de Ger** (lista blanca en la configuración). Ignora todo lo demás.

### Comandos globales
- `ayuda` → lista de todos los comandos por área.
- `ver <código>` → muestra el registro y sus fotos.
- `editar <código> <campo> - <valor>` → corrige un campo.
- `borrar <código>` → pide confirmación (`sí`) y borra.
- **Foto con texto `<código>`** → se adjunta a ese registro.
- **Foto respondiendo (citando) un mensaje de confirmación del bot** → se adjunta a ese registro.

### Respuestas
- Confirmación: `✅ C14 guardado: milanesa · normal · 13:30`
- Cortas, con emoji del área y siempre con el código.

### Mensajes automáticos (scheduler)
- **07:00 todos los días**: resumen del día (eventos, tema de estudio de gasista, vencimientos y una invitación a escribir en el diario).
- Aviso previo a cada evento (por defecto, 1 h antes; configurable).
- Zona horaria: `America/Argentina/Buenos_Aires`.

---

## 8. Programa de PC — UI

- **Menú principal**: un rectángulo grande con un cuerpo humano (SVG con zonas clickeables → Salud de esa zona) y cuadrados para cada área: billetera, barra con discos, "GAS", plato, calendario, "SOBRE MI", tareas y objetivos (8, en dos filas de 4).
- Cada cuadro abre la vista del área: valores, gráficos, historial, texto y fotos, y un formulario para agregar o editar (generado desde la definición de campos).
- **Versión actual: simplificada.** Prioridad: que funcione y esté bien estructurada.
- Todo lo visual pasa por un **tema central** (`desktop/src/theme/`: colores, tipografías, espaciados) y **componentes base** reutilizables. Más adelante Ger va a reemplazar el diseño con el suyo (Figma → SVG): eso solo debería requerir cambiar el tema, los íconos y los componentes base.
- Íconos y el cuerpo humano en `desktop/src/assets/` como SVG, reemplazables.

---

## 9. Fases

1. **Esqueleto**: monorepo, DB y migraciones, registro de áreas, API base, Electron con menú principal (cuadros y cuerpo) y vistas vacías.
2. **Finanzas completa** (servicio, API, UI y gráficos, comandos). Sirve como **plantilla** para el resto.
3. **Bot**: conexión por QR, parser genérico, `ayuda`/`ver`/`editar`/`borrar`, fotos por código y por cita. Comandos de Finanzas. Se hace en dos partes:
   - **3a. Lógica sin conexión**: parser, comandos globales, comandos de Finanzas, fotos y lista blanca, todo probado con tests sin WhatsApp (ver "Notas para la fase 3" en §11).
   - **3b. Conexión**: Baileys + QR con el número del bot, y prueba real por WhatsApp.
4. **Calendario** + scheduler (resumen 7 AM y avisos).
5. Gimnasio y Sobre mí.
6. Salud (mapa del cuerpo), Alimentación y Trabajo (estudio con repetición espaciada).
7. Despliegue en Android/Termux, Tailscale y respaldo diario en la PC.

### Estado actual
- [x] Fase 1 — esqueleto listo (16/11/2026). 50 tests en verde. Probado: núcleo con Node directo, interfaz en navegador y en Electron.
- [x] Fase 2 — Finanzas completa (16/11/2026): servicio, API, pantalla con formulario, lista y gráficos, y comandos `gasté`/`cobré` definidos (el bot los conecta en la fase 3). 138 tests en verde. Probado en el navegador contra un núcleo real: alta, edición, borrado, filtros y gráficos.
- [x] Fase 3a — lógica del bot sin conexión (19/11/2026): parser genérico, `ayuda`/`ver`/`editar`/`borrar`, `gasté`/`cobré`, fotos por código y por cita, lista blanca. 209 tests en verde. Conversación de ejemplo con las respuestas reales en `packages/core/src/bot/conversacion-ejemplo.md`.
- [x] Fase 3b — conexión con WhatsApp (01/12/2026): transporte con Baileys, vinculación por QR o código, reconexión y sesión cerrada, LID. 250 tests en verde. Probado de verdad por WhatsApp con el número del bot: `ayuda`, `gasté`, foto citando, foto con código, `ver` (con las fotos), `editar` y `borrar` + `sí`; un número fuera de la lista no recibe respuesta; desvincular desde el celular borra la sesión.
- [x] Fase 4 — Calendario (09/12/2026): eventos con aviso 3 o 7 días antes, `agendar` en el bot con la pregunta del aviso, resumen de la mañana y avisos por WhatsApp, pagos de cuotas agendados desde Finanzas, pantalla del mes en la PC. También: dificultad 1–10 y nota antes que fecha en Gimnasio; cuotas, colores por concepto y torta en Finanzas. 445 tests en verde. Probado en el navegador contra un núcleo de prueba. Los avisos reales por WhatsApp, a verificar en el celular.
- [ ] Fase 5 — **Gimnasio hecho** (01/12/2026): ejercicios con series (`3x10`, `10/8/6`), peso corporal y fotos de progreso; récords, evolución y comparador; fotos en la PC para todas las áreas. 351 tests en verde. Revisión de toda la rama: 1 bug importante y 8 detalles, todos arreglados. Probado en el navegador contra un núcleo de prueba (puerto 3299, `GER_CONFIG` temporal): alta con récord, edición, borrado, fotos (subir, ver, borrar), comparador y Finanzas con foto. Falta **Sobre mí**.
- [ ] Fase 6 — **Trabajo (gasista) hecho en parte** (11/12/2026), pedido por Ger: historial de trabajos, clientes, herramientas y procedimientos, con pantalla de cuatro pestañas y comandos del bot (`trabajo`, `trabajos`, `cliente`, `clientes`, `herramienta`, `me falta`, `conseguí`, `herramientas`, `procedimiento`, `procedimientos`). **Videos MP4** en los registros de todas las áreas (núcleo, bot, PC y respaldo). 536 tests en verde. Probado en el navegador contra un núcleo de prueba (puerto 3299, `GER_CONFIG` temporal): trabajo con cliente nuevo, foto y video (subir, reproducir, borrar con el trabajo), ficha del cliente con sus trabajos, editar cliente, buscar sin tildes, herramientas (tengo, me falta, "La conseguí"), procedimiento con un paso a paso pegado ya numerado, y el MP4 en `GET /backup`; a 800 y a 1280 px. Mandar y recibir videos por WhatsApp, a verificar en el celular. Falta de Trabajo: **Estudio** (con su parte en el resumen de la mañana) y **Experiencia**. Faltan Salud y Alimentación.
- [ ] Fase 7 — **preparación hecha** (09/12/2026), **falta lo del celular**. Hecho: el núcleo tolera que Android no deje leer las interfaces de red (también dentro de Fastify), `GET /backup` y respaldo diario en la PC (Ajustes → Respaldo diario), scripts de Termux (`scripts/termux/`: instalador de un comando y el comando `nucleo`) y la guía `docs/celular.md`, y el acceso directo del programa de PC (se actualiza solo y abre con Windows). 401 tests en verde. Probado en la PC: instalación limpia solo del núcleo (sin desktop, dev ni `sharp`) y arranque desde ahí; respaldo de punta a punta contra un núcleo de prueba (incremental, sin WhatsApp ni config) y restaurarlo en otro núcleo; los scripts con un "celular falso" (HOME y PREFIX de mentira): instalar con un zip de datos, traer datos (mudanza y respaldo, con sesión de WhatsApp ya vinculada), estado, caída y vuelta sola, reiniciar, parar, rotación del registro, actualizar desde un origen git local y `vincular` con un registro simulado. **A verificar en el celular**: `pkg` y Node en Termux, `npm ci` en ARM, Termux:Boot y `termux-wake-lock`, `setsid` y el apagado por grupo, el permiso de archivos, la vinculación real con el código de 8 letras, Tailscale y el "phantom process killer" de Android 12+. En `main` y en GitHub desde el 09/12/2026 (el comando de instalación ya anda).
- [x] Tareas y Objetivos (09/12/2026), dos áreas que pidió Ger fuera de las fases: tareas con o sin fecha límite (`tarea`, `hecha A3`, `tareas`) y objetivos personales o de plata (`objetivo`, `ahorrar`, `sumé`, `cumplí`, `objetivos`), con pantalla cada una; el resumen de la mañana pasó a ser de todas las áreas y suma las tareas que vencen hoy y los objetivos con fecha límite hoy; menú de 8 cuadros. 488 tests en verde. Probado en el navegador contra un núcleo de prueba (puerto 3299, `GER_CONFIG` temporal): alta rápida y con fecha, vencidas/hoy/con fecha/sin fecha, marcar y deshacer, editar, borrar; objetivos de los dos tipos, sumar hasta la meta, cumplido y volver a en curso, editar, borrar; menú a 1280×820 y a 960 px. El resumen de la mañana por WhatsApp, a verificar en el celular.

(Actualizar esta lista al terminar cada fase.)

---

## 10. Convenciones de trabajo para Claude

- **Una área o una fase por sesión.** Pedidos chicos y concretos.
- Antes de crear algo nuevo, **copiar el patrón de Finanzas** (desde la fase 2).
- Toda la lógica va en `service.ts`, con **tests en Vitest**. El bot y la API son capas finas.
- Migraciones de DB numeradas (`001_init.sql`, `002_finanzas.sql`…). Nunca editar una migración ya aplicada.
- No agregar dependencias sin motivo. Deben funcionar en **Termux (ARM)**.
- Fechas en ISO 8601 en la DB. Mostrar en formato argentino (`dd/mm`, 24 h).
- Montos en **centavos (enteros)** en la DB. Mostrar en pesos con separador argentino.
- Secretos y datos (`data/`, sesión de Baileys, `config.json`) siempre en `.gitignore`.
- Al terminar una tarea: correr los tests, actualizar "Estado actual" y anotar en este archivo las decisiones nuevas.
- **Git**: una rama por fase, creada desde `main` (`fase-3a-bot-logica`, `fase-4-calendario`…). Cuando la fase está terminada y probada: commit, pasar a `main` (fast-forward) y subir a GitHub. Commitear y subir solo cuando Ger lo pide. El programa de PC se vuelve a compilar solo al abrirlo; si cambiaron las dependencias, además `npm install` en la carpeta principal.

---

## 11. Decisiones tomadas

### Comandos
| Comando (desde la raíz) | Qué hace |
|---|---|
| `npm run dev:core` | Núcleo con recarga automática (`npm run core` sin recarga) |
| `npm run dev:desktop` | Programa de PC en Electron (la primera vez baja Electron) |
| `npm run dev:web` | Solo la interfaz, en el navegador (http://localhost:5173) |
| `npm test` / `npm run typecheck` | Tests (Vitest) / chequeo de tipos de los 3 paquetes |
| `npx vitest run -u` | Acepta los cambios de los snapshots (p. ej. la conversación de ejemplo del bot) |
| `npm run build:desktop` | Compila Electron a `packages/desktop/out/` |
| `npm run acceso-directo` | Compila el programa de PC y crea el acceso directo "Ger Personal" en el Escritorio, en el menú Inicio y en el arranque de Windows. Una sola vez, en la carpeta principal |
| `npm run dev:core` (sin vincular) | **Vincular el bot**: con el número de Ger en `bot.allowedNumbers` de `config.json`, aparece un QR en la terminal. En el celular del bot: WhatsApp → Dispositivos vinculados → Vincular un dispositivo. Con `bot.pairingNumber` (el número del bot) muestra un código en vez del QR. Si se vence, reiniciar el núcleo |
| Desvincular | En el celular del bot: Dispositivos vinculados → el dispositivo → Cerrar sesión (el núcleo borra `data/whatsapp/`). O, con el núcleo apagado, borrar `data/whatsapp/` |
| `$env:GER_WHATSAPP_LOG='info'; npm run dev:core` | Muestra más de Baileys y cada mensaje que llega, con su chat (número o LID) |
| `$env:GER_DESKTOP_DIR='<carpeta>'; npm run dev:desktop` | Programa de PC con la configuración y los respaldos en esa carpeta (para probar sin tocar los de verdad) |
| `curl -fsSL https://raw.githubusercontent.com/JustSpangles/gerpersonal/main/scripts/termux/instalar.sh \| bash` | **En Termux**: instala o repara el núcleo en el celular (ver `docs/celular.md`) |
| `nucleo estado` · `logs` · `reiniciar` · `actualizar` · `vincular` · `traer-datos` · `token` · `arrancar` · `parar` | **En Termux**: el núcleo del celular (`nucleo` solo = ayuda) |

### Fase 1 (esqueleto)
- **TypeScript sin compilar en el núcleo**: Node ≥ 22.18 ejecuta `.ts` directo (type stripping). Por eso: imports con extensión `.ts`, `import type` para tipos, y nada de `enum`, `namespace` ni propiedades en el constructor (`erasableSyntaxOnly`). En Termux no hay paso de build.
- **`node:sqlite`**: sin compilación nativa. El aviso "experimental" se silencia con `--disable-warning=ExperimentalWarning` (scripts y Vitest). WAL + `foreign_keys` activados.
- **Migraciones**: una sola numeración global, pero cada archivo vive donde corresponde: comunes en `core/src/db/migrations/`, de cada área en `core/src/areas/<area>/migrations/` (así agregar un área no toca nada afuera). El número no se puede repetir en todo el proyecto. Se guarda un checksum (sin contar fines de línea) en `schema_migrations`: si se edita una migración aplicada, o la base tiene migraciones que el código no conoce, el núcleo no arranca.
- **Códigos**: tabla `counters(prefix, last_number)`. `nextCode(db, prefix)` en `core/src/records/codes.ts`; llamarla dentro de la misma transacción que el INSERT del registro. `formatCode`/`parseCode` están en shared.
- **Registro de áreas**: cada `shared/src/areas/<id>/definition.ts` exporta por defecto `defineArea({...})`. Nadie las importa a mano: el núcleo las descubre leyendo la carpeta (`@ger/shared/node`) y la PC con `import.meta.glob`. `buildRegistry` valida: id = nombre de carpeta, prefijo de una letra y único, palabras clave únicas (sin tildes ni mayúsculas) y que no choquen con las globales (`ayuda`, `ver`, `editar`, `borrar`, `si`, `no`). Los `commands` de cada área están vacíos hasta su fase.
- **API**: Fastify en el puerto 3210, escucha en `0.0.0.0` (red local y Tailscale). Todas las rutas piden `Authorization: Bearer <apiToken>` salvo `GET /health`. CORS abierto: la protección es el token. Rutas base: `/health`, `/areas`, `/areas/:id` (más las de cada área, ver fase 2).
- **`config.json` del núcleo**: en la raíz del repo (otra ruta: variable `GER_CONFIG`). Si no existe, el núcleo lo crea con un token al azar y avisa por consola. Modelo: `config.example.json`. Al arrancar muestra las IPs para configurar la PC.
- **Programa de PC**: guarda URL del núcleo + token en `%APPDATA%/Ger Personal/config.json` vía IPC (`window.gerDesktop`, expuesto por `electron/preload.ts`; ventana con `contextIsolation` + `sandbox`). Fuera de Electron (`dev:web`) usa localStorage. Navegación por hash (`#/`, `#/ajustes`, `#/area/salud?zona=cabeza`). Estado de conexión en el menú: conectado / falta o token incorrecto / sin conexión.
- **Diseño reemplazable**: tokens en `desktop/src/theme/tokens.ts` (se publican como variables CSS `--color-*`, `--space-*`…); componentes base en `desktop/src/components/`; SVG en `desktop/src/assets/`. Los íconos se dibujan dentro del HTML y usan `currentColor`, así toman el color del tema.
- **Cuerpo humano**: `desktop/src/assets/cuerpo.svg`, cada zona con `id="zona-<id>"`; la lista de zonas está en `shared/src/areas/salud/zonas.ts`. Izquierda/derecha son las de Ger (su derecha se ve a la izquierda). Un test verifica que el SVG y la lista coincidan: al reemplazar el dibujo hay que conservar esos ids.
- **Salud** ya tiene `View.tsx` propio (cuerpo + zona elegida, sin datos); las demás áreas usan la vista vacía genérica.
- **Fechas**: marcas de tiempo (`created_at`, etc.) en UTC ISO 8601 con `Z`. Zona horaria del sistema: `TIMEZONE` en shared.
- **Electron** (v45) baja su binario la primera vez que se usa (`predev` → `install-electron`), no al hacer `npm install`. En Termux se instala solo el núcleo (ver "Fase 7").

### Fase 2 (Finanzas: la plantilla de las demás áreas)
- **Campos una sola vez**: los campos de un registro se declaran en `shared/src/areas/<area>/<registros>.ts` (Finanzas: `CAMPOS_MOVIMIENTO` en `movimientos.ts`) y los comandos los usan. `fixed` = valores que pone la palabra clave sin preguntarlos: `gasté`/`gasto`/`pagué` → `{ tipo: 'egreso' }`, `cobré`/`ingreso` → `{ tipo: 'ingreso' }`. El registro valida además que los valores fijos sirvan y que, en cada comando, los obligatorios vayan antes que los opcionales (en el bot se omiten del final). Los `enum` pueden tener `optionLabels` (`egreso` se muestra "Gasto").
- **`shared/src/fields.ts`**: todo lo que se deriva de un campo. `validateValues` (API y servicios, errores por campo en castellano), `applyDefaults` (fecha = hoy, hora = ahora, en Argentina), `parseFieldValue` (lo escrito: lo usa el formulario y lo va a usar el bot), `formatFieldValue` y `toInputText`. Montos en `money.ts`, fechas en `dates.ts`.
- **Montos escritos**: `1500`, `1.500`, `1.500,50`, `1500,5`, `$ 1.500`; un solo punto seguido de 1 o 2 cifras es decimal (`1500.50`). Siempre mayores a 0: el signo lo da el tipo. **Fechas escritas**: `hoy`, `ayer`, `anteayer`, `mañana`, `16/11` (año actual), `16/11/26`, `2026-11-16`.
- **Servicio** (`core/src/areas/finanzas/service.ts`): `create/get/find/list/update/deleteMovimiento`, `listCategorias` y `getResumen`. Validan lo que reciben (no importa si viene del bot o de la API) y aceptan `now` para los tests. Errores en `core/src/records/errors.ts`: `ValidationError` (con `fields`) → 400 `{ error, campos }`; `NotFoundError` → 404. Los traduce el servidor, no cada ruta.
- **Categorías**: texto libre. Si ya hay una igual salvo mayúsculas o tildes, se usa esa (`cafe` → `Café`), así no se parten en los gráficos.
- **Rutas por área**: `core/src/areas/<area>/routes.ts` exporta por defecto `defineAreaRoutes(...)`; `loadAreaRoutes()` las descubre y el servidor las monta en `/areas/<area>/`. Finanzas: `GET/POST /movimientos` (filtros `desde`, `hasta`, `tipo`, `categoria`, `limit`), `GET/PATCH/DELETE /movimientos/:code` (código sin importar mayúsculas; borrar da 204), `GET /categorias?tipo=`, `GET /resumen?mes=AAAA-MM&meses=12`.
- **Tests del núcleo**: `createTestDb()` (`core/src/db/testing.ts`) da una base en memoria con todas las migraciones.
- **PC, piezas reutilizables**: `RecordForm` arma el formulario desde los campos (enum de hasta 4 opciones → botones; monto → texto en formato argentino que se acomoda al salir del campo; fecha y hora → selectores nativos; errores del núcleo por campo). `useApiQuery(path)` (`core/useApi.ts`) trae datos y los vuelve a pedir cuando vuelve la conexión. Componentes base nuevos: `Dialog` (`<dialog>` nativo), `Segmented`, `SelectField`, `Stat`; `Button` suma `danger` y `size="sm"`.
- **Pantalla de Finanzas**: un mes por vez (`#/area/finanzas?mes=2026-11`): totales, gráficos y lista con filtro por tipo y por categoría (tocando la categoría). Al guardar un movimiento de otro mes, salta a ese mes. Los avisos muestran el código (`✅ F63 guardado: …`).
- **Gráficos** (Recharts 3, colores en `tokens.chart`, validados para daltonismo): "Saldo mensual" = barras de ingresos y gastos de 12 meses, con "Ver tabla"; "Por categoría" = barras horizontales ordenadas con monto y %, **en lugar de torta**: comparan mejor montos parecidos y aguantan muchas categorías; "Evolución del saldo" = línea del saldo acumulado al cierre de cada mes. Los colores de estado (ok/peligro) no se usan para series.

### Fase 3a (lógica del bot, sin WhatsApp)
- **El bot es una función** (`core/src/bot/bot.ts`): `createBot(deps).handle(mensaje)` → lista de respuestas. Entra `{ from, text, photo?, quoted? }` y salen textos y fotos (con la ruta absoluta del archivo); tipos en `bot/types.ts`. Si el número no está en la lista blanca, devuelve `[]`. No sabe nada de WhatsApp: interpreta el texto y llama a los servicios. Lo único que recuerda es el `borrar` que espera el `sí` (en memoria, por número).
- **Textos del bot**: todos en `bot/messages.ts`, para cambiarlos en un solo lugar. Toda respuesta sobre un registro lleva el código en la primera línea (`✅ 💰 F14 guardado: …`, `💰 *F14* · Finanzas`, `✏️ 💰 F14 corregido · …`): de ahí sale el código cuando Ger responde a ese mensaje con una foto. Los ejemplos de `ayuda`, `ver`, `editar` y `borrar` (`F14`, `monto`, `1.500`) salen del primer comando de un área, no están escritos a mano.
- **Parser genérico** (`shared/src/commands.ts`): `createCommandMatcher(registry)` encuentra el comando (palabras clave sin tildes ni mayúsculas; pueden tener varias palabras y gana la más larga), `parseCommandArgs` interpreta los campos (los `fixed` se suman solos) y `commandHelp` arma el mensaje de formato desde los campos (`hint`, tipo, opciones, valor por defecto) y el `example`. Separador: guion con espacios a los dos lados; también valen `–` y `—`, porque los teclados de celular los cambian solos. Un campo vacío en el medio saltea un opcional: `gasté 1500 - comida - - ayer`. Si sobran campos, es un error. Un campo con `skipIfNextFits` le cede su lugar al siguiente (ver "Finanzas: cuotas…").
- **Errores**: el bot dice qué campo está mal (los que faltan, juntos: `⚠️ Falta: categoría`) y repite el formato entero. Un error en los datos no gasta un código.
- **Capa genérica de registros** (`core/src/records/`): cada área con comandos tiene `areas/<area>/records.ts`, que exporta `defineAreaRecords({ find, update, delete, commands })`. Solo llama a su servicio y devuelve un `RecordView` (`code`, `fields`, `values`; un área con varios tipos de registro da los campos de cada uno). `commands` tiene una función por cada id de comando; `buildRecordsRegistry` verifica al arrancar que no falte ni sobre ninguna. El servicio genérico (`records/service.ts`) tiene `findRecord`, `getRecord`, `createRecord`, `updateRecord`, `deleteRecord`, `attachPhoto` y `listAttachments`. Los `records.ts` se descubren por carpeta con `importAreaModules` (`core/src/areaModules.ts`), igual que las rutas.
- **`editar <código> <campo> - <valor>`**: el campo se reconoce por su nombre sin tildes (`categoria`) o por su clave; sin guion también vale `editar F14 monto 2000`. Sin valor (`editar F14 nota -`) vacía un campo opcional. También se puede cambiar el `tipo`. La respuesta muestra el antes y el después.
- **`borrar`**: pide `sí` (vale `Sí`, `si!`…) y espera 5 minutos. `no` cancela; cualquier otro mensaje también cancela y, si es un comando, además se hace. Un `sí` sin nada pendiente → "No tenía nada para confirmar".
- **Fotos** (`records/media.ts`): `data/media/AAAA-MM/F14_2026-11-19_13-30.jpg` (fecha y hora de Argentina; si se repite, `_2`). En la base va la ruta relativa, siempre con `/`. Solo JPG, PNG y WebP. A qué registro va, en este orden: el código escrito de pie; si el pie es un comando, se crea ese registro y la foto queda en él; si no, el código del mensaje del bot que se está citando (solo si `quoted.fromBot`). Si no hay ninguno, no se guarda y el bot pregunta de qué registro es.
- **Borrar con las fotos**: `removeWithAttachments` borra el registro y sus filas de `attachments` en una transacción, y después los archivos. Lo usa también `DELETE /areas/finanzas/movimientos/:code`; por eso el servidor y las rutas de cada área reciben `media` (`createMediaStore`). `transaction()` ahora se suma a una transacción abierta en vez de fallar.
- **Lista blanca**: `bot.allowedNumbers` en `config.json` (ejemplo en `config.example.json`). Se aceptan `+`, espacios y guiones, y se guarda solo con dígitos: código de país y, en Argentina, el 9 de celular (`5491112345678`). El número que llega también puede ser el JID de WhatsApp (`…@s.whatsapp.net`, con o sin `:dispositivo`). Sin la clave o con la lista vacía, el bot no le responde a nadie: los `config.json` viejos siguen andando.
- **Transporte** (`bot/transport.ts`): `BotTransport { start(onMessage), send(to, reply), stop() }`; lo implementa `bot/whatsapp.ts` (fase 3b). `runBot(bot, transporte)` procesa los mensajes de a uno y en orden (importa para `borrar` → `sí`), y si falla uno sigue con el próximo.
- **Tests del bot**: `createTestBot()` (`bot/testing.ts`), con números de mentira y un reloj que se puede mover. `conversation.test.ts` arma `bot/conversacion-ejemplo.md` con las respuestas reales: si cambia un texto, el test falla, y `npx vitest run -u` acepta el cambio.

### Fase 3b (conexión con WhatsApp)
- **Baileys `7.0.0-rc14`, versión fija** (paquete `baileys`). La 7.0.0 salió el 01/12/2026: se puede pasar a ella desde el 15/12, cuando cumpla 2 semanas. Se instaló con `npm install --before=<hace 2 semanas>` para que las dependencias nuevas también las cumplan. Sin dependencias nativas obligatorias: el cifrado es JS puro o WebAssembly (`libsignal`, `protobufjs`, `whatsapp-rust-bridge`). npm instala `sharp` solo (Baileys lo pide como peer), pero Baileys lo carga únicamente si está y anda: en Termux no anda y las fotos salen igual, sin miniatura. El QR en la terminal lo dibuja `qrcode-terminal` (sin dependencias; tipos mínimos en `bot/qrcode-terminal.d.ts`).
- **Archivos**: `bot/whatsapp.ts` (transporte: conexión, vinculación, reconexión y envío) y `bot/whatsappMessage.ts` (`toIncomingMessage`: mensaje de Baileys → `IncomingMessage`, sin red; ahí se decide todo lo que le llega al bot). `main.ts` conecta WhatsApp solo si hay números en `bot.allowedNumbers`. Si no está vinculado, se cae o falla, la API sigue igual: `start` no espera la conexión, y un `unhandledRejection` se avisa por consola en vez de tirar el núcleo.
- **Sesión**: `data/whatsapp/`, con `useMultiFileAuthState` de Baileys (un archivo por clave). Al vincular un número con uso, WhatsApp manda la lista de contactos (número → LID; con el chip del bot fueron más de 11.000) y Baileys escribía todos los archivos a la vez → `EMFILE` (demasiados archivos abiertos). `limitKeyStore` los lee y escribe de a 100. **No apagar el historial** (`shouldSyncHistoryMessage`): Baileys avisa que sin él pierde los LID y la sesión se vuelve inestable. Si quedó una vinculación a medias (un código que no se usó), al arrancar se borra y se empieza de cero.
- **Vinculación**: QR en la terminal (cambia cada 20 s). Si en unos 2 minutos no se escanea, deja de mostrar QRs y pide reiniciar el núcleo, así no llena la consola del celular. Con `bot.pairingNumber` en `config.json` (el número del bot, el del chip) muestra en cambio un **código de 8 letras** para "Vincular con el número de teléfono". Así se vincula en la fase 7, porque en el celular del núcleo no se puede escanear la propia pantalla. La otra opción: vincular en la PC y copiar `data/whatsapp/` al celular, con el núcleo de la PC apagado.
- **Cortes** (`afterDisconnect`):
  - Reinicio pedido por WhatsApp (pasa al vincular): reconecta enseguida.
  - Corte de internet o de WhatsApp: reintenta a los 2 s, 4 s, 8 s… hasta 5 minutos.
  - **Sesión cerrada desde el celular** (401): borra `data/whatsapp/` y pide reiniciar el núcleo para vincular de nuevo. Probado de verdad.
  - **Otra copia del núcleo con la misma sesión** (440): esta deja de conectarse, así no se pelean. Nunca correr dos núcleos con la misma sesión.
  - 403: no insiste.
- **LID (verificado en la prueba real)**: WhatsApp identifica a Ger con un LID (`…@lid`) y trae el número al lado (`remoteJidAlt`). El transporte usa ese número; si no viene, lo busca en lo que ya sabe Baileys (`getPNForLID`); si tampoco lo encuentra, ignora el mensaje y lo avisa por consola. Contesta en el mismo chat, con el JID tal como vino.
- **Qué se ignora**: mensajes propios; grupos, estados, difusiones y canales (ni se descifran: `shouldIgnoreJid`); y avisos de WhatsApp (reacciones, borrados, ediciones, mensajes sin contenido). Un mensaje repetido (mismo ID) pasa una sola vez. Los que llegaron mientras estaba desconectado (`append`) también se procesan, en orden.
- **Citas**: `fromBot` es verdadero si el mensaje citado lo escribió el bot (con su número o su LID), o si su ID es de un mensaje que mandó el bot. Se recuerdan los últimos 500 mensajes enviados, que también sirven para reenviarlos si WhatsApp lo pide (`getMessage`).
- **Foto que no se pudo bajar**: llega con `photoFailed` y el bot contesta "⚠️ No pude bajar la foto de WhatsApp. Mandala de nuevo.", sin hacer el comando del pie.
- **`config.json`**: los números van con o sin comillas. Si el número del bot está en `bot.allowedNumbers` (fue el error de la primera prueba), el núcleo lo avisa al conectar: en la lista va el número de Ger, el que le escribe al bot.
- **Consola**: `WhatsApp: …` para lo importante. De Baileys, solo los errores; para ver más, `GER_WHATSAPP_LOG=info` (o `debug`, `trace`, `warn`, `silent`). Con `info` se ve cada mensaje con su chat (número o LID).
- **Tests sin WhatsApp**: `whatsappMessage.test.ts` (mensajes de Baileys de mentira: LID, grupos, propios, fotos, citas…) y `whatsapp.test.ts` (socket de mentira: mensajes, repetidos, QR y código, reconexión, sesión cerrada, claves de a tandas). Números de mentira en `bot/testing.ts` (`GER`, `OTRO`, `BOT`, `GER_LID`, `BOT_LID`).
- **Para la fase 7**: excluir `data/whatsapp/` del respaldo diario. Es secreta, y restaurarla en un núcleo nuevo con el viejo encendido haría pelear las dos sesiones. (Hecho: ver "Fase 7".)
- **Pendiente**: con `npm run dev:core` (`--watch`), el núcleo se reinició solo una vez durante la prueba real sin que cambiara ningún archivo, y no se encontró la causa (no es `sharp`). Con `npm run core` no hay recarga automática (en el celular tampoco: ver "Fase 7").

### Finanzas: cuotas y la fecha en el lugar de la nota (09/12/2026)
- **`gasté` sigue siendo `monto - concepto - nota - fecha`**, pero si lo último que se escribe en el lugar de la nota es una fecha, va a la fecha: `gasté 1.200 - kiosco - ayer` guarda ayer, sin nota. Con nota y fecha (`- hoy - ayer`), cada una va en su lugar. Es genérico: un campo con `skipIfNextFits` le cede su lugar al siguiente si lo escrito le sirve al siguiente y es lo último. El registro exige que sea opcional y que no sea el último campo. Ojo: una nota que sea solo algo como `1/2` se toma como fecha (1 de febrero).
- **"Concepto"**: el campo `categoria` se muestra como **Concepto** en el bot y en la PC ("Por concepto", columna "Concepto"). La clave sigue siendo `categoria` (base, API y filtros), y `editar F14 categoria - …` sigue andando.
- **Cuotas**:
  - **En el bot**, al final del concepto: `gasté 25.000 - mercado crédito cuota 2 de 12` (también `cuota 2/12` o `cuota 2`). La palabra se busca solo al final, así `cuota del club` es un concepto común. `cuota 2` solo, sin concepto, es un error.
  - **Se guarda** en dos columnas nuevas de `finanzas_movimientos` (migración `004_finanzas_cuotas.sql`): `cuota` y `cuotas` (el total, que puede faltar). El concepto se guarda sin la parte de la cuota.
  - **Sin total**, toma el de la cuota anterior del mismo plan. Si no hay, queda sin total y el bot pide completarlo: `editar F10 cuota - 4 de 12`.
  - **Campo `cuota`** (texto, `2 de 12`): está en ver, editar y el formulario de la PC (`CAMPOS_REGISTRO_MOVIMIENTO`), pero no en lo que se escribe del comando (`CAMPOS_MOVIMIENTO`). Vacío, saca la cuota. Si se edita el concepto con `cuota N` al final, también cambia la cuota. En el resumen de una línea se ve `cuota 2 de 12`, gracias al campo genérico `summaryWithLabel` (`formatFieldSummary`).
  - **Planes**: los movimientos con cuota del mismo concepto y tipo. Una `cuota 1` nueva empieza otro plan. Cada plan sabe la última cuota anotada, el total, el monto de la última, lo pagado, cuántas faltan y cuánto (faltan × monto de la última) y la próxima (el mismo día del mes siguiente a la última, o el último día si ese mes es más corto). Terminado = la última cuota llegó al total. Servicio: `listPlanesCuotas` y `planDeMovimiento`. API: `GET /areas/finanzas/cuotas` → `{ activos, terminados }`.
  - **Aviso del bot** al anotar una cuota (`textoCuota`, en shared): `💳 Mercado crédito: cuota 2 de 3 · faltan 1 ($ 25.000)`, `¡última cuota!` o, sin total, cómo completarlo.
  - **PC**: tarjeta "Cuotas" en Finanzas (`Cuotas.tsx`) con los planes en curso (medidor de cuotas, monto por cuota, cuánto falta y la próxima) y los terminados plegados; arriba, cuánto se paga por mes en cuotas y cuánto falta en total. En la lista, una etiqueta `cuota 2/12` al lado del concepto.
- **Migraciones**: `004` ya está usada (Finanzas). La próxima área nueva (Sobre mí) usa `005`.

### Fase 4 (Calendario) y ajustes de Gimnasio y Finanzas (09/12/2026)
- **Gimnasio**: la nota va antes que la fecha (como en Finanzas, con `skipIfNextFits`) y los ejercicios tienen **dificultad 1–10**: `hice press banca - 3x10 - 60 - 8 - me costó - ayer`. La dificultad es `skippable`: si en su lugar va texto, es la nota; un número fuera de rango sí es error. Sin peso: `hice dominadas - 3x8 - - 7`. Migración `005_gimnasio_dificultad.sql`. En la PC, columna "Dificultad" (`8/10`).
- **Campos (shared), opciones nuevas**: `skippable` (opcional que se saltea si lo escrito no es de su tipo; puede ir antes de un obligatorio), `summaryOmit` (valor que no se muestra en el resumen, p. ej. el aviso `no`), `future` en fechas (sin año, una fecha pasada es la del año que viene). Un guion pegado a la palabra clave (`agendar - 19/12 - …`) se ignora.
- **Finanzas, colores por concepto**: tabla `finanzas_colores` (migración `006`, clave = concepto sin tildes ni mayúsculas). `GET/PUT /areas/finanzas/colores` → `{ colores, orden }`. El color automático sale del lugar del concepto en `orden` (primer uso), así los primeros 8 no se repiten y no cambian al aparecer otros. Paleta en `palettes` (`theme/tokens.ts`). PC: torta con % (`ConceptPie`, los chicos juntos en "Otros"), barras con el color de cada concepto y `ColorDialog` (tocar el punto de color). (Ger pidió la torta: va junto a las barras.)
- **Calendario** (`E`): tabla `calendario_eventos` (migración `007`): fecha, hora (o todo el día), qué, mensaje, aviso (`no`, `3`, `7` = 7 y 3 días antes) y, si es el pago de una cuota, de qué plan y cuál.
  - **Bot**: `agendar fecha - hora - qué - mensaje` (la hora se puede saltear). Después pregunta "¿3 o 7 días?" con una **pregunta de seguimiento genérica** (`RecordView.followUp`: respuestas → campos a cambiar). Espera 30 minutos; "no", otra cosa o no contestar = sin aviso (y lo otro se procesa normal).
  - **Avisos** (`areas/<area>/avisos.ts` + `scheduler.ts`, se descubren por carpeta): cada minuto. Resumen de la mañana desde las 07:00 si hoy hay algo; avisos N días antes desde las 09:00; si el núcleo estuvo apagado, avisa al volver con los días que faltan de verdad; lo agendado tarde no se avisa tarde; si ya toca el de 3 días, el de 7 no se manda. Las cuotas del mismo día van juntas como "Pago de cuotas"; si es una, con su nombre; las ya anotadas en Finanzas no se avisan. Se mandan con `BotTransport.notify` al último chat de cada número de la lista blanca; si WhatsApp no está, se reintenta.
  - **Pagos de cuotas**: `POST /areas/calendario/cuotas { tipo, concepto }` agenda los que faltan del plan (uno por mes desde la próxima; si no se sabe el total, solo la próxima), con aviso 3 días antes y sin repetir. En la PC, botón "📅 Agendar pagos" en cada plan de la tarjeta Cuotas.
  - **PC** (`#/area/calendario?mes=&dia=`): grilla del mes (lunes a domingo; doble clic agenda), el día elegido con sus cosas (editar, borrar, aviso, "pagada") y "Lo que viene" (60 días).
- **Migraciones**: la próxima libre es `008`. (Después: `008`–`010` las usan el resumen de la mañana, Tareas y Objetivos; la próxima libre es `011`.)

### Fase 5: Gimnasio
Diseño en `docs/superpowers/specs/2026-11-25-gimnasio-design.md` y plan en `docs/superpowers/plans/2026-12-01-gimnasio.md`.
- **Registros**: tres con prefijo `G` y un solo contador: ejercicio (`gimnasio_ejercicios` + una fila por serie en `gimnasio_series`), peso corporal (`gimnasio_pesos`) y foto de progreso (`gimnasio_progreso`; la foto va en `attachments`). Migración `003_gimnasio.sql`. Medidas: afuera por ahora.
- **Bot**:
  - `hice`/`ejercicio`: `hice press banca - 3x10 - 60` o `- 10/8/6 - 50/55/60`. Formato: ejercicio - series - peso - fecha - nota (la fecha antes que la nota, al revés que en Finanzas). El peso va para todas las series o uno por serie; sin peso, con el cuerpo.
  - `peso`/`me pesé`: `peso 80,5`.
  - `progreso`: solo como pie de una foto (`progreso perfil`); sin foto no crea nada y lo explica.
  - La forma vieja `3 - 10 - 60` da error de fecha y no guarda nada; debajo del error va la pista `💡 Si las series son iguales, van juntas: 3x10 (no 3 - 10).` Y `peso muerto - …` sin `hice` cae en `peso`, con la pista `💡 ¿Era un ejercicio? Empezá con *hice*…`. Las pistas salen de `errorHint` en la definición del comando (genérico: cualquier comando puede tener una).
- **Récords**: gana más peso; si empatan, más repeticiones; si siguen, la primera vez. Sin peso, más repeticiones. Al crear un ejercicio que supera el récord anterior (no al igualarlo, no la primera vez), el bot y la PC lo avisan (`🏆 ¡Récord en press banca! 60 kg × 6 (antes: 57,5 kg × 8)`, `textoNuevoRecord` en shared). Los nombres se unifican como las categorías.
- **Campos nuevos (shared)**: tipo `list` (números separados por `/`; al escribir, `3x10` = 10/10/10 y se mezcla `2x10/8`; viaja y se valida como texto canónico `"10/8/6"` con punto decimal; se muestra `3 × 10`). `unit` en `number`, `int` y `list` (`kg`: se muestra y se acepta al final de lo escrito). `requiresPhoto` en un comando.
- **Bot, genérico**: `RecordView.notice` se suma debajo de `✅ … guardado`. Una foto cuyo pie es un comando sin campos obligatorios (`progreso` solo) crea el registro.
- **Fotos en la PC, para todas las áreas** (`api/photoRoutes.ts`, con token):
  - `GET /registros/:code/fotos`.
  - `POST /registros/:code/fotos`: la foto tal cual en el cuerpo, con su `Content-Type`, sin `multipart` ni dependencias; hasta 15 MB (413 "La foto pasa de 15 MB").
  - `GET /fotos/:id`: con `ETag` = ruta del archivo y `no-cache`, porque SQLite puede reusar el id de la última foto borrada.
  - `DELETE /fotos/:id`.
  - Los tipos y el límite (`PHOTO_EXTENSIONS`, `MAX_PHOTO_BYTES`) están en shared: los usan el núcleo y la PC, que chequea el archivo antes de mandarlo (`photoProblem`, `desktop/src/core/photos.ts`). Así "+ Foto de progreso" no crea el registro si la foto no sirve (un HEIC del iPhone, un GIF).
  - El servidor ahora recibe `records`. `getAttachment`, `deleteAttachment` y `toFoto` (sin la ruta) están en `records/service.ts`.
- **PC**:
  - El cliente suma `getBlob` y `upload` (60 s).
  - Componentes base nuevos: `Photo` (pide la foto con el token y la muestra con una URL `blob:`; el token nunca va en la URL; recién la pide cuando está por verse, así una galería larga no baja todas), `RecordPhotos` (miniaturas, ver en grande, subir varias, borrar con confirmación; está en el editar de Finanzas y de Gimnasio) y `ConfirmDelete` (también lo usa Finanzas).
  - `Dialog` suma `size="lg"`, y Esc en un diálogo de adentro ya no cierra el de afuera.
  - `RecordForm` dibuja `list` y muestra la unidad (`Peso (kg)`).
- **Pantalla de Gimnasio** (`#/area/gimnasio?vista=ejercicios|peso|fotos&mes=&ejercicio=`):
  - Ejercicios: récords, evolución del ejercicio elegido (peso máximo por día, o repeticiones si es sin peso) e historial del mes agrupado por día. Si el elegido ya no existe (borrado, renombrado), el gráfico vuelve al del récord más reciente (`seleccion.ts`). Al editar un ejercicio a otro mes, salta a ese mes.
  - Peso: último, cambio desde el primero (de `GET /resumen-peso`: el primero y el último de todos, aunque la lista tenga límite), gráfico e historial.
  - Fotos: comparador por pose (de entrada, la primera y la última) y galería; "+ Foto de progreso" crea el registro y sube la foto.
  - Ejes Y con marcas redondas (`axis.ts`). Colores: `tokens.chart.strength` `#6250d6` y `bodyweight` `#eb6834`, validados como par.
- **Tests**: `createTestApp()` (`core/src/api/testing.ts`) arma la API entera con base en memoria, para tests de rutas.

### Fase 7: el núcleo en el celular y el respaldo diario
Guía para Ger: `docs/celular.md`. Scripts: `scripts/termux/`.
- **Android no deja leer las interfaces de red** (Android 11+, EACCES en `os.networkInterfaces()`). Fastify las lee al escuchar en `0.0.0.0`, dentro de un evento: el error no se puede atrapar y tiraba el núcleo apenas arrancaba (reproducido en la PC). `core/src/network.ts`: `lanAddresses()` devuelve las IPs o el error, y `protectNetworkInterfaces()` hace que `os.networkInterfaces()` devuelva `{}` si falla. `main.ts` lee las IPs antes de proteger, para avisar "la IP se ve en Ajustes → Wi-Fi o en Tailscale".
- **Termux** (12/2026): `nodejs` 26.x y `nodejs-lts` 24.x, las dos con `node:sqlite` (usan la libsqlite de Termux) y npm aparte. El instalador usa `nodejs-lts`, la misma versión mayor que la PC.
- **Instalación solo del núcleo**: `npm ci --omit=dev --omit=peer --workspace @ger/core`. `--omit=peer` saca `sharp` (en el lockfile, lo único marcado como peer son `sharp` y sus paquetes). Son 108 paquetes (48 MB), sin Electron, React, Vite ni Vitest. Baileys carga sin `sharp`.
- **Respaldo, núcleo** (`api/backupRoutes.ts`, con token):
  - `GET /backup/app.db`: copia consistente con `VACUUM INTO` (`db/snapshot.ts`; incluye lo que está en el WAL y no frena otras conexiones). Se arma en `data/tmp/`, no en el temporal del sistema: en Android `TMPDIR` puede faltar. El núcleo la vacía al arrancar.
  - `GET /backup`: `{ version, fotos: [{ archivo, bytes }] }`, todos los archivos de `data/media/` (`MediaStore.list()`). La PC pide primero la base y después la lista: así toda foto que nombra la base está en la lista.
  - `GET /backup/media/<archivo>`: rutas con letras, números, `.`, `_` y `-` separadas por `/`; nada de `..` ni `\`. Nunca sale `data/whatsapp/` ni `config.json`.
- **Respaldo, PC** (`desktop/electron/backup.ts`, en el proceso principal):
  - Carpeta: `Documentos/Ger Personal/backups/` (en la PC de Ger, Documentos está en OneDrive: también queda en la nube).
  - `AAAA-MM-DD/app.db` y `AAAA-MM-DD/respaldo.json`, que se escribe al final: si falta, ese día no terminó y se reintenta. Las fotos, en `backups/media/` para todos los días; se baja solo lo que falta o cambió de tamaño. **Sin hard links**: OneDrive no se lleva bien con ellos.
  - Se conservan los 30 respaldos terminados más nuevos. Los intentos viejos sin terminar se borran. Una foto se borra recién cuando ningún respaldo guardado la nombra. Si un `respaldo.json` no se puede leer, no se borra ninguna foto. Nunca se toca lo que no es una carpeta `AAAA-MM-DD` ni `media`.
  - Cuándo: 5 s después de abrir, y cada 15 minutos si falta el de hoy (núcleo apagado, sin red, o el programa abierto de un día para el otro). También al guardar Ajustes. Fecha de Argentina.
  - Ajustes → Respaldo diario (`screens/BackupSettings.tsx`): estado, último, copias, carpeta, "Abrir carpeta" y "Hacer respaldo ahora". En el navegador (`dev:web`) no está.
  - `@ger/shared` se empaqueta dentro del proceso principal (`externalizeDeps.exclude` en `electron.vite.config.ts`): es TypeScript sin compilar.
  - `GER_DESKTOP_DIR` cambia la carpeta de configuración y de respaldos, para probar.
- **Celular** (`scripts/termux/`, en bash; se llaman siempre con `bash`, así no dependen del permiso de ejecución en git):
  - `instalar.sh`: el comando que se pega (`curl … | bash`). Hace `pkg upgrade`, instala git y Node, clona en `~/gerpersonal` (o lo pone al día con `fetch` + `reset --hard`; los datos no están en git) y sigue con `nucleo.sh instalar`. Todo va dentro de `main`, así bash lo lee entero antes de empezar.
  - `nucleo.sh`: el comando `nucleo` (lo deja en `$PREFIX/bin/nucleo`): `estado`, `logs`, `arrancar`, `parar`, `reiniciar`, `actualizar`, `traer-datos`, `vincular`, `token`.
    - `actualizar` sigue con el script nuevo (`exec`) después de bajarlo.
    - `main "$@"; exit $?` en una línea, por si el archivo cambia mientras corre.
  - `supervisor.sh`: corre el núcleo como `npm run core` pero sin npm en el medio (ahorra memoria y la señal llega directo) y sin `--watch`. Si se cae, lo vuelve a prender: a los 10 s, y si se cae enseguida, cada vez más tarde, hasta 5 minutos. Registro en `~/gerpersonal/logs/nucleo.log`; pasados 5 MB, lo anterior queda en `nucleo.log.anterior`. Se lanza con `setsid nohup`, así cerrar Termux no lo apaga. `parar` le manda TERM a todo el grupo.
  - Termux:Boot: `~/.termux/boot/gerpersonal` (`termux-wake-lock` + `nucleo arrancar`).
  - `config.mjs`: revisa y cambia `config.json` con el `configSchema` y las funciones de teléfono del núcleo (no se duplican reglas). Al traer datos, `dataDir` queda en `data`.
- **Mudanza de datos**: con el núcleo de la PC apagado, un zip con `config.json` y `data/` **sin `whatsapp/`** (Ger no puede usar USB: lo pasa por Drive).
  - `nucleo traer-datos` busca en Descargas de Android y en `~/downloads` (donde guarda Termux lo que se comparte con él) el zip más nuevo que tenga un `app.db`, sin importar el nombre. Acepta zips de Windows con `\` en las rutas.
  - También sirve con un respaldo: `app.db` + `media/` (+ `config.json`).
  - Lo que había queda en `data-antes-<fecha>/` y `config-antes-<fecha>.json`. Si el zip no trae `whatsapp/`, se queda la sesión del celular.
  - El zip se borra de Descargas después de traerlo, porque tiene el token.
- **WhatsApp en el celular**: se vuelve a vincular con `nucleo vincular`, que pide el número del chip del bot (y el de Ger si falta), lo guarda en `bot.pairingNumber`, reinicia y muestra el código de 8 letras del registro. No se copia la sesión de la PC: no queda en la nube y no hay dos núcleos con la misma.
- **Tailscale**: la PC usa siempre la IP 100.x del celular (anda en casa y afuera, y no cambia). La IP local del Wi-Fi también sirve, pero puede cambiar. Conviene desactivar el vencimiento de la clave del celular en la consola de Tailscale (si no, a los 6 meses se desconecta).
- **Acceso directo del programa de PC** (`scripts/pc/`, `npm run acceso-directo`): así Ger lo abre sin consola.
  - Es `electron.exe` + la carpeta `packages/desktop`, con lo compilado en `out/`. Sin instalador: `electron-builder` es una dependencia grande y habría que reinstalar en cada actualización. Va en el Escritorio, en el menú Inicio y en el arranque de Windows (se saca desde el Administrador de tareas → Aplicaciones de arranque). Abrirlo dos veces enfoca la ventana que ya está (`requestSingleInstanceLock`).
  - **Se actualiza solo** (`electron/actualizar.ts`): al abrir, si algo del código (`src`, `electron`, `../shared/src`, configs) es más nuevo que la parte más vieja de `out/`, muestra "Actualizando el programa…", compila con `electron-vite build` usando el mismo Electron como Node (`ELECTRON_RUN_AS_NODE`, no depende del PATH) y se reabre con `--recien-compilado` (esa vez no revisa, así nunca entra en un bucle). El registro queda en `actualizacion.log`, junto a la configuración. Si la compilación falla, avisa y abre la versión anterior. En `dev:desktop` no revisa. No hace `npm install`: si una fase suma dependencias, hay que correrlo en la carpeta principal.
  - Lo crea Electron (`shell.writeShortcutLink`) con el id `ger.personal`, el mismo que `app.setAppUserModelId` en `electron/main.ts`: así la ventana se junta con el acceso directo en la barra de tareas. Por eso el script corre dos veces: con Node (baja Electron si falta) y con Electron.
  - En el script que corre Electron no puede haber `await` arriba de todo: Electron no se pone "listo" hasta que el archivo termina de cargar, y se cuelga.
  - Ícono: `packages/desktop/build/icono.ico`, el menú en chiquito (rectángulo del cuerpo y dos cuadros, colores del tema). Lo dibuja `scripts/pc/icono.mjs`, sin dependencias; se puede reemplazar por otro `.ico` con el mismo nombre.
  - Para probar sin tocar el Escritorio: `GER_ACCESO_DIRECTO_DIR=<carpeta>`.

### Tareas y Objetivos (09/12/2026)
Dos áreas que pidió Ger, fuera de las fases. Prefijos `A` (t**A**reas: la `T` es de Trabajo) y `O`; van 7.ª y 8.ª en el menú.
- **Resumen de la mañana, de todas las áreas**: ahora lo arma `scheduler.ts`, no Calendario. Cada `areas/<area>/avisos.ts` exporta `defineAvisos({ pendientes?, resumen? })`: `resumen(db, hoy, now)` da las líneas de esa área para hoy (vacío = nada). El resumen junta las partes en el orden de las áreas, separadas por un renglón en blanco, bajo `☀️ ¡Buen día! Hoy, <día> dd/mm:`; si ninguna tiene nada, no se manda. Una vez por día, desde las 07:00; lo enviado queda en `resumenes_enviados` (migración común `008_resumen_manana.sql`: pasa ahí lo de `calendario_resumenes` y la borra). Calendario da los eventos del día; Tareas, las que vencen hoy; Objetivos, los que tienen la fecha límite hoy (con cuánto llevan). **Gas y Sobre mí**: sumar su parte con `resumen` en su `avisos.ts` (tema de estudio, invitación al diario).
- **Bot, genérico**:
  - Un comando puede contestar sin crear un registro: su función en `records.ts` devuelve `{ answer }` (`CommandAnswer`), como las listas `tareas` y `objetivos`. `runCommand` (`records/service.ts`) corre cualquier comando; `createRecord` lo usa y exige que dé un registro.
  - `RecordView.action`: el verbo de la confirmación (`✅ 📝 A1 hecha: …`, `✅ 🎯 O2 + $ 50.000: …`). Sin él, `guardado`.
  - **Comandos sin campos** (`tareas`, `objetivos`): con la palabra sola se hacen (no muestran el formato); con algo después, error "Va sola, sin nada después" más su pista (`errorHint`: "Para anotar una, en singular…"). Como pie de foto no cuentan.
  - Un `NotFoundError` de un comando contesta `⚠️ No existe la tarea A9.` (antes era un error inesperado).
  - Una fecha `skippable` que parece fecha pero no existe (`31/02`) da error de fecha, en vez de irse a la nota.
  - `compareDeadlines` (con fecha primero, de la más vieja a la más nueva; después sin fecha; a igual fecha, por código) y `textoVence` (`venció el 05/12`, `vence hoy`, `vence mañana`, `vence el sábado 12/12` si falta menos de una semana) están en `shared/src/dates.ts`: los usan las dos áreas.
- **Tareas** (`A`): tabla `tareas` (migración `009`): qué, nota, fecha límite (opcional) y `hecha` (la fecha, o vacía = pendiente).
  - **Bot**: `tarea qué - fecha límite - nota`. La fecha se puede saltear (`tarea llamar a Juan - por el presupuesto` va a la nota) y es `future` (sin año, una fecha pasada es la del año que viene). `hecha A3` (o `hecho`) la marca con la fecha de hoy y dice cuántas quedan; si ya estaba, lo avisa. `tareas` (o `pendientes`) lista las pendientes (hasta 30), con ⚠️ en las vencidas. Volver a pendiente: `editar A3 hecha -`.
  - **API** (`/areas/tareas/`): `GET/POST /tareas` (`{ pendientes, hechas }`), `GET/PATCH/DELETE /tareas/:code`, `POST /tareas/:code/hecha` (con la fecha del núcleo). Volver a pendiente: `PATCH { hecha: null }`.
  - **PC**: anotar rápido (escribir y Enter) o "+ Con fecha o nota"; pendientes agrupadas en Vencidas (en rojo), Vencen hoy, Con fecha y Sin fecha, con un círculo para marcarla; las hechas aparte (15, y "Ver todas"), con el ✓ para deshacer. Editar tiene las fotos.
- **Objetivos** (`O`): tabla `objetivos` (migración `010`): tipo (`personal` o `plata`), qué, nota, fecha límite, meta y lo juntado (centavos, solo en los de plata: lo asegura un `CHECK`) y `cumplido` (la fecha).
  - **Bot**: `objetivo correr 10 km - 31/3` (personal); `ahorrar 500.000 - vacaciones - 31/3` (también `juntar` y `objetivo de plata`): primero cuánto y después para qué, como en `gasté`. `sumé 50.000 - O2` (también `sumar`, `ahorré`, `junté`): sin código va al único de plata en curso; si hay más de uno, pregunta a cuál. Al llegar a la meta pregunta "¿Lo marco como cumplido?" (pregunta de seguimiento: `sí`/`no`). `cumplí O1` (o `cumplido`). `objetivos` lista los en curso con cuánto llevan.
  - Un personal no lleva meta ni plata (si se mandan, es error); al pasar uno de plata a personal se borran.
  - **API** (`/areas/objetivos/`): `GET/POST /objetivos` (`{ enCurso, cumplidos }`), `GET/PATCH/DELETE /objetivos/:code`, `POST /objetivos/:code/sumar { monto }`, `POST /objetivos/:code/cumplido`. Volver a en curso: `PATCH { cumplido: null }`.
  - **PC**: totales (en curso, cumplidos y la plata juntada en los de plata en curso), "+ Objetivo personal" y "+ Objetivo de plata", tarjetas con la barra (verde al llegar a la meta, y ahí se destaca "✓ Cumplido"), "+ Sumar", y los cumplidos abajo con "Volver a en curso".
- **PC, genérico**: componente base `Meter` (barra de cuánto va de cuánto; la usan las Cuotas de Finanzas y Objetivos). Menú de 8 cuadros en dos filas de 4: el cuerpo ocupa un tercio del ancho (antes, dos quintos) y los cuadros tienen menos relleno; así se ve bien a 1280×820 y a 960 px. Íconos `tareas.svg` y `objetivos.svg`.
- **Migraciones**: la próxima libre es `011`. (Después: `011` la usa Trabajo; la próxima libre es `012`.)

### Trabajo (gasista): historial, clientes, herramientas y procedimientos (11/12/2026)
Lo pidió Ger: "herramientas (las que tengo y las que me faltan, para qué sirven); procedimientos (detalles y paso a paso); clientes (nombre, apellido, calle, trabajos, info adicional); historial (fecha, cliente, trabajo, fotos, videos y comentarios)". Estudio y Experiencia (lo de §5) quedan para después.
- **Registros**: cuatro tipos con prefijo `T` y un solo contador (como Gimnasio). Migración `011_trabajo.sql`: `trabajo_herramientas` (estado `tengo`/`falta`), `trabajo_procedimientos` (pasos: un paso por renglón, sin numerar), `trabajo_clientes` y `trabajo_historial` (con `cliente_id` → cliente, `ON DELETE SET NULL`: borrar un cliente deja sus trabajos en el historial, sin cliente). Campos en `shared/src/areas/trabajo/` (`historial.ts`, `clientes.ts`, `herramientas.ts`, `procedimientos.ts`).
- **El cliente de un trabajo se escribe**, en el bot y en la PC, como código (`T3`), como la PC lo muestra (`Juan Gómez (T3)`) o por nombre (`resolverCliente`): nombre y apellido, después apellido, después nombre, sin tildes ni mayúsculas. Si hay dos iguales, error con los dos códigos ("Escribí el código"). Si no hay ninguno, se anota un cliente nuevo (la primera palabra es el nombre y el resto, el apellido), dentro de la misma transacción y antes que el trabajo (por eso su código es el anterior), y se avisa: `👤 Cliente nuevo: T1 Juan Gómez. Para sumar la dirección: editar T1 dirección - Mitre 1234`. En la API, el trabajo trae `cliente` (la etiqueta) y `clienteCode`; la respuesta de guardar, `clienteNuevo`.
- **Bot**:
  - `trabajo` (o `hice un trabajo`: gana a `hice` de Gimnasio por ser la palabra clave más larga): `trabajo qué hiciste - fecha - cliente - comentarios`. La fecha se puede saltear (`skippable`), así `trabajo cambio de flexible - Gómez` es de hoy y lleva cliente.
  - `cliente nombre - apellido - dirección - teléfono - info`.
  - `herramienta nombre - para qué - nota` (la tiene) y `me falta …` (le falta). Un nombre ya anotado (sin tildes ni mayúsculas) es error: "ya está anotada como T6 (te falta). Si la conseguiste: conseguí T6".
  - `conseguí T6` (o `ya tengo`): también por el nombre o parte, entre las que faltan, si es una sola. Si ya la tenía, lo dice.
  - `procedimiento título - detalles`. El paso a paso se carga en la PC o con `editar T8 pasos - …` (un paso por renglón; si se pega una lista ya numerada o con viñetas, se limpia).
  - Listas: `trabajos` (los últimos 10; `trabajos gómez` busca en el trabajo, los comentarios y el cliente), `clientes [texto]`, `herramientas` (las que faltan con su uso, las que tiene en una línea) y `procedimientos [texto]`. Hasta 15 renglones por lista.
  - `ver` de un cliente suma sus trabajos (`RecordView.details`, genérico: renglones debajo de los campos).
- **Comandos de consulta** (genérico): `query: true` en un comando = una lista con filtro opcional. Con la palabra sola se hace (no muestra el formato), no cuenta como pie de foto, y el registro exige que todos sus campos sean opcionales.
- **Textos largos** (genérico, campos `text`): `multiline` (en la PC, un cuadro de varios renglones, `TextArea`; en los resúmenes, solo el principio) y `numbered: 'paso'` (un ítem por renglón; `ver` los numera y el resumen dice `5 pasos`), con `maxLength` propio (sin él, 2000). `formatFieldShort` da la versión corta (resúmenes y `editar`); `splitLines`, los renglones sin numeración ni viñetas.
- **Videos MP4, para todas las áreas** (Ger los pidió para el historial, pero van por el mismo camino que las fotos, en `attachments` y `data/media/`):
  - Tipos y límites en shared: `VIDEO_EXTENSIONS`, `MEDIA_EXTENSIONS` (fotos + videos), `MAX_VIDEO_BYTES` = 100 MB, `isVideo` y `mediaProblem`. `POST /registros/:code/fotos` acepta `video/mp4` (hasta 100 MB; las fotos siguen en 15 MB: cada tipo tiene su parser con su límite y la ruta no pone uno propio, porque el de la ruta pisaría a los dos).
  - Bot: un video con el código de pie o citando una confirmación se guarda igual que una foto. WhatsApp avisa el tamaño antes de bajarlo: si pasa de 100 MB no se baja (`videoFailed: 'too-big'`). `ver` manda los videos, y los textos dicen "fotos y videos" (`📎 1 foto y 1 video`).
  - PC: `RecordPhotos` (todas las áreas) sube y muestra fotos y videos: miniatura "▶ Video" (no se baja hasta abrirlo), `MediaViewer` con anterior/siguiente y `Video` (se baja con el token, como `Photo`; 15 minutos de plazo). `index.html` suma `media-src 'self' blob:` a la CSP: sin eso Chrome no reproduce la URL `blob:`. "+ Foto de progreso" de Gimnasio sigue aceptando solo fotos (`photoProblem`).
  - Respaldo y mudanza al celular: los videos son archivos de `data/media/` y viajan igual (`GET /backup` los lista y los sirve con su tipo). La PC le da 5 minutos a cada archivo: un video de 100 MB por Tailscale lento podría no llegar, y se reintenta a los 15 minutos.
- **PC** (`#/area/trabajo?vista=historial|clientes|herramientas|procedimientos&c=T3&p=T8`): Historial es la pestaña de entrada (lo que más se usa). Al crear un trabajo, el diálogo queda abierto como "Editar" para sumarle fotos y videos ahí mismo (necesitan el código). La ficha del cliente tiene sus trabajos y "+ Trabajo para Juan" (con el cliente ya puesto). En Procedimientos, el paso a paso se lee grande y numerado, y las herramientas que usa se marcan con ✓ si las tiene o "te falta" si están en la lista de faltantes. Las búsquedas de la pantalla son en la PC, sin tildes ni mayúsculas.
- **Migraciones**: la próxima libre es `012`.

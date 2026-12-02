# Gimnasio (fase 5, primera mitad): diseño

Acordado con Ger el 25/11/2026. Rama `fase-5-gimnasio`.

## Para qué

Ger quiere anotar el gimnasio desde el celular, en el momento y en una línea, y en la PC ver cómo progresa: récords por ejercicio, evolución del peso corporal y fotos de progreso comparadas una al lado de la otra. Es la segunda área completa después de Finanzas, y copia su patrón (§10 y "Fase 2" de CLAUDE.md) y la integración con el bot de la fase 3a.

## Objetivos

- Tres registros con código `G` (un solo contador para los tres):
  - **Ejercicio**: nombre, series (repeticiones de cada una), peso, fecha y nota.
  - **Peso corporal**: peso, fecha y nota.
  - **Foto de progreso**: pose, fecha y nota, más la foto adjunta.
- Comandos del bot, probados con `createTestBot()`.
- En la PC, pantalla con:
  - formularios generados desde los campos;
  - historial;
  - tabla de récords;
  - gráfico por ejercicio;
  - gráfico de peso corporal;
  - comparador de fotos.
- **Fotos en la PC para todas las áreas**: listar, ver, subir y borrar fotos de cualquier registro, con el token.

## Fuera de alcance

- **Medidas** (cintura, brazo…): Ger no las quiere por ahora. Si algún día se suman, son otro registro del área.
- Rutinas, planes de entrenamiento y temporizadores.
- La conexión real con WhatsApp (fase 3b).

## Qué no puede pasar

- Que la PC muestre o guarde las fotos sin el token, o que el token quede en una URL.
- Agregar dependencias para las fotos. Tienen que andar en Termux.
- Duplicar lógica: el bot y la API llaman a las mismas funciones del servicio.

## Cómo se escribe (acordado con Ger)

| Registro | Palabras clave | Ejemplos |
|---|---|---|
| Ejercicio | `hice`, `ejercicio` | `hice press banca - 3x10 - 60` · `hice press banca - 10/8/6 - 50/55/60` · `hice press banca - 10/8/6 - 60` · `hice press banca - 3x10 - 50/55/60` · `hice dominadas - 3x8` · `hice peso muerto - 5 - 140` |
| Peso corporal | `peso`, `me pesé` | `peso 80,5` |
| Foto de progreso | `progreso` | una foto con el pie `progreso` o `progreso perfil` |

Formato del ejercicio: `hice ejercicio - series - peso - fecha - nota`.

- **Series**: `3x10` son 3 series de 10; `10/8/6` es una serie por número; `5` es una serie de 5. También valen `3 x 10`, `3X10` y `3×10`, y se pueden mezclar: `2x10/8` = 10/10/8.
- **Peso** (opcional): en kg. Un valor vale para todas las series (`60`) y una lista da uno por serie (`50/55/60`). Si no va, es con el peso del cuerpo. Acepta decimales con coma (`62,5`) y `kg` al final.
- **Fecha** (opcional, si no va: hoy) y **nota** (opcional). *Decisión mía:* la fecha va antes que la nota, al revés que en Finanzas, porque en el gimnasio es más común cargar algo de ayer que escribir una nota.

## Récords (acordado)

- El récord de un ejercicio es la serie con más peso; si empatan, la de más repeticiones, y si siguen empatadas, la primera vez que se hizo.
- En un ejercicio que nunca tuvo peso, el récord es la serie con más repeticiones.
- Cuando un ejercicio nuevo supera el récord anterior, el bot lo dice en la confirmación. La primera vez que se anota un ejercicio no cuenta como récord.

```
✅ 🏋️ G14 guardado: Press banca · 10/8/6 · 50/55/60 kg · 25/11
🏆 ¡Récord en press banca! 60 kg × 6 (antes: 57,5 kg × 8)
```

## Enfoques considerados para las series

1. **Elegido:** un tipo de campo genérico nuevo, "lista de números", y en la base una fila por serie. Lo que se escribe, la validación, el formato del bot y el formulario salen de la definición, como siempre. Los récords y gráficos son consultas SQL directas.
2. Guardar el texto `10/8/6` en una sola columna y calcular todo en JS. Descartado: cada récord o gráfico tendría que leer y desarmar todos los textos.
3. Un registro por serie, cada una con su código G. Descartado: `10/8/6` daría tres códigos, y `ver`, `editar`, `borrar` y las fotos dejarían de tener sentido.

## Diseño

### Shared

- **Tipo de campo `list`** en `area.ts`: lista de números separados por `/`.
  - Opciones: `integer`, `min` y `max` (por elemento) y `maxItems`.
  - El valor viaja y se valida como texto canónico (`"10/8/6"`, `"62.5/65"`), así `FieldValue` sigue siendo `string | number | null`.
  - `parseFieldValue` entiende `3x10`, `2x10/8`, comas decimales y espacios.
  - `formatFieldValue` muestra `3 × 10` si todos son iguales y `10/8/6` si no, con coma decimal.
  - `toInputText` devuelve `3x10` o `10/8/6`.
- **`unit` opcional** en los campos `number`, `int` y `list` (`'kg'`):
  - se muestra después del valor (`80,5 kg`);
  - al escribir, se acepta al final (`80,5 kg`, `60kg`);
  - va en la ayuda del formato.
- **`requiresPhoto` opcional** en un comando: el comando solo sirve como pie de una foto (`progreso`). `commandHelp` suma la línea `📷 Va como pie de una foto.`
- **`shared/src/areas/gimnasio/`**:
  - `registros.ts`: `CAMPOS_EJERCICIO`, `CAMPOS_PESO`, `CAMPOS_PROGRESO`, `POSES`, y los tipos y respuestas de la API.
  - `definition.ts`: los tres comandos.
- **Campos**:
  - **Ejercicio**:
    - `ejercicio` (texto, obligatorio);
    - `series` (lista de enteros, de 1 a 999, hasta 20 series, obligatorio);
    - `peso` (lista de números, en kg, de 0,5 a 1000, opcional);
    - `fecha` (hoy);
    - `nota`.
  - **Peso corporal**: `peso` (número, en kg, de 20 a 400, obligatorio), `fecha` (hoy) y `nota`.
  - **Foto de progreso**: `pose` (`frente`, `perfil` o `espalda`; si no va: `frente`), `fecha` (hoy) y `nota`.

### Núcleo

- **Migración `003_gimnasio.sql`** (es el próximo número libre):
  - `gimnasio_ejercicios(id, code, ejercicio, fecha, nota, created_at, updated_at)`;
  - `gimnasio_series(ejercicio_id → ON DELETE CASCADE, numero, repeticiones, peso NULL)`;
  - `gimnasio_pesos(id, code, peso, fecha, nota, …)`;
  - `gimnasio_progreso(id, code, pose, fecha, nota, …)`.
  - Todas `STRICT`, con `CHECK` como en Finanzas, e índices por fecha y por ejercicio.
- **`service.ts`**:
  - `create/find/get/list/update/delete` para cada uno de los tres registros.
  - `listEjercicioNombres`, para las sugerencias.
  - `getRecords`: récord de cada ejercicio.
  - `getEvolucion(ejercicio)`: por día, el peso máximo (con sus repeticiones), el volumen (repeticiones × peso) y el total de repeticiones.
  - El último peso y la diferencia los calcula la pantalla con la lista de pesos.
  - Los nombres de los ejercicios se unifican como las categorías (`Press Banca` = `press banca`).
  - Regla entre campos: el peso tiene un valor o uno por serie. Si no, `ValidationError({ peso: 'tiene que ser uno para todas las series o uno por serie (3)' })`.
  - Crear un ejercicio devuelve también si superó el récord anterior, y cuál era ese récord.
- **`routes.ts`** en `/areas/gimnasio/`:
  - `GET/POST /ejercicios` (filtros `desde`, `hasta`, `ejercicio`, `limit`) y `GET/PATCH/DELETE /ejercicios/:code`;
  - lo mismo para `/pesos` y `/progreso` (la lista de progreso trae las fotos de cada uno);
  - `GET /nombres`, `GET /records` y `GET /evolucion?ejercicio=`.
  - Al borrar se borran también las fotos (`removeWithAttachments`).
- **`records.ts`**:
  - `find` busca el código en las tres tablas;
  - cada registro da sus propios campos;
  - los comandos son `ejercicio`, `peso` y `progreso`.
- **Bot**:
  - `RecordView.notice?: string` se agrega al final de `✅ … guardado` (para el récord).
  - Una foto cuyo pie es un comando sin campos obligatorios (`progreso` solo) crea el registro.
  - Un comando con `requiresPhoto` mandado sin foto no crea nada: responde que va como pie de una foto, junto con el formato.
- **Fotos para todas las áreas**:
  - **Rutas genéricas, con token**:
    - `GET /registros/:code/fotos` → `{ fotos }`;
    - `POST /registros/:code/fotos` → la foto en el cuerpo, con `Content-Type: image/jpeg|png|webp`, hasta 15 MB. Se lee con `addContentTypeParser` de Fastify, sin `multipart`. Responde 201 `{ foto }`;
    - `GET /fotos/:id` → el archivo, con su tipo;
    - `DELETE /fotos/:id` → 204.
  - **Servicio**: usan `attachPhoto` y `listAttachments`, y suman `getAttachment` y `deleteAttachment` en `records/service.ts`.
  - **Servidor**: ahora recibe `records` (el `RecordsRegistry`).

### PC

- **Cliente**: `getBlob(path)` y `upload(path, file)`.
- **Componentes base**:
  - `Photo`: pide la foto con el token, la muestra con una URL `blob:` y la libera al desmontarse. La política de seguridad (CSP) ya permite `blob:`.
  - `RecordPhotos`: las fotos de un registro, con subir (`<input type="file">`) y borrar. Se suma a los diálogos de edición de Finanzas y de Gimnasio.
- **Pantalla de Gimnasio**, con tres pestañas (`?vista=ejercicios|peso|fotos`):
  - **Ejercicios**:
    - tabla de récords;
    - gráfico del ejercicio elegido: peso máximo por día, o repeticiones si no tiene peso;
    - historial agrupado por día;
    - "+ Ejercicio".
  - **Peso**:
    - el último peso y la diferencia;
    - un gráfico de línea;
    - el historial;
    - "+ Peso".
  - **Fotos**:
    - el comparador: elegís la pose y dos fechas, y se ven las dos fotos una al lado de la otra. De entrada muestra la primera y la última de esa pose;
    - la galería de fotos de progreso;
    - "+ Foto de progreso": formulario y archivo, que crea el registro y después sube la foto.
- **Colores**: van en `tokens.chart`. Cada gráfico tiene una sola serie y la paleta se valida con la skill de dataviz.

## Pruebas

- `npm test` y `npm run typecheck` en verde. Tests nuevos para:
  - el tipo `list` y `unit`;
  - el servicio y las rutas de Gimnasio;
  - las rutas de fotos;
  - el bot: comandos, récord, `progreso` con foto y sin foto;
  - el cliente de la PC.
- `conversacion-ejemplo.md` suma Gimnasio y se acepta con `-u`.
- Prueba en el navegador contra un núcleo de prueba:
  - `GER_CONFIG` en una carpeta temporal y otro puerto;
  - datos de ejemplo cargados por la API, con fotos;
  - sin tocar `data/` ni el `config.json` reales.

## Decisiones menores (mías, para revisar)

- **Peso en un ejercicio**: va en todas las series o en ninguna. No se pueden mezclar series con lastre y series sin lastre en un mismo registro.
- **Aviso de récord**: solo al crear el ejercicio, y solo si supera el récord anterior; empatarlo no cuenta. Editar un ejercicio no avisa nada.
- **Foto que usa el comparador**: la primera foto de cada registro de progreso. Un registro de progreso sin foto (por ejemplo, si falló la subida desde la PC) aparece en la galería con un aviso, pero no en el comparador.
- **`requiresPhoto` es solo para el bot**: desde la PC se crea el registro y después se sube la foto.

## Queda a criterio de quien construye

- Nombres internos, la forma exacta de las respuestas de la API y el diseño visual dentro del tema.
- Si el historial de ejercicios se ve por mes (como Finanzas) o como lista de los últimos días.

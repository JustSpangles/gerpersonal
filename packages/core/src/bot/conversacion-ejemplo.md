# Conversación de ejemplo con el bot

Son las respuestas **reales** del bot. Este archivo lo arma `conversation.test.ts` mandándole cada mensaje
al bot, sin WhatsApp de por medio. Si cambia alguna respuesta, el test falla; para aceptar el cambio:
`npx vitest run -u`.

La charla es el jueves 19/11/2026 desde las 13:30 (un minuto entre mensaje y mensaje) y la base arranca vacía.
En WhatsApp, `*así*` se ve en **negrita** y `_así_` en _cursiva_.

## Qué sabe hacer

**Ger:** `ayuda`

```
📋 *Comandos*

💰 *Finanzas*
• *gasté* (gasto, pagué): anotar un gasto
• *cobré* (ingreso): anotar un ingreso

🏋️ *Gimnasio*
• *hice* (ejercicio): anotar un ejercicio
• *peso* (me pesé): anotar tu peso
• *progreso*: guardar una foto de progreso

🔥 *Trabajo (gasista)*
• *trabajo* (hice un trabajo): anotar un trabajo que hiciste
• *trabajos*: ver los últimos trabajos (o buscar: trabajos Gómez)
• *cliente*: anotar un cliente
• *clientes*: buscar un cliente (dirección, teléfono y trabajos)
• *herramienta*: anotar una herramienta que tenés
• *me falta*: anotar una herramienta que te falta
• *conseguí* (ya tengo): pasar una herramienta que te faltaba a las que tenés
• *herramientas*: ver las herramientas (primero las que te faltan)
• *procedimiento*: anotar un procedimiento (el paso a paso, mejor desde la PC)
• *procedimientos*: ver los procedimientos (o buscar: procedimientos calefactor)

📅 *Calendario*
• *agendar* (agendá): agendar algo

📝 *Tareas*
• *tarea*: anotar una tarea
• *hecha* (hecho): marcar una tarea como hecha
• *tareas* (pendientes): ver las tareas pendientes

🎯 *Objetivos*
• *objetivo*: anotar un objetivo personal
• *ahorrar* (juntar, objetivo de plata): anotar un objetivo de plata
• *sumé* (sumar, ahorré, junté): sumar plata a un objetivo
• *cumplí* (cumplido): marcar un objetivo como cumplido
• *objetivos*: ver los objetivos en curso

🔧 *Con cualquier registro*
• *ver* F14: muestra el registro con sus fotos y videos
• *editar* F14 monto - 1.500: corrige un campo
• *borrar* F14: lo borra (te pido que confirmes)
• 📷 Una foto o un video con el código de pie (F14), o respondiendo a uno de mis mensajes, queda guardado en ese registro

Mandame solo la palabra clave (ej.: *gasté*) y te explico el formato.
_Más adelante: Salud, Alimentación y Sobre mí._
```

## Anotar gastos e ingresos

**Ger:** `gasté`

```
💰 *Anotar un gasto*
gasté monto - concepto - nota - fecha
• Monto: en pesos. Ej.: 1.500 o 1500,50
• Concepto: ej.: supermercado, nafta, sueldo. Si es una cuota: mercado crédito cuota 2 de 12
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: gasté 1.500 - comida - almuerzo con Juan - ayer
_También sirve: gasto, pagué_
```

**Ger:** `gasté 1.500 - comida - almuerzo con Juan - ayer`

```
✅ 💰 F1 guardado: Gasto · $ 1.500 · comida · almuerzo con Juan · 18/11
```

**Ger:** `Cobré 350.000 - sueldo`

```
✅ 💰 F2 guardado: Ingreso · $ 350.000 · sueldo · 19/11
```

**Ger:** `pagué 12.000,50 - Luz - - 15/11`

```
✅ 💰 F3 guardado: Gasto · $ 12.000,50 · Luz · 15/11
```

## Cuando algo está mal

**Ger:** `gasté mil - comida`

```
⚠️ Monto: no es un monto válido (ej.: 1.500 o 1500,50)

💰 *Anotar un gasto*
gasté monto - concepto - nota - fecha
• Monto: en pesos. Ej.: 1.500 o 1500,50
• Concepto: ej.: supermercado, nafta, sueldo. Si es una cuota: mercado crédito cuota 2 de 12
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: gasté 1.500 - comida - almuerzo con Juan - ayer
_También sirve: gasto, pagué_
```

**Ger:** `gasté 2500`

```
⚠️ Falta: concepto

💰 *Anotar un gasto*
gasté monto - concepto - nota - fecha
• Monto: en pesos. Ej.: 1.500 o 1500,50
• Concepto: ej.: supermercado, nafta, sueldo. Si es una cuota: mercado crédito cuota 2 de 12
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: gasté 1.500 - comida - almuerzo con Juan - ayer
_También sirve: gasto, pagué_
```

**Ger:** `gaste 800 - café - - el lunes`

```
⚠️ Fecha: no es una fecha válida (ej.: 16/11, ayer o 2026-11-16)

💰 *Anotar un gasto*
gasté monto - concepto - nota - fecha
• Monto: en pesos. Ej.: 1.500 o 1500,50
• Concepto: ej.: supermercado, nafta, sueldo. Si es una cuota: mercado crédito cuota 2 de 12
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: gasté 1.500 - comida - almuerzo con Juan - ayer
_También sirve: gasto, pagué_
```

## Fotos

**Ger:** 📷 _foto_ respondiendo a «✅ 💰 F1 guardado: Gasto · $ 1.500 · com…»

```
📎 Foto guardada en F1.
```

**Ger:** 📷 _foto_ con el pie `F3`

```
📎 Foto guardada en F3.
```

**Ger:** 📷 _foto_ con el pie `gasté 8.900 - super - compra semanal`

```
✅ 💰 F4 guardado: Gasto · $ 8.900 · super · compra semanal · 19/11
📎 Foto guardada en F4.
```

**Ger:** 📷 _foto_

```
📷 ¿De qué registro es la foto? No la guardé: mandala de nuevo con el código de pie (ej.: F14) o respondiendo a mi mensaje de ese registro.
```

## Ver, corregir y borrar

**Ger:** `ver F1`

```
💰 *F1* · Finanzas
Tipo: Gasto
Monto: $ 1.500
Concepto: comida
Nota: almuerzo con Juan
Fecha: 18/11
Cuota: —
📎 1 foto
_Para corregir: editar F1 campo - valor_
```
```
📷 [foto 2026-11/F1_2026-11-19_13-38.jpg] F1
```

**Ger:** `editar F1 monto - 1.800`

```
✏️ 💰 F1 corregido · Monto: $ 1.500 → $ 1.800
Gasto · $ 1.800 · comida · almuerzo con Juan · 18/11
```

**Ger:** `editar F3 nota - factura de octubre`

```
✏️ 💰 F3 corregido · Nota: — → factura de octubre
Gasto · $ 12.000,50 · Luz · factura de octubre · 15/11
```

**Ger:** `editar F1 color - rojo`

```
⚠️ F1 no tiene el campo «color». Tiene: tipo, monto, concepto, nota, fecha y cuota.
Formato: editar F1 campo - valor
```

**Ger:** `borrar F2`

```
🗑️ 💰 ¿Borro F2? Ingreso · $ 350.000 · sueldo · 19/11
Respondé *sí* para borrarlo. Cualquier otra cosa lo cancela.
```

**Ger:** `sí`

```
🗑️ F2 borrado.
```

**Ger:** `borrar F4`

```
🗑️ 💰 ¿Borro F4? Gasto · $ 8.900 · super · compra semanal · 19/11 · con 1 foto
Respondé *sí* para borrarlo. Cualquier otra cosa lo cancela.
```

**Ger:** `gasté 300 - café`

```
👌 No borré F4.
```
```
✅ 💰 F5 guardado: Gasto · $ 300 · café · 19/11
```

**Ger:** `ver F2`

```
⚠️ No existe el registro F2.
```

## La fecha en el lugar de la nota, y las cuotas

**Ger:** `gasté 1.200 - kiosco - ayer`

```
✅ 💰 F6 guardado: Gasto · $ 1.200 · kiosco · 18/11
```

**Ger:** `gasté 25.000 - mercado crédito cuota 1 de 3`

```
✅ 💰 F7 guardado: Gasto · $ 25.000 · mercado crédito · 19/11 · cuota 1 de 3
💳 Mercado crédito: cuota 1 de 3 · faltan 2 ($ 50.000)
```

**Ger:** `gasté 25.000 - Mercado Credito cuota 2`

```
✅ 💰 F8 guardado: Gasto · $ 25.000 · mercado crédito · 19/11 · cuota 2 de 3
💳 Mercado crédito: cuota 2 de 3 · faltan 1 ($ 25.000)
```

**Ger:** `gasté 25.000 - mercado crédito cuota 3 - última!`

```
✅ 💰 F9 guardado: Gasto · $ 25.000 · mercado crédito · última! · 19/11 · cuota 3 de 3
💳 Mercado crédito: ¡última cuota! Terminaste de pagarlo 🎉
```

**Ger:** `gasté 40.000 - celular cuota 4`

```
✅ 💰 F10 guardado: Gasto · $ 40.000 · celular · 19/11 · cuota 4
💳 Celular: cuota 4. ¿De cuántas cuotas es? Decímelo así: editar F10 cuota - 4 de 12
```

**Ger:** `editar F10 cuota - 4 de 12`

```
✏️ 💰 F10 corregido · Cuota: 4 → 4 de 12
Gasto · $ 40.000 · celular · 19/11 · cuota 4 de 12
```

**Ger:** `ver F8`

```
💰 *F8* · Finanzas
Tipo: Gasto
Monto: $ 25.000
Concepto: mercado crédito
Nota: —
Fecha: 19/11
Cuota: 2 de 3
_Para corregir: editar F8 campo - valor_
```

**Ger:** `gasté 100 - cuota 2`

```
⚠️ Concepto: falta el concepto antes de «cuota»: por ejemplo, mercado crédito cuota 2

💰 *Anotar un gasto*
gasté monto - concepto - nota - fecha
• Monto: en pesos. Ej.: 1.500 o 1500,50
• Concepto: ej.: supermercado, nafta, sueldo. Si es una cuota: mercado crédito cuota 2 de 12
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: gasté 1.500 - comida - almuerzo con Juan - ayer
_También sirve: gasto, pagué_
```

## Gimnasio

**Ger:** `hice`

```
🏋️ *Anotar un ejercicio*
hice ejercicio - series - peso - dificultad - nota - fecha
• Ejercicio: ej.: press banca, sentadilla
• Series: 3x10 (3 series de 10) o 10/8/6 (una por serie)
• Peso: opcional. En kg: uno para todas (60) o uno por serie (50/55/60). Sin peso: con el cuerpo
• Dificultad: opcional. Cómo lo sentiste, del 1 al 10 (10 = lo más difícil). Si es sin peso, dejá el peso vacío: hice dominadas - 3x8 - - 7
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: hice press banca - 10/8/6 - 50/55/60
_También sirve: ejercicio_
```

**Ger:** `hice press banca - 3x10 - 60`

```
✅ 🏋️ G1 guardado: press banca · 3 × 10 · 60 kg · 19/11
```

**Ger:** `hice press banca - 10/8/6 - 60/62,5/65`

```
✅ 🏋️ G2 guardado: press banca · 10/8/6 · 60/62,5/65 kg · 19/11
🏆 ¡Récord en press banca! 65 kg × 6 (antes: 60 kg × 10)
```

**Ger:** `hice dominadas - 3x8`

```
✅ 🏋️ G3 guardado: dominadas · 3 × 8 · 19/11
```

**Ger:** `hice sentadilla - 3 - 10 - 80`

```
⚠️ Dificultad: tiene que ser 10 o menos
💡 Si las series son iguales, van juntas: 3x10 (no 3 - 10).

🏋️ *Anotar un ejercicio*
hice ejercicio - series - peso - dificultad - nota - fecha
• Ejercicio: ej.: press banca, sentadilla
• Series: 3x10 (3 series de 10) o 10/8/6 (una por serie)
• Peso: opcional. En kg: uno para todas (60) o uno por serie (50/55/60). Sin peso: con el cuerpo
• Dificultad: opcional. Cómo lo sentiste, del 1 al 10 (10 = lo más difícil). Si es sin peso, dejá el peso vacío: hice dominadas - 3x8 - - 7
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
Ejemplo: hice press banca - 10/8/6 - 50/55/60
_También sirve: ejercicio_
```

**Ger:** `peso 80,5`

```
✅ 🏋️ G4 guardado: 80,5 kg · 19/11
```

**Ger:** `progreso perfil`

```
📷 *progreso* va como pie de una foto: mandá la foto con ese texto.

🏋️ *Guardar una foto de progreso*
progreso pose - nota - fecha
• Pose: opcional (si no va: frente). Frente, perfil o espalda
• Nota: opcional. Si ponés una fecha, va como fecha
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
📷 Va como pie de una foto.
Ejemplo: progreso perfil
```

**Ger:** 📷 _foto_ con el pie `progreso perfil`

```
✅ 🏋️ G5 guardado: Perfil · 19/11
📎 Foto guardada en G5.
```

**Ger:** `ver G2`

```
🏋️ *G2* · Gimnasio
Ejercicio: press banca
Series: 10/8/6
Peso: 60/62,5/65 kg
Dificultad: —
Nota: —
Fecha: 19/11
_Para corregir: editar G2 campo - valor_
```

**Ger:** `hice sentadilla - 3x8 - 80 - 9 - la última no salió - ayer`

```
✅ 🏋️ G6 guardado: sentadilla · 3 × 8 · 80 kg · 9 · la última no salió · 18/11
```

**Ger:** `hice dominadas - 3x8 - - 7`

```
✅ 🏋️ G7 guardado: dominadas · 3 × 8 · 7 · 19/11
```

## Calendario

**Ger:** `agendar`

```
📅 *Agendar algo*
agendar fecha - hora - qué - mensaje
• Fecha: ej.: 19/12 o mañana
• Hora: opcional. Ej.: 21:30. Si no va, es para todo el día
• Qué: ej.: cenar con papá
• Mensaje: opcional. Lo que querés que te diga el bot cuando te lo recuerde
Ejemplo: agendar 19/12 - 21:30 - cenar con papá - acordate de comprar papas
_También sirve: agendá_
```

**Ger:** `agendar - 19/12 - 21:30 - cenar con papá - acordate de comprar papas`

```
✅ 📅 E1 guardado: 19/12 · 21:30 · cenar con papá · acordate de comprar papas

🔔 ¿Te lo recuerdo con *3* o *7* días de anticipación? Respondé 3, 7 o no.
_Con 7 te aviso a los 7 y a los 3 días._
```

**Ger:** `7`

```
🔔 E1: te aviso 7 y 3 días antes.
```

**Ger:** `agendar 24/12 - comprar regalos`

```
✅ 📅 E2 guardado: 24/12 · comprar regalos

🔔 ¿Te lo recuerdo con *3* o *7* días de anticipación? Respondé 3, 7 o no.
_Con 7 te aviso a los 7 y a los 3 días._
```

**Ger:** `no`

```
👌 E2: sin aviso.
```

**Ger:** `agendar 31/12 - 23:00 - brindis`

```
✅ 📅 E3 guardado: 31/12 · 23:00 · brindis

🔔 ¿Te lo recuerdo con *3* o *7* días de anticipación? Respondé 3, 7 o no.
_Con 7 te aviso a los 7 y a los 3 días._
```

**Ger:** `gasté 500 - kiosco`

```
✅ 💰 F11 guardado: Gasto · $ 500 · kiosco · 19/11
```

**Ger:** `ver E1`

```
📅 *E1* · Calendario
Fecha: 19/12
Hora: 21:30
Qué: cenar con papá
Mensaje: acordate de comprar papas
Aviso: 7 y 3 días antes
_Para corregir: editar E1 campo - valor_
```

## Tareas

**Ger:** `tarea`

```
📝 *Anotar una tarea*
tarea qué - fecha límite - nota
• Qué: ej.: comprar cables
• Fecha límite: opcional. Ej.: 20/12 o mañana
• Nota: opcional
Ejemplo: tarea comprar cables - 20/12
```

**Ger:** `tarea comprar cables - 20/12`

```
✅ 📝 A1 guardado: comprar cables · fecha límite 20/12
```

**Ger:** `tarea llamar al plomero - mañana - por la pérdida del baño`

```
✅ 📝 A2 guardado: llamar al plomero · fecha límite 20/11 · por la pérdida del baño
```

**Ger:** `tarea ordenar el taller`

```
✅ 📝 A3 guardado: ordenar el taller
```

**Ger:** `tarea pagar el gas - 15/11/26`

```
✅ 📝 A4 guardado: pagar el gas · fecha límite 15/11
```

**Ger:** `tareas`

```
📝 *Tareas pendientes* (4)
• A4 pagar el gas · ⚠️ venció el 15/11
• A2 llamar al plomero · vence mañana
• A1 comprar cables · vence el 20/12
• A3 ordenar el taller
_Cuando hagas una: hecha A4_
```

**Ger:** `hecha A1`

```
✅ 📝 A1 hecha: comprar cables · fecha límite 20/12
📝 Te quedan 3 pendientes (1 vencida). Para verlas: tareas
```

**Ger:** `hecha A1`

```
✅ 📝 A1 ya estaba hecha: comprar cables · fecha límite 20/12 · hecha 19/11
```

**Ger:** `tareas de la casa`

```
⚠️ Va sola, sin nada después
💡 Para anotar una, en singular: tarea comprar pan

📝 *Ver las tareas pendientes*
tareas
Ejemplo: tareas
_También sirve: pendientes_
```

## Objetivos

**Ger:** `objetivo correr 10 km - 31/3`

```
✅ 🎯 O1 guardado: Personal · correr 10 km · fecha límite 31/03
```

**Ger:** `ahorrar 500.000 - vacaciones en Bariloche - 31/1`

```
✅ 🎯 O2 guardado: De plata · vacaciones en Bariloche · meta $ 500.000 · fecha límite 31/01
💡 Cuando juntes algo: sumé 50.000 - O2
```

**Ger:** `sumé 150.000`

```
✅ 🎯 O2 + $ 150.000: vacaciones en Bariloche
🎯 $ 150.000 de $ 500.000 (30 %) · faltan $ 350.000
```

**Ger:** `ahorrar 2.000.000 - auto`

```
✅ 🎯 O3 guardado: De plata · auto · meta $ 2.000.000
💡 Cuando juntes algo: sumé 50.000 - O3
```

**Ger:** `sumé 50.000`

```
⚠️ Objetivo: tenés más de uno de plata en curso (O2 vacaciones en Bariloche, O3 auto): decime a cuál

🎯 *Sumar plata a un objetivo*
sumé monto - objetivo
• Monto: cuánto sumás. Ej.: 50.000
• Objetivo: opcional. El código del objetivo, ej.: O2. Si tenés uno solo de plata en curso, no hace falta
Ejemplo: sumé 50.000 - O2
_También sirve: sumar, ahorré, junté_
```

**Ger:** `ahorré 350.000 - O2`

```
✅ 🎯 O2 + $ 350.000: vacaciones en Bariloche
🎯 $ 500.000 de $ 500.000 (100 %) · ¡llegaste a la meta!

🏁 ¿Lo marco como cumplido? Respondé *sí* o *no*.
```

**Ger:** `sí`

```
🎉 O2: ¡objetivo cumplido!
```

**Ger:** `cumplí O1`

```
✅ 🎯 O1 cumplido: correr 10 km
🎉 ¡Bien ahí! Te queda 1 en curso.
```

**Ger:** `objetivos`

```
🎯 *Objetivos en curso* (1)
• O3 auto · $ 0 de $ 2.000.000 (0 %)
_Cuando cumplas uno: cumplí O3_
```

## Trabajo (gasista)

**Ger:** `trabajo`

```
🔥 *Anotar un trabajo que hiciste*
trabajo qué hiciste - fecha - cliente - comentarios
• Qué hiciste: ej.: cambio de flexible de la cocina
• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11
• Cliente: opcional. Nombre, apellido o código (T3). Si no está, se anota como cliente nuevo
• Comentarios: opcional
Ejemplo: trabajo cambio de flexible - Gómez - pérdida en la cocina
_También sirve: hice un trabajo_
```

**Ger:** `hice un trabajo cambio de flexible - Juan Gómez - pérdida en la cocina`

```
✅ 🔥 T2 guardado: cambio de flexible · 19/11 · Juan Gómez (T1) · pérdida en la cocina
👤 Cliente nuevo: T1 Juan Gómez. Para sumar la dirección: editar T1 dirección - Mitre 1234
```

**Ger:** 🎬 _video_ respondiendo a «✅ 🔥 T2 guardado: cambio de flexible · …»

```
📎 Video guardado en T2.
```

**Ger:** 📷 _foto_ con el pie `T2`

```
📎 Foto guardada en T2 (ya tiene 1 foto y 1 video).
```

**Ger:** `cliente Ana - Pérez - Mitre 1234 - 11 5555-1234 - tiene el calefón en el lavadero`

```
✅ 🔥 T3 guardado: Ana · Pérez · Mitre 1234 · 11 5555-1234 · tiene el calefón en el lavadero
```

**Ger:** `trabajo instalación de calefactor - ayer - Pérez - quedó andando`

```
✅ 🔥 T4 guardado: instalación de calefactor · 18/11 · Ana Pérez (T3) · quedó andando
```

**Ger:** `trabajo revisión anual - Gómez`

```
✅ 🔥 T5 guardado: revisión anual · 19/11 · Juan Gómez (T1)
```

**Ger:** `trabajos`

```
🔥 *Trabajos* (3)
• T5 19/11 · revisión anual · Juan Gómez
• T2 19/11 · cambio de flexible · Juan Gómez · 📎2
• T4 18/11 · instalación de calefactor · Ana Pérez
_Para ver uno con sus fotos: ver T5_
```

**Ger:** `clientes gómez`

```
🔥 *Clientes con «gómez»* (1)
• T1 Juan Gómez · 2 trabajos (el último, 19/11)
_Para ver uno con sus trabajos: ver T1_
```

**Ger:** `ver T1`

```
🔥 *T1* · Trabajo (gasista)
Nombre: Juan
Apellido: Gómez
Dirección: —
Teléfono: —
Info adicional: —
🔧 Trabajos (2):
• T5 19/11 · revisión anual
• T2 19/11 · cambio de flexible · 📎2
_Para corregir: editar T1 campo - valor_
```

**Ger:** `ver T2`

```
🔥 *T2* · Trabajo (gasista)
Qué hiciste: cambio de flexible
Fecha: 19/11
Cliente: Juan Gómez (T1)
Comentarios: pérdida en la cocina
📎 1 foto y 1 video
_Para corregir: editar T2 campo - valor_
```
```
🎬 [video 2026-11/T2_2026-11-19_14-38.mp4] T2 · video 1 de 2
```
```
📷 [foto 2026-11/T2_2026-11-19_14-39.jpg] T2 · foto 2 de 2
```

**Ger:** `me falta detector de fugas - buscar pérdidas`

```
✅ 🔥 T6 guardado: detector de fugas · Me falta · buscar pérdidas
```

**Ger:** `herramienta llave Stillson - cañerías y uniones`

```
✅ 🔥 T7 guardado: llave Stillson · La tengo · cañerías y uniones
```

**Ger:** `herramienta Detector de Fugas`

```
⚠️ Nombre: ya está anotada como T6 (te falta). Si la conseguiste: conseguí T6

🔥 *Anotar una herramienta que tenés*
herramienta nombre - para qué - nota
• Nombre: ej.: llave Stillson 14"
• Para qué: opcional. Para qué tareas sirve
• Nota: opcional. Marca, medida, dónde comprarla, precio…
Ejemplo: herramienta llave Stillson - cañerías y uniones
```

**Ger:** `herramientas`

```
🔥 *Herramientas*
*Te faltan* (1):
• T6 detector de fugas · buscar pérdidas
*Tenés* (1): llave Stillson
_Cuando consigas una: conseguí T6_
```

**Ger:** `conseguí detector`

```
✅ 🔥 T6 conseguida: detector de fugas · La tengo · buscar pérdidas
🎉 ¡Ya no te falta ninguna!
```

**Ger:** `procedimiento purgar un calefactor - con el piloto apagado`

```
✅ 🔥 T8 guardado: purgar un calefactor · con el piloto apagado
```

**Ger:** `editar T8 pasos - 1. cerrar la llave de paso
2. sacar el frente
3. purgar hasta que salga gas`

```
✏️ 🔥 T8 corregido · Pasos: — → 3 pasos
purgar un calefactor · con el piloto apagado · 3 pasos
```

**Ger:** `ver T8`

```
🔥 *T8* · Trabajo (gasista)
Título: purgar un calefactor
Detalles: con el piloto apagado
Pasos:
1. cerrar la llave de paso
2. sacar el frente
3. purgar hasta que salga gas
Herramientas: —
_Para corregir: editar T8 campo - valor_
```

**Ger:** `procedimientos`

```
🔥 *Procedimientos* (1)
• T8 purgar un calefactor · 3 pasos
_Para verlo entero: ver T8_
```

## Otras cosas

**Ger:** `hola!`

```
🤔 No entendí «hola!». Escribí *ayuda* para ver los comandos.
```

**Ger:** 🎤 _audio_

```
🤔 Por ahora entiendo texto, fotos y videos. Escribí *ayuda* para ver los comandos.
```

**Otro número:** `ayuda`

_(no hay respuesta: ese número no está en la lista blanca)_

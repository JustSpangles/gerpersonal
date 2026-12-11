import {
  createCommandMatcher,
  fieldLabel,
  formatFieldShort,
  formatFieldSummary,
  formatFieldValue,
  isNullable,
  isVideo,
  MAX_VIDEO_BYTES,
  splitFields,
  writtenFields,
  type AreaRegistry,
  type FieldDefinition,
} from '@ger/shared';
import type { RecordView } from '../records/areaRecords.ts';
import type { FoundRecord } from '../records/service.ts';

/**
 * Todos los textos del bot, en un solo lugar para poder cambiarlos fácil.
 * Formato de WhatsApp: *negrita* y _cursiva_. Cortos, con el emoji del área
 * y siempre con el código del registro en la primera línea (así, si Ger
 * responde a un mensaje con una foto, se sabe a qué registro va).
 *
 * Los formatos de los comandos de las áreas NO están acá: salen de la
 * definición de cada comando (`commandHelp` en shared).
 */

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Para repetir lo que escribió Ger sin llenar la pantalla. */
const short = (text: string) => {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > 30 ? `${oneLine.slice(0, 29)}…` : oneLine;
};

const joinAnd = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;

const photos = (count: number) => (count === 1 ? '1 foto' : `${count} fotos`);
const videos = (count: number) => (count === 1 ? '1 video' : `${count} videos`);

/** Fotos y videos de un registro: `2 fotos y 1 video`, `1 foto`, `3 videos`. Vacío si no tiene. */
export function attachmentsText(attachments: readonly { mime: string }[]): string {
  const videoCount = attachments.filter((attachment) => isVideo(attachment.mime)).length;
  const photoCount = attachments.length - videoCount;
  return joinAnd([...(photoCount > 0 ? [photos(photoCount)] : []), ...(videoCount > 0 ? [videos(videoCount)] : [])]);
}

/** Cómo se nombra lo que llegó: una foto o un video. */
export type MediaKind = 'foto' | 'video';
const KINDS = {
  foto: { icon: '📷', the: 'la foto', it: 'la', saved: 'Foto guardada', send: 'mandala' },
  video: { icon: '🎬', the: 'el video', it: 'lo', saved: 'Video guardado', send: 'mandalo' },
} as const;

const fieldNames = (record: RecordView) => joinAnd(record.fields.map((field) => fieldLabel(field).toLowerCase()));

/** Los valores del registro en una línea: `Gasto · $ 1.500 · Comida · 18/11`. */
export function summary(record: RecordView): string {
  return record.fields
    .map((field) => formatFieldSummary(field, record.values[field.key]))
    .filter((text) => text !== '')
    .join(' · ');
}

// --- Ayuda y formatos de los comandos globales ---------------------------------

/** Ejemplos para los comandos globales, sacados del primer comando de un área: `F14`, `monto`, `1.500`. */
export interface Examples {
  code: string;
  field: string;
  value: string;
  /** Un campo que se puede vaciar (para el ejemplo de `editar`), si hay. */
  optionalField?: string;
}

export function examplesFrom(areas: AreaRegistry): Examples {
  const area = areas.all.find((a) => a.commands.length > 0);
  const command = area?.commands[0];
  if (!area || !command) return { code: `${areas.all[0]?.prefix ?? 'F'}14`, field: 'campo', value: 'valor' };

  const fields = writtenFields(command);
  const args = createCommandMatcher(areas)(command.example)?.args ?? '';
  const optional = fields.find(isNullable);
  return {
    code: `${area.prefix}14`,
    field: fieldLabel(fields[0]!).toLowerCase(),
    value: splitFields(args)[0] || 'valor',
    ...(optional ? { optionalField: fieldLabel(optional).toLowerCase() } : {}),
  };
}

export function help(areas: AreaRegistry, ex: Examples): string {
  const active = areas.all.filter((area) => area.commands.length > 0);
  const soon = areas.all.filter((area) => area.commands.length === 0);
  const firstKeyword = active[0]?.commands[0]?.keywords[0];

  const areaBlocks = active.map((area) =>
    [
      `${area.emoji} *${area.name}*`,
      ...area.commands.map((command) => {
        const [main, ...others] = command.keywords;
        return `• *${main}*${others.length > 0 ? ` (${others.join(', ')})` : ''}: ${lowerFirst(command.description)}`;
      }),
    ].join('\n'),
  );

  return [
    '📋 *Comandos*',
    ...areaBlocks,
    [
      '🔧 *Con cualquier registro*',
      `• *ver* ${ex.code}: muestra el registro con sus fotos y videos`,
      `• *editar* ${ex.code} ${ex.field} - ${ex.value}: corrige un campo`,
      `• *borrar* ${ex.code}: lo borra (te pido que confirmes)`,
      `• 📷 Una foto o un video con el código de pie (${ex.code}), o respondiendo a uno de mis mensajes, queda guardado en ese registro`,
    ].join('\n'),
    [
      ...(firstKeyword ? [`Mandame solo la palabra clave (ej.: *${firstKeyword}*) y te explico el formato.`] : []),
      ...(soon.length > 0 ? [`_Más adelante: ${joinAnd(soon.map((area) => area.name))}._`] : []),
    ].join('\n'),
  ]
    .filter((block) => block !== '')
    .join('\n\n');
}

export const verHelp = (ex: Examples) => ['🔎 *Ver un registro*', 'ver código', `Ejemplo: ver ${ex.code}`].join('\n');

export const editarHelp = (ex: Examples) =>
  [
    '✏️ *Corregir un campo*',
    'editar código campo - valor',
    `Ejemplo: editar ${ex.code} ${ex.field} - ${ex.value}`,
    ...(ex.optionalField ? [`_Para vaciar un campo opcional, sin valor: editar ${ex.code} ${ex.optionalField} -_`] : []),
  ].join('\n');

export const borrarHelp = (ex: Examples) =>
  ['🗑️ *Borrar un registro*', 'borrar código', `Ejemplo: borrar ${ex.code}`, '_Antes de borrar te pido que confirmes con *sí*._'].join('\n');

// --- Registros -----------------------------------------------------------------

export const saved = ({ area, record }: FoundRecord) =>
  `✅ ${area.emoji} ${record.code} ${record.action ?? 'guardado'}: ${summary(record)}${record.notice ? `
${record.notice}` : ''}`;

export function recordDetail({ area, record }: FoundRecord, attachments: readonly { mime: string }[]): string {
  // Un texto de varios renglones (el paso a paso) empieza en el renglón de abajo.
  const line = (field: FieldDefinition) => {
    const value = formatFieldValue(field, record.values[field.key]) || '—';
    return `${fieldLabel(field)}:${value.includes('\n') ? '\n' : ' '}${value}`;
  };
  return [
    `${area.emoji} *${record.code}* · ${area.name}`,
    ...record.fields.map(line),
    ...(record.details ?? []),
    ...(attachments.length > 0 ? [`📎 ${attachmentsText(attachments)}`] : []),
    `_Para corregir: editar ${record.code} campo - valor_`,
  ].join('\n');
}

export const photoCaption = (code: string, index: number, total: number, kind: MediaKind = 'foto') =>
  total === 1 ? code : `${code} · ${kind} ${index} de ${total}`;

export function edited({ area, record }: FoundRecord, field: FieldDefinition, before: unknown): string {
  const show = (value: unknown) => formatFieldShort(field, value) || '—';
  return [
    `✏️ ${area.emoji} ${record.code} corregido · ${fieldLabel(field)}: ${show(before)} → ${show(record.values[field.key])}`,
    summary(record),
  ].join('\n');
}

export const editWhichField = (record: RecordView) =>
  [`✏️ ¿Qué campo de ${record.code}? Tiene: ${fieldNames(record)}.`, `Formato: editar ${record.code} campo - valor`].join('\n');

export const unknownField = (record: RecordView, name: string) =>
  [`⚠️ ${record.code} no tiene el campo «${short(name)}». Tiene: ${fieldNames(record)}.`, `Formato: editar ${record.code} campo - valor`].join(
    '\n',
  );

export const editFormat = (record: RecordView, field: FieldDefinition) =>
  `Formato: editar ${record.code} ${fieldLabel(field).toLowerCase()} - valor`;

export function confirmDelete({ area, record }: FoundRecord, attachments: readonly { mime: string }[]): string {
  return [
    `🗑️ ${area.emoji} ¿Borro ${record.code}? ${summary(record)}${attachments.length > 0 ? ` · con ${attachmentsText(attachments)}` : ''}`,
    'Respondé *sí* para borrarlo. Cualquier otra cosa lo cancela.',
  ].join('\n');
}

export function deleted(code: string, attachments: readonly { mime: string }[]): string {
  if (attachments.length === 0) return `🗑️ ${code} borrado.`;
  if (attachments.length === 1) return `🗑️ ${code} borrado, con su ${isVideo(attachments[0]!.mime) ? 'video' : 'foto'}.`;
  // `con sus 3 fotos`, pero `con 1 foto y 1 video`.
  const mixed = new Set(attachments.map((attachment) => isVideo(attachment.mime))).size > 1;
  return `🗑️ ${code} borrado, con ${mixed ? '' : 'sus '}${attachmentsText(attachments)}.`;
}

export const deleteCancelled = (code: string) => `👌 No borré ${code}.`;

export const deleteExpired = (code: string) =>
  `⌛ Pasó mucho tiempo y no borré ${code}. Si querés borrarlo, mandá *borrar ${code}* de nuevo.`;

export const nothingToConfirm = '🤔 No tenía nada para confirmar.';

export const notFound = (code: string) => `⚠️ No existe el registro ${code}.`;

/** El mensaje de un servicio que no encontró lo que le pidieron (`No existe la tarea A9`). */
export const notFoundError = (error: Error) => `⚠️ ${error.message}.`;

export const notACode = (text: string, ex: Examples) =>
  `⚠️ «${short(text)}» no es un código. Los códigos son una letra y un número, como ${ex.code}.`;

/** Errores por campo (`_` = del mensaje entero). Los que faltan van juntos en una línea. */
export function invalidFields(errors: Record<string, string>, fields: readonly FieldDefinition[]): string {
  const labels = new Map(fields.map((field) => [field.key, fieldLabel(field)]));
  const label = (key: string) => labels.get(key) ?? key;
  const entries = Object.entries(errors);

  const missing = entries.filter(([key, message]) => key !== '_' && message === 'falta').map(([key]) => label(key).toLowerCase());
  const lines = entries
    .filter(([key, message]) => key === '_' || message !== 'falta')
    .map(([key, message]) => (key === '_' ? `⚠️ ${upperFirst(message)}` : `⚠️ ${label(key)}: ${message}`));
  return [...(missing.length > 0 ? [`⚠️ Falta: ${joinAnd(missing)}`] : []), ...lines].join('\n');
}

// --- Fotos y videos ---------------------------------------------------------------

/** Se guardó una foto o un video; `attachments`: todo lo que tiene ahora el registro. */
export function photoSaved(code: string, kind: MediaKind, attachments: readonly { mime: string }[]): string {
  const saved = `📎 ${KINDS[kind].saved} en ${code}`;
  if (attachments.length <= 1) return `${saved}.`;
  // Con solo fotos, alcanza con cuántas.
  const total = attachments.some((attachment) => isVideo(attachment.mime)) ? attachmentsText(attachments) : String(attachments.length);
  return `${saved} (ya tiene ${total}).`;
}

export const photoWhere = (ex: Examples, kind: MediaKind = 'foto') => {
  const k = KINDS[kind];
  return `${k.icon} ¿De qué registro es ${k.the}? No ${k.it} guardé: ${k.send} de nuevo con el código de pie (ej.: ${ex.code}) o respondiendo a mi mensaje de ese registro.`;
};

export const photoNotSaved = (code: string, kind: MediaKind = 'foto') =>
  `⚠️ No existe el registro ${code}, así que no guardé ${KINDS[kind].the}.`;

export const photoType = '⚠️ Solo guardo fotos (JPG, PNG o WebP) y videos MP4.';

/** Una foto o un video que no se puede guardar por su tamaño (`mediaProblem`: `El video pasa de 100 MB.`). */
export const mediaTooBig = (problem: string, kind: MediaKind) =>
  `⚠️ ${problem} No ${KINDS[kind].it} guardé.`;

/** Un comando que solo sirve como pie de una foto (`progreso`) llegó sin foto. */
export const needsPhoto = (keyword: string) => `📷 *${keyword}* va como pie de una foto: mandá la foto con ese texto.`;

/** Pista de un comando, debajo de sus errores. */
export const hint = (text: string) => `💡 ${text}`;

export const photoAfterError = (kind: MediaKind = 'foto') => {
  const k = KINDS[kind];
  return `${k.icon} ${k.the.charAt(0).toUpperCase()}${k.the.slice(1)} no ${k.it} guardé: ${k.send} de nuevo cuando esté bien el registro.`;
};

export const photoDownloadFailed = '⚠️ No pude bajar la foto de WhatsApp. Mandala de nuevo.';

export const videoDownloadFailed = '⚠️ No pude bajar el video de WhatsApp. Mandalo de nuevo.';

/** Un video de WhatsApp que pasa del límite: ni se baja. */
export const videoTooBig = mediaTooBig(`El video pasa de ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`, 'video');

// --- Otros ---------------------------------------------------------------------

export const notUnderstood = (text: string) => `🤔 No entendí «${short(text)}». Escribí *ayuda* para ver los comandos.`;

export const onlyTextAndPhotos = '🤔 Por ahora entiendo texto, fotos y videos. Escribí *ayuda* para ver los comandos.';

export const unexpectedError = '⚠️ Algo falló de mi lado y no pude hacerlo. Probá de nuevo en un rato.';

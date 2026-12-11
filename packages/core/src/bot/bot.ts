import {
  commandHelp,
  createCommandMatcher,
  createKeywordIndex,
  fieldLabel,
  isRequired,
  isVideo,
  MEDIA_EXTENSIONS,
  normalizeText,
  parseCommandArgs,
  parseFieldValue,
  splitFields,
  writtenFields,
  type AreaRegistry,
  type CommandMatch,
  type FieldDefinition,
} from '@ger/shared';
import type { Db } from '../db/database.ts';
import type { FollowUp, RecordsRegistry, RecordView } from '../records/areaRecords.ts';
import { NotFoundError, ValidationError } from '../records/errors.ts';
import type { MediaStore } from '../records/media.ts';
import {
  attachPhoto,
  deleteRecord,
  findRecord,
  listAttachments,
  normalizeCode,
  photoProblem,
  runCommand as runAreaCommand,
  updateRecord,
  type FoundRecord,
  type RecordsContext,
} from '../records/service.ts';
import * as msg from './messages.ts';
import { normalizePhone } from './phone.ts';
import type { Bot, IncomingFile, IncomingMessage, OutgoingMessage } from './types.ts';

/**
 * El bot sin WhatsApp: mensaje entrante → respuestas. Es una capa fina:
 * interpreta el texto y llama a los servicios (los de cada área a través de
 * la capa genérica de registros). No sabe nada de Baileys; la fase 3b lo
 * conecta con `runBot` (transport.ts).
 *
 * Lo único que recuerda entre mensajes es el `borrar` que espera un `sí`
 * (en memoria: si el núcleo se reinicia, se pierde y hay que pedirlo de nuevo).
 */

export interface BotDeps {
  db: Db;
  areas: AreaRegistry;
  records: RecordsRegistry;
  media: MediaStore;
  /** Lista blanca (`bot.allowedNumbers` de config.json). Al resto no le responde. */
  allowedNumbers: readonly string[];
  /** Reloj (para los tests). */
  now?: () => Date;
  /** Errores inesperados. El bot igual le contesta a Ger que algo falló. */
  onError?: (error: unknown, message: IncomingMessage) => void;
  /** Cuánto espera el `sí` de un `borrar`. Por defecto, 5 minutos. */
  confirmTimeoutMs?: number;
  /** Cuánto espera la respuesta a una pregunta de seguimiento (el aviso de `agendar`). Por defecto, 30 minutos. */
  questionTimeoutMs?: number;
}

const CONFIRM_TIMEOUT_MS = 5 * 60 * 1000;
const QUESTION_TIMEOUT_MS = 30 * 60 * 1000;

type GlobalCommand = 'ayuda' | 'ver' | 'editar' | 'borrar';

const text = (body: string): OutgoingMessage => ({ type: 'text', text: body });

/** Trae una foto o un video (o uno que no se pudo bajar): no es una respuesta escrita. */
const hasMedia = (message: IncomingMessage) => Boolean(message.photo || message.photoFailed || message.video || message.videoFailed);

/** `sí`, `Si!`, `SÍ.` → `si`; `no`, `No.` → `no`; cualquier otra cosa → `null`. */
function yesOrNo(message: IncomingMessage): 'si' | 'no' | null {
  if (hasMedia(message)) return null;
  const word = normalizeText(message.text).replace(/[.!¡]+/g, '');
  return word === 'si' || word === 'no' ? word : null;
}

/**
 * El código de registro de un mensaje del bot: está en la primera línea
 * (`✅ 💰 F14 guardado: …`). Sirve para las fotos que responden a ese mensaje.
 */
export function codeInBotMessage(body: string): string | null {
  const firstLine = body.split('\n')[0] ?? '';
  const match = /(?<![\p{L}\d])([A-Z]\d+)(?![\p{L}\d])/u.exec(firstLine);
  return match ? normalizeCode(match[1]!) : null;
}

function findField(record: RecordView, name: string): FieldDefinition | undefined {
  const wanted = normalizeText(name);
  return record.fields.find((field) => normalizeText(fieldLabel(field)) === wanted || normalizeText(field.key) === wanted);
}

export function createBot(deps: BotDeps): Bot {
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.confirmTimeoutMs ?? CONFIRM_TIMEOUT_MS;
  const ctx: RecordsContext = { db: deps.db, records: deps.records, media: deps.media };
  const allowed = new Set(deps.allowedNumbers.map(normalizePhone));
  const matchCommand = createCommandMatcher(deps.areas);
  const matchGlobal = createKeywordIndex<GlobalCommand>([
    ['ayuda', 'ayuda'],
    ['ver', 'ver'],
    ['editar', 'editar'],
    ['borrar', 'borrar'],
  ]);
  const ex = msg.examplesFrom(deps.areas);
  /** `borrar` que espera el `sí`, por número. */
  const pending = new Map<string, { code: string; until: number }>();
  /** Pregunta de seguimiento que espera respuesta, por número (ver `FollowUp`). */
  const questions = new Map<string, { code: string; followUp: FollowUp; until: number }>();
  const questionTimeoutMs = deps.questionTimeoutMs ?? QUESTION_TIMEOUT_MS;

  // --- Comandos de las áreas ---------------------------------------------------

  /**
   * Hace un comando de un área. `created` es el registro que creó o marcó
   * (`hecha A3`); un comando que solo contesta (`tareas`) no tiene.
   * @param withPhoto viene como pie de una foto: así un comando sin campos
   * obligatorios (`progreso`) se crea aunque no tenga nada más escrito.
   */
  function runCommand(match: CommandMatch, withPhoto = false): { reply: string; created?: FoundRecord; followUp?: FollowUp } {
    const format = commandHelp(match.area, match.command, match.keyword);
    // Solo la palabra clave: el formato. Salvo un comando sin campos (`tareas`) o una consulta (`clientes`), que se hacen así.
    if (match.args === '' && !withPhoto && !match.command.query && writtenFields(match.command).length > 0) return { reply: format };
    if (match.command.requiresPhoto && !withPhoto) return { reply: `${msg.needsPhoto(match.keyword)}\n\n${format}` };

    // Los errores, la pista del comando (si tiene) y el formato entero.
    const problem = (errors: Record<string, string>) =>
      [
        msg.invalidFields(errors, match.command.fields),
        ...(match.command.errorHint ? [msg.hint(match.command.errorHint)] : []),
        '',
        format,
      ].join('\n');

    const at = now();
    const parsed = parseCommandArgs(match.command, match.args, at);
    if (!parsed.ok) return { reply: problem(parsed.errors) };
    try {
      const outcome = runAreaCommand(ctx, match.area.id, match.command.id, parsed.values, at);
      if ('answer' in outcome) return { reply: outcome.answer };
      const followUp = outcome.record.followUp;
      if (!followUp) return { reply: msg.saved(outcome), created: outcome };
      return { reply: `${msg.saved(outcome)}\n\n${followUp.question}`, created: outcome, followUp };
    } catch (error) {
      if (error instanceof ValidationError) return { reply: problem(error.fields) };
      // Un comando que marca un registro que no existe (`hecha A9`).
      if (error instanceof NotFoundError) return { reply: msg.notFoundError(error) };
      throw error;
    }
  }

  // --- Comandos globales -------------------------------------------------------

  function ver(rest: string): OutgoingMessage[] {
    if (rest === '') return [text(msg.verHelp(ex))];
    const code = normalizeCode(rest);
    if (!code) return [text(msg.notACode(rest, ex))];
    const found = findRecord(ctx, code);
    if (!found) return [text(msg.notFound(code))];

    const attachments = listAttachments(deps.db, code);
    return [
      text(msg.recordDetail(found, attachments)),
      ...attachments.map((attachment, i): OutgoingMessage => {
        const kind = isVideo(attachment.mime) ? 'video' : 'photo';
        return {
          type: kind,
          path: deps.media.resolve(attachment.filePath),
          mime: attachment.mime,
          caption: msg.photoCaption(code, i + 1, attachments.length, kind === 'video' ? 'video' : 'foto'),
        };
      }),
    ];
  }

  function editar(rest: string): string {
    if (rest === '') return msg.editarHelp(ex);
    const [, codeText = '', after = ''] = /^(\S+)\s*(.*)$/s.exec(rest) ?? [];
    const code = normalizeCode(codeText);
    if (!code) return `${msg.notACode(codeText, ex)}\n\n${msg.editarHelp(ex)}`;
    const found = findRecord(ctx, code);
    if (!found) return msg.notFound(code);
    const { record } = found;
    if (after.trim() === '') return msg.editWhichField(record);

    // `campo - valor`; sin guion se acepta `campo valor` (la primera palabra es el campo).
    const parts = splitFields(after);
    const [, firstWord = '', restWords = ''] = /^(\S+)\s*(.*)$/s.exec(after.trim()) ?? [];
    const name = parts.length > 1 ? parts[0]! : firstWord;
    const value = parts.length > 1 ? parts.slice(1).join(' - ') : restWords.trim() || undefined;

    const field = findField(record, name);
    if (!field) return msg.unknownField(record, name);
    const problem = (errors: Record<string, string>) => `${msg.invalidFields(errors, record.fields)}\n${msg.editFormat(record, field)}`;
    if (value === undefined) return problem({ [field.key]: 'falta' });

    const at = now();
    const parsed = parseFieldValue(field, value, at);
    if (!parsed.ok) return problem({ [field.key]: parsed.error });
    try {
      return msg.edited(updateRecord(ctx, code, { [field.key]: parsed.value }, at), field, record.values[field.key]);
    } catch (error) {
      if (error instanceof ValidationError) return problem(error.fields);
      if (error instanceof NotFoundError) return msg.notFound(code);
      throw error;
    }
  }

  function borrar(from: string, rest: string): string {
    if (rest === '') return msg.borrarHelp(ex);
    const code = normalizeCode(rest);
    if (!code) return msg.notACode(rest, ex);
    const found = findRecord(ctx, code);
    if (!found) return msg.notFound(code);

    pending.set(from, { code, until: now().getTime() + timeoutMs });
    return msg.confirmDelete(found, listAttachments(deps.db, code));
  }

  function confirmDelete(code: string): string {
    try {
      return msg.deleted(code, deleteRecord(ctx, code).attachments);
    } catch (error) {
      if (error instanceof NotFoundError) return msg.notFound(code);
      throw error;
    }
  }

  // --- Fotos y videos ------------------------------------------------------------

  function attach(code: string, file: IncomingFile, kind: msg.MediaKind): string {
    try {
      attachPhoto(ctx, code, file, now());
    } catch (error) {
      if (error instanceof NotFoundError) return msg.photoNotSaved(code, kind);
      throw error;
    }
    return msg.photoSaved(code, kind, listAttachments(deps.db, code));
  }

  /**
   * Una foto (o un video) va al registro del código escrito de pie; si el pie
   * es un comando, se crea el registro y queda en él; si no, al registro del
   * mensaje del bot que se está respondiendo.
   */
  function handleMedia(message: IncomingMessage, file: IncomingFile, kind: msg.MediaKind): string {
    const problem = photoProblem(file);
    // Un tipo que se guarda pero pesa de más, o un tipo que no se guarda (un GIF).
    if (problem) return Object.hasOwn(MEDIA_EXTENSIONS, file.mime) ? msg.mediaTooBig(problem, kind) : msg.photoType;
    const caption = message.text.trim();

    const code = normalizeCode(caption);
    if (code) return attach(code, file, kind);

    // Un comando que pide campos, solo (`gasté`), no alcanza para crear nada. Uno sin campos (`tareas`) o una consulta no crean nada.
    const command = matchCommand(caption);
    const fields = command ? writtenFields(command.command) : [];
    if (command && !command.command.query && fields.length > 0 && (command.args !== '' || !fields.some(isRequired))) {
      const result = runCommand(command, true);
      if (!result.created) return `${result.reply}\n\n${msg.photoAfterError(kind)}`;
      return `${result.reply}\n${attach(result.created.record.code, file, kind)}`;
    }

    const quoted = message.quoted?.fromBot ? codeInBotMessage(message.quoted.text) : null;
    if (quoted) return attach(quoted, file, kind);
    return msg.photoWhere(ex, kind);
  }

  // --- Entrada -----------------------------------------------------------------

  function process(from: string, message: IncomingMessage): OutgoingMessage[] {
    if (message.photoFailed) return [text(msg.photoDownloadFailed)];
    if (message.videoFailed === 'download') return [text(msg.videoDownloadFailed)];
    if (message.videoFailed === 'too-big') return [text(msg.videoTooBig)];
    if (message.photo) return [text(handleMedia(message, message.photo, 'foto'))];
    if (message.video) return [text(handleMedia(message, message.video, 'video'))];

    const body = message.text.trim();
    if (body === '') return [text(msg.onlyTextAndPhotos)];

    const global = matchGlobal(body);
    switch (global?.value) {
      case 'ayuda':
        return [text(msg.help(deps.areas, ex))];
      case 'ver':
        return ver(global.rest);
      case 'editar':
        return [text(editar(global.rest))];
      case 'borrar':
        return [text(borrar(from, global.rest))];
    }

    const command = matchCommand(body);
    if (command) {
      const result = runCommand(command);
      if (result.created && result.followUp) {
        questions.set(from, { code: result.created.record.code, followUp: result.followUp, until: now().getTime() + questionTimeoutMs });
      }
      return [text(result.reply)];
    }
    return [text(msg.notUnderstood(body))];
  }

  /** La respuesta a una pregunta de seguimiento, o `null` si lo que escribieron no es una de las respuestas. */
  function answerQuestion(waiting: { code: string; followUp: FollowUp }, message: IncomingMessage): string | null {
    if (hasMedia(message)) return null;
    const said = normalizeText(message.text).replace(/[.!¡?¿]+/g, '').trim();
    const answer = waiting.followUp.answers.find((a) => a.words.some((word) => normalizeText(word) === said));
    if (!answer) return null;
    try {
      updateRecord(ctx, waiting.code, answer.patch, now());
    } catch (error) {
      if (error instanceof NotFoundError) return msg.notFound(waiting.code);
      throw error;
    }
    return `${answer.emoji} ${waiting.code}: ${answer.reply}`;
  }

  function route(from: string, message: IncomingMessage): OutgoingMessage[] {
    // Una pregunta de seguimiento: si contestan una de las respuestas, se completa el registro.
    // Cualquier otra cosa la deja como estaba y se procesa como un mensaje más.
    const question = questions.get(from);
    questions.delete(from);
    if (question && now().getTime() <= question.until) {
      const reply = answerQuestion(question, message);
      if (reply) return [text(reply)];
    }

    const answer = yesOrNo(message);
    const waiting = pending.get(from);
    pending.delete(from);

    if (waiting && now().getTime() <= waiting.until) {
      if (answer === 'si') return [text(confirmDelete(waiting.code))];
      // Cualquier otra cosa cancela. Si es otro comando, además se hace.
      const cancelled = text(msg.deleteCancelled(waiting.code));
      return answer === 'no' ? [cancelled] : [cancelled, ...process(from, message)];
    }
    if (waiting && answer === 'si') return [text(msg.deleteExpired(waiting.code))];
    if (answer) return [text(msg.nothingToConfirm)];
    return process(from, message);
  }

  return {
    async handle(message) {
      const from = normalizePhone(message.from);
      if (!allowed.has(from)) return [];
      try {
        return route(from, message);
      } catch (error) {
        deps.onError?.(error, message);
        return [text(msg.unexpectedError)];
      }
    },
  };
}

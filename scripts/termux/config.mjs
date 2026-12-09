// Lee y cambia el config.json del núcleo para nucleo.sh, con las mismas
// reglas que usa el núcleo al arrancar (configSchema y los números de teléfono).
//
//   node config.mjs revisar <config.json>
//   node config.mjs copiar <origen> <destino>          (los datos quedan en data/)
//   node config.mjs tiene-numeros <config.json>        (sale con 0 si hay número de Ger)
//   node config.mjs whatsapp <config.json> <número del bot> [<número de Ger>]

import { readFileSync, writeFileSync } from 'node:fs';
import { configSchema } from '../../packages/core/src/config.ts';
import { isValidPhone, normalizePhone } from '../../packages/core/src/bot/phone.ts';

const [command, file, ...rest] = process.argv.slice(2);

function fail(message) {
  console.error(`❌ ${message}`);
  process.exit(1);
}

function read(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    return fail(`No pude leer ${path}: ${error.message}`);
  }
}

/** Revisa con las reglas del núcleo; si algo está mal, dice qué. */
function check(raw, path) {
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `   ${issue.path.join('.') || 'config.json'}: ${issue.message}`);
    fail(`${path} tiene errores:\n${problems.join('\n')}`);
  }
}

function write(path, raw) {
  writeFileSync(path, `${JSON.stringify(raw, null, 2)}\n`, { mode: 0o600 });
}

function phone(text, who) {
  const number = normalizePhone(text ?? '');
  if (!isValidPhone(number)) fail(`${who}: «${text ?? ''}» no es un número válido. Va con código de país, por ejemplo 5491122334455.`);
  return number;
}

switch (command) {
  case 'revisar': {
    check(read(file), file);
    break;
  }

  case 'copiar': {
    const [destination] = rest;
    // En el celular los datos van siempre en data/, al lado de config.json.
    const raw = { ...read(file), dataDir: 'data' };
    check(raw, file);
    write(destination, raw);
    break;
  }

  case 'tiene-numeros': {
    const numbers = read(file).bot?.allowedNumbers;
    process.exit(Array.isArray(numbers) && numbers.length > 0 ? 0 : 1);
    break;
  }

  case 'whatsapp': {
    const raw = read(file);
    const [botText, gerText] = rest;
    const bot = phone(botText, 'Número del bot');
    const bots = { ...(raw.bot ?? {}) };
    if (gerText) bots.allowedNumbers = [phone(gerText, 'Tu número')];
    const allowed = (bots.allowedNumbers ?? []).map((number) => normalizePhone(String(number)));
    if (allowed.length === 0) fail('Falta tu número (el que le escribe al bot).');
    if (allowed.includes(bot)) fail('Ese es tu número, no el del bot: va el número del chip que está en este celular.');
    bots.pairingNumber = bot;
    const updated = { ...raw, bot: bots };
    check(updated, file);
    write(file, updated);
    console.log(`✅ Guardado en config.json: número del bot ${bot}.`);
    break;
  }

  default:
    fail(`No conozco «${command ?? ''}».`);
}

import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadAreaRegistry } from '@ger/shared/node';
import { loadAreaRoutes } from './api/areaRoutes.ts';
import { buildServer } from './api/server.ts';
import { createBot } from './bot/bot.ts';
import { runBot, type BotTransport } from './bot/transport.ts';
import { createWhatsAppTransport } from './bot/whatsapp.ts';
import type { WhatsAppIncoming } from './bot/whatsappMessage.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { defaultMigrationDirs, findMigrations, migrate } from './db/migrate.ts';
import { buildRecordsRegistry, loadAreaRecords } from './records/areaRecords.ts';
import { createMediaStore } from './records/media.ts';
import { lanAddresses, protectNetworkInterfaces } from './network.ts';
import { loadAvisos, startScheduler } from './scheduler.ts';

/**
 * Arranque del núcleo: configuración → base de datos → migraciones →
 * registro de áreas y de sus registros → API → bot por WhatsApp. (El scheduler se suma en la fase 4.)
 */

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const { config, path: configPath, dataDir, created } = loadConfig();
if (created) {
  console.log(`Se creó ${configPath} con un token nuevo.`);
  console.log('Copiá el valor de "apiToken" en Ajustes del programa de PC.');
}

mkdirSync(join(dataDir, 'media'), { recursive: true });
// Temporales del núcleo (la copia de la base para el respaldo). Si quedó algo de antes, sobra.
const tmpDir = join(dataDir, 'tmp');
rmSync(tmpDir, { recursive: true, force: true });
const db = openDatabase(join(dataDir, 'app.db'));

const { applied } = migrate(db, findMigrations(defaultMigrationDirs()));
for (const migration of applied) console.log(`Migración aplicada: ${migration.name}`);

const areas = await loadAreaRegistry();
const records = buildRecordsRegistry(areas, await loadAreaRecords());
const media = createMediaStore(join(dataDir, 'media'));

const areaRoutes = await loadAreaRoutes();

// En Android, leer las interfaces de red puede estar prohibido, y Fastify las lee al escuchar en
// 0.0.0.0: se leen acá (para saber si falló) y después se protegen.
const lan = lanAddresses();
protectNetworkInterfaces();

const app = buildServer({ db, areas, areaRoutes, media, records, tmpDir, apiToken: config.apiToken, version, logger: { level: 'warn' } });
await app.listen({ port: config.port, host: config.host });

console.log(`Núcleo v${version} escuchando en el puerto ${config.port} · ${areas.all.length} áreas · datos en ${dataDir}`);
for (const address of lan.addresses) console.log(`  Desde la PC: http://${address}:${config.port}`);
if (lan.error) {
  // Pasa en Android 11 o más nuevo: no deja leer las interfaces. El núcleo anda igual.
  console.log('  No se pudieron leer las IPs de este equipo (Android no lo deja). La IP se ve en Ajustes → Wi-Fi o en la app de Tailscale.');
}

// Bot por WhatsApp. Si no está vinculado o se cae, la API sigue andando igual.
const { allowedNumbers, pairingNumber } = config.bot;
const bot = createBot({ db, areas, records, media, allowedNumbers, onError: (error) => console.error('Bot:', error) });
let whatsapp: BotTransport<WhatsAppIncoming> | undefined;
if (allowedNumbers.length === 0) {
  console.log('Bot: no hay números en "bot.allowedNumbers" de config.json, así que no se conecta a WhatsApp.');
} else {
  console.log(`Bot: responde a ${allowedNumbers.length} número(s).`);
  whatsapp = createWhatsAppTransport({ authDir: join(dataDir, 'whatsapp'), pairingNumber, allowedNumbers });
  await runBot(bot, whatsapp);
}

// Avisos por WhatsApp (resumen de la mañana, recordatorios del Calendario). Sin WhatsApp no hay a quién avisar.
const avisos = await loadAvisos();
const transport = whatsapp;
const scheduler =
  transport?.notify && avisos.size > 0
    ? startScheduler({
        db,
        avisos,
        notify: async (texto) => {
          for (const number of allowedNumbers) await transport.notify!(number, { type: 'text', text: texto });
        },
      })
    : undefined;

// Un error que se escape de Baileys no tiene que tirar abajo la API.
process.on('unhandledRejection', (error) => console.error('Error sin atrapar:', error));

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`\n${signal}: cerrando el núcleo…`);
  scheduler?.stop();
  await whatsapp?.stop().catch(() => {});
  await app.close();
  db.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

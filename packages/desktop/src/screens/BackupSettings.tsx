import { useCallback, useEffect, useState } from 'react';
import { formatDate, nowTime, todayISO } from '@ger/shared';
import { KEEP_BACKUPS, type BackupStatus } from '../../electron/bridge.ts';
import { Button, Card } from '../components/index.ts';
import styles from './Settings.module.css';

/** Cada cuánto se vuelve a mirar el estado: seguido mientras se hace, si no de vez en cuando. */
const POLL_BUSY_MS = 1_500;
const POLL_IDLE_MS = 15_000;

function describe(status: BackupStatus): { tone: 'ok' | 'warn' | 'danger'; text: string } {
  switch (status.estado) {
    case 'listo':
      return { tone: 'ok', text: `Respaldo de hoy hecho a las ${status.ultimo ? nowTime(new Date(status.ultimo.creado)) : '—'}.` };
    case 'haciendo':
      return { tone: 'warn', text: 'Haciendo el respaldo…' };
    case 'pendiente':
      return { tone: 'warn', text: 'Falta el de hoy: se hace solo apenas responda el núcleo.' };
    case 'sin-configurar':
      return { tone: 'warn', text: 'Falta configurar la conexión con el núcleo (arriba).' };
    case 'error':
      return {
        tone: 'danger',
        text: `No se pudo hacer el respaldo: ${status.error ?? 'error desconocido'}. Se vuelve a intentar solo cada 15 minutos mientras el programa esté abierto.`,
      };
  }
}

function describeLast(ultimo: NonNullable<BackupStatus['ultimo']>): string {
  const day = ultimo.fecha === todayISO() ? 'hoy' : formatDate(ultimo.fecha, { year: true });
  const fotos = ultimo.fotos === 1 ? '1 foto' : `${ultimo.fotos} fotos`;
  return `${day} a las ${nowTime(new Date(ultimo.creado))} · ${fotos}`;
}

/** Ajustes → Respaldo diario: cómo va, dónde están y "Hacer respaldo ahora". Solo dentro de Electron. */
export function BackupSettings() {
  const bridge = window.gerDesktop;
  const [status, setStatus] = useState<BackupStatus | null>(null);

  const load = useCallback(async () => {
    if (bridge) setStatus(await bridge.backupStatus());
  }, [bridge]);

  useEffect(() => {
    void load();
  }, [load]);

  const busy = status?.estado === 'haciendo';
  useEffect(() => {
    const timer = setInterval(() => void load(), busy ? POLL_BUSY_MS : POLL_IDLE_MS);
    return () => clearInterval(timer);
  }, [load, busy]);

  async function runNow() {
    if (!bridge) return;
    setStatus((current) => current && { ...current, estado: 'haciendo' });
    setStatus(await bridge.backupNow());
  }

  const message = status && describe(status);

  return (
    <Card className={styles.card}>
      <div className={styles.form}>
        <div>
          <h2 className={styles.title}>Respaldo diario</h2>
          <p className={styles.muted}>
            Cada día, al abrir el programa, se guarda en esta PC una copia de la base y de las fotos del núcleo. Se conservan las
            últimas {KEEP_BACKUPS}. Nunca se copia la sesión de WhatsApp.
          </p>
        </div>

        {!bridge && <p className={styles.muted}>El respaldo lo hace el programa de PC. En el navegador no está disponible.</p>}

        {status && message && (
          <>
            <p className={`${styles.result} ${styles[message.tone]}`} role="status">
              {message.text}
            </p>
            <dl className={styles.details}>
              <dt>Último respaldo</dt>
              <dd>{status.ultimo ? describeLast(status.ultimo) : 'Todavía ninguno'}</dd>
              <dt>Copias guardadas</dt>
              <dd>
                {status.copias} de {KEEP_BACKUPS}
              </dd>
              <dt>Carpeta</dt>
              <dd className={styles.path}>{status.dir}</dd>
            </dl>
            <div className={styles.buttons}>
              <Button onClick={() => void bridge?.openBackupFolder()}>Abrir carpeta</Button>
              <Button onClick={() => void runNow()} disabled={busy || status.estado === 'sin-configurar'}>
                Hacer respaldo ahora
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

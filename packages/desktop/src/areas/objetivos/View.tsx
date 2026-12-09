import { formatDate, formatMoney, textoVence, todayISO, type FieldValues } from '@ger/shared';
import {
  CAMPOS_SUMAR,
  camposDeObjetivo,
  camposNuevoObjetivo,
  llegoALaMeta,
  porcentajeObjetivo,
  textoAvance,
  type Objetivo,
  type ObjetivoResponse,
  type ObjetivosResponse,
  type TipoObjetivo,
} from '@ger/shared/areas/objetivos/objetivos.ts';
import { useEffect, useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, Meter, RecordForm, RecordPhotos, Stat } from '../../components/index.ts';
import { ApiError } from '../../core/client.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { navigate } from '../../router.ts';
import { AreaLayout } from '../AreaLayout.tsx';
import type { AreaViewProps } from '../types.ts';
import styles from './View.module.css';

/**
 * Objetivos: personales (se marcan cumplidos) y de plata (con meta y lo
 * juntado, en una barra). Arriba los que están en curso, por fecha límite;
 * abajo los cumplidos, del más reciente al más viejo.
 */

const BASE = '/areas/objetivos/objetivos';
const MONTO = CAMPOS_SUMAR.filter((field) => field.key === 'monto');
const EMOJI: Record<TipoObjetivo, string> = { personal: '🎯', plata: '💰' };

type Editor = { mode: 'create'; tipo: TipoObjetivo } | { mode: 'update'; objetivo: Objetivo };

export default function ObjetivosView({ area }: AreaViewProps) {
  const { api } = useCore();
  const hoy = todayISO();
  const objetivos = useApiQuery<ObjetivosResponse>(BASE);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [aSumar, setASumar] = useState<Objetivo | null>(null);
  const [aBorrar, setABorrar] = useState<Objetivo | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(timer);
  }, [aviso]);

  /** Hace un cambio y avisa; si el núcleo dice que no, lo muestra en el aviso. */
  async function hacer(accion: () => Promise<string>) {
    try {
      setAviso(await accion());
    } catch (error) {
      setAviso(`⚠️ ${error instanceof ApiError ? error.message : String(error)}`);
    }
    objetivos.reload();
  }

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { objetivo } =
      editor.mode === 'create'
        ? await api.post<ObjetivoResponse>(BASE, { tipo: editor.tipo, ...values })
        : await api.patch<ObjetivoResponse>(`${BASE}/${editor.objetivo.code}`, values);
    setEditor(null);
    setAviso(`✅ ${objetivo.code} guardado: ${objetivo.titulo}${objetivo.meta ? ` · ${textoAvance(objetivo)}` : ''}`);
    objetivos.reload();
  }

  async function sumar(values: FieldValues) {
    if (!aSumar) return;
    const { objetivo } = await api.post<ObjetivoResponse>(`${BASE}/${aSumar.code}/sumar`, { monto: values.monto });
    const llego = llegoALaMeta(objetivo) && !llegoALaMeta(aSumar);
    setASumar(null);
    setAviso(
      llego
        ? `🎉 ¡${objetivo.code} llegó a la meta! Si ya está, marcalo cumplido.`
        : `✅ ${objetivo.code}: + ${formatMoney(Number(values.monto))} · ${textoAvance(objetivo)}`,
    );
    objetivos.reload();
  }

  const marcarCumplido = (objetivo: Objetivo) =>
    hacer(async () => {
      await api.post(`${BASE}/${objetivo.code}/cumplido`, {});
      return `🎉 ${objetivo.code} cumplido: ${objetivo.titulo}`;
    });

  const volverAEnCurso = (objetivo: Objetivo) =>
    hacer(async () => {
      await api.patch(`${BASE}/${objetivo.code}`, { cumplido: null });
      return `↩️ ${objetivo.code} volvió a en curso`;
    });

  async function borrar(objetivo: Objetivo) {
    await api.delete(`${BASE}/${objetivo.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${objetivo.code} borrado`);
    objetivos.reload();
  }

  const enCurso = objetivos.data?.enCurso ?? [];
  const cumplidos = objetivos.data?.cumplidos ?? [];
  const dePlata = enCurso.filter((o) => o.meta !== null);
  const juntado = dePlata.reduce((total, o) => total + o.progreso, 0);
  const metas = dePlata.reduce((total, o) => total + (o.meta ?? 0), 0);

  return (
    <AreaLayout area={area} subtitle={`Personales y de plata · códigos ${area.prefix}1, ${area.prefix}2…`}>
      <div className={styles.page}>
        <div className={styles.toolbar}>
          <Button variant="primary" onClick={() => setEditor({ mode: 'create', tipo: 'personal' })}>
            + Objetivo personal
          </Button>
          <Button variant="primary" onClick={() => setEditor({ mode: 'create', tipo: 'plata' })}>
            + Objetivo de plata
          </Button>
          {aviso && (
            <p className={styles.aviso} role="status">
              {aviso}
            </p>
          )}
        </div>

        {objetivos.error && !objetivos.data ? (
          <Card>
            <EmptyState icon="⚠️" title="No se pudieron traer los objetivos">
              <p>{objetivos.error.message}</p>
              <div className={styles.errorActions}>
                <Button onClick={objetivos.reload}>Reintentar</Button>
                <Button variant="ghost" onClick={() => navigate({ name: 'settings' })}>
                  Revisar Ajustes
                </Button>
              </div>
            </EmptyState>
          </Card>
        ) : (
          <>
            <div className={styles.stats}>
              <Stat label="En curso" value={objetivos.data ? enCurso.length : '…'} />
              <Stat label="Cumplidos" value={objetivos.data ? cumplidos.length : '…'} />
              <Stat
                label="Plata juntada"
                value={objetivos.data ? formatMoney(juntado) : '…'}
                detail={dePlata.length > 0 ? `de ${formatMoney(metas)} en ${dePlata.length === 1 ? '1 objetivo' : `${dePlata.length} objetivos`}` : 'Sin objetivos de plata en curso'}
              />
            </div>

            <section>
              <h3 className={styles.sectionTitle}>En curso</h3>
              {objetivos.data && enCurso.length === 0 ? (
                <Card>
                  <EmptyState icon="🎯" title="No tenés objetivos en curso">
                    <p>
                      Anotá uno con los botones de arriba, o por WhatsApp: <strong>objetivo correr 10 km</strong> o{' '}
                      <strong>ahorrar 500.000 - vacaciones</strong>
                    </p>
                  </EmptyState>
                </Card>
              ) : (
                <div className={styles.cards}>
                  {enCurso.map((objetivo) => (
                    <ObjetivoCard
                      key={objetivo.code}
                      objetivo={objetivo}
                      hoy={hoy}
                      onSumar={() => setASumar(objetivo)}
                      onCumplido={() => marcarCumplido(objetivo)}
                      onEdit={() => setEditor({ mode: 'update', objetivo })}
                      onDelete={() => setABorrar(objetivo)}
                    />
                  ))}
                </div>
              )}
            </section>

            {cumplidos.length > 0 && (
              <section>
                <h3 className={styles.sectionTitle}>Cumplidos</h3>
                <Card>
                  <ul className={styles.list}>
                    {cumplidos.map((objetivo) => (
                      <li key={objetivo.code} className={styles.cumplido}>
                        <span className={styles.trophy} aria-hidden>
                          🏆
                        </span>
                        <div className={styles.cumplidoBody}>
                          <div className={styles.titleRow}>
                            <span className={styles.title}>{objetivo.titulo}</span>
                            <span className={styles.code}>{objetivo.code}</span>
                          </div>
                          <p className={styles.muted}>
                            Cumplido el {formatDate(objetivo.cumplido!, { year: objetivo.cumplido!.slice(0, 4) !== hoy.slice(0, 4) })}
                            {objetivo.meta !== null && ` · ${textoAvance(objetivo)}`}
                          </p>
                        </div>
                        <span className={styles.actions}>
                          <Button variant="ghost" size="sm" onClick={() => volverAEnCurso(objetivo)} aria-label={`Volver ${objetivo.code} a en curso`}>
                            Volver a en curso
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setEditor({ mode: 'update', objetivo })} aria-label={`Editar ${objetivo.code}`}>
                            Editar
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setABorrar(objetivo)} aria-label={`Borrar ${objetivo.code}`}>
                            Borrar
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            )}
          </>
        )}
      </div>

      <Dialog
        open={editor !== null}
        title={
          editor?.mode === 'update'
            ? `Editar ${editor.objetivo.code}`
            : editor?.tipo === 'plata'
              ? 'Objetivo de plata'
              : 'Objetivo personal'
        }
        onClose={() => setEditor(null)}
      >
        {editor && (
          <>
            <RecordForm
              fields={
                editor.mode === 'update'
                  ? camposDeObjetivo(editor.objetivo.tipo).filter((field) => field.key !== 'tipo')
                  : camposNuevoObjetivo(editor.tipo)
              }
              mode={editor.mode}
              // Lo juntado en 0 se muestra vacío (un monto tiene que ser mayor a 0; vacío = 0).
              initial={editor.mode === 'update' ? { ...editor.objetivo, progreso: editor.objetivo.progreso || null } : {}}
              submitLabel="Guardar"
              onSubmit={guardar}
              onCancel={() => setEditor(null)}
            />
            {editor.mode === 'update' && <RecordPhotos code={editor.objetivo.code} />}
          </>
        )}
      </Dialog>

      <Dialog open={aSumar !== null} title={`Sumar a ${aSumar?.code ?? ''}`} onClose={() => setASumar(null)}>
        {aSumar && (
          <>
            <p className={styles.dialogInfo}>
              <strong>{aSumar.titulo}</strong>: {textoAvance(aSumar)}
            </p>
            <RecordForm fields={MONTO} mode="create" initial={{}} submitLabel="Sumar" onSubmit={sumar} onCancel={() => setASumar(null)} />
          </>
        )}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                <strong>{aBorrar.titulo}</strong>
                {aBorrar.meta !== null ? ` (${textoAvance(aBorrar)})` : ''}
                {aBorrar.cumplido ? `, cumplido el ${formatDate(aBorrar.cumplido)}` : ''}.
              </>
            }
            onConfirm={() => borrar(aBorrar)}
            onCancel={() => setABorrar(null)}
          />
        )}
      </Dialog>
    </AreaLayout>
  );
}

interface ObjetivoCardProps {
  objetivo: Objetivo;
  hoy: string;
  onSumar(): void;
  onCumplido(): void;
  onEdit(): void;
  onDelete(): void;
}

function ObjetivoCard({ objetivo, hoy, onSumar, onCumplido, onEdit, onDelete }: ObjetivoCardProps) {
  const vence = textoVence(objetivo.limite, hoy);
  const vencido = objetivo.limite !== null && objetivo.limite < hoy;
  const llego = llegoALaMeta(objetivo);
  return (
    <Card className={styles.card}>
      <div className={styles.titleRow}>
        <span className={styles.emoji} aria-hidden>
          {EMOJI[objetivo.tipo]}
        </span>
        <span className={styles.title}>{objetivo.titulo}</span>
        <span className={styles.code}>{objetivo.code}</span>
      </div>

      {objetivo.meta !== null && (
        <div className={styles.money}>
          <div className={styles.amounts}>
            <span className={styles.juntado}>{formatMoney(objetivo.progreso)}</span>
            <span className={styles.muted}>de {formatMoney(objetivo.meta)}</span>
          </div>
          <Meter value={objetivo.progreso} max={objetivo.meta} label={`Plata juntada para ${objetivo.titulo}`} tone={llego ? 'done' : 'accent'} />
          <p className={llego ? styles.llego : styles.muted}>
            {llego ? '🎉 ¡Llegaste a la meta!' : `${porcentajeObjetivo(objetivo)} % · faltan ${formatMoney(objetivo.meta - objetivo.progreso)}`}
          </p>
        </div>
      )}

      {(vence || objetivo.nota) && (
        <div className={styles.details}>
          {vence && <span className={`${styles.badge} ${vencido ? styles.badgeDanger : objetivo.limite === hoy ? styles.badgeWarn : ''}`}>{vence}</span>}
          {objetivo.nota && <p className={styles.note}>{objetivo.nota}</p>}
        </div>
      )}

      <div className={styles.cardActions}>
        {objetivo.meta !== null && (
          <Button size="sm" onClick={onSumar} aria-label={`Sumar plata a ${objetivo.code}`}>
            + Sumar
          </Button>
        )}
        <Button size="sm" variant={llego ? 'primary' : 'secondary'} onClick={onCumplido} aria-label={`Marcar ${objetivo.code} como cumplido`}>
          ✓ Cumplido
        </Button>
        <span className={styles.actions}>
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Editar ${objetivo.code}`}>
            Editar
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Borrar ${objetivo.code}`}>
            Borrar
          </Button>
        </span>
      </div>
    </Card>
  );
}

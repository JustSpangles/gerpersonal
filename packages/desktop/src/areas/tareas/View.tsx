import { formatDate, textoVence, todayISO, type FieldValues } from '@ger/shared';
import {
  CAMPOS_REGISTRO_TAREA,
  CAMPOS_TAREA,
  estadoTarea,
  type EstadoTarea,
  type Tarea,
  type TareaResponse,
  type TareasResponse,
} from '@ger/shared/areas/tareas/tareas.ts';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm, RecordPhotos } from '../../components/index.ts';
import { ApiError } from '../../core/client.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { navigate } from '../../router.ts';
import { AreaLayout } from '../AreaLayout.tsx';
import type { AreaViewProps } from '../types.ts';
import styles from './View.module.css';

/**
 * Tareas: las pendientes primero (vencidas arriba y resaltadas, después por
 * fecha límite y al final las que no tienen) y las hechas aparte. Una tarea
 * se anota rápido escribiendo y Enter; con fecha o nota, con "+ Con fecha".
 */

const BASE = '/areas/tareas/tareas';
/** Cuántas hechas se ven antes de "Ver todas". */
const HECHAS_VISIBLES = 15;

const GRUPOS: { estado: Exclude<EstadoTarea, 'hecha'>; titulo: string }[] = [
  { estado: 'vencida', titulo: 'Vencidas' },
  { estado: 'hoy', titulo: 'Vencen hoy' },
  { estado: 'proxima', titulo: 'Con fecha' },
  { estado: 'sin-fecha', titulo: 'Sin fecha' },
];

type Editor = { mode: 'create'; titulo: string } | { mode: 'update'; tarea: Tarea };

export default function TareasView({ area }: AreaViewProps) {
  const { api } = useCore();
  const hoy = todayISO();
  const tareas = useApiQuery<TareasResponse>(BASE);

  const [rapida, setRapida] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Tarea | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [todasLasHechas, setTodasLasHechas] = useState(false);

  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(timer);
  }, [aviso]);

  /** Hace un cambio y avisa; si el núcleo dice que no, lo muestra en el aviso. */
  async function hacer(accion: () => Promise<string>) {
    try {
      setAviso(await accion());
    } catch (error) {
      setAviso(`⚠️ ${error instanceof ApiError ? error.message : String(error)}`);
    }
    tareas.reload();
  }

  async function anotarRapida(event: FormEvent) {
    event.preventDefault();
    const titulo = rapida.trim();
    if (!titulo) return;
    await hacer(async () => {
      const { tarea } = await api.post<TareaResponse>(BASE, { titulo });
      setRapida('');
      return `✅ ${tarea.code} guardada: ${tarea.titulo}`;
    });
  }

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { tarea } =
      editor.mode === 'create'
        ? await api.post<TareaResponse>(BASE, values)
        : await api.patch<TareaResponse>(`${BASE}/${editor.tarea.code}`, values);
    if (editor.mode === 'create') setRapida('');
    setEditor(null);
    setAviso(`✅ ${tarea.code} guardada: ${tarea.titulo}${tarea.limite ? ` · ${textoVence(tarea.limite, hoy)}` : ''}`);
    tareas.reload();
  }

  const marcarHecha = (tarea: Tarea) =>
    hacer(async () => {
      await api.post(`${BASE}/${tarea.code}/hecha`, {});
      return `✅ ${tarea.code} hecha: ${tarea.titulo}`;
    });

  const volverAPendiente = (tarea: Tarea) =>
    hacer(async () => {
      await api.patch(`${BASE}/${tarea.code}`, { hecha: null });
      return `↩️ ${tarea.code} volvió a pendientes`;
    });

  async function borrar(tarea: Tarea) {
    await api.delete(`${BASE}/${tarea.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${tarea.code} borrada`);
    tareas.reload();
  }

  const pendientes = tareas.data?.pendientes ?? [];
  const hechas = tareas.data?.hechas ?? [];
  const vencidas = pendientes.filter((t) => estadoTarea(t, hoy) === 'vencida').length;
  const hechasVisibles = todasLasHechas ? hechas : hechas.slice(0, HECHAS_VISIBLES);

  return (
    <AreaLayout area={area} subtitle={`Cosas para hacer, con o sin fecha límite · códigos ${area.prefix}1, ${area.prefix}2…`}>
      <div className={styles.page}>
        <div className={styles.toolbar}>
          <form className={styles.quick} onSubmit={anotarRapida}>
            <input
              className={styles.quickInput}
              value={rapida}
              onChange={(event) => setRapida(event.target.value)}
              placeholder="Anotá una tarea y apretá Enter"
              aria-label="Tarea nueva"
              maxLength={200}
            />
            <Button type="submit" variant="primary" disabled={!rapida.trim()}>
              Anotar
            </Button>
          </form>
          <Button onClick={() => setEditor({ mode: 'create', titulo: rapida.trim() })}>+ Con fecha o nota</Button>
          {aviso && (
            <p className={styles.aviso} role="status">
              {aviso}
            </p>
          )}
        </div>

        {tareas.error && !tareas.data ? (
          <Card>
            <EmptyState icon="⚠️" title="No se pudieron traer las tareas">
              <p>{tareas.error.message}</p>
              <div className={styles.errorActions}>
                <Button onClick={tareas.reload}>Reintentar</Button>
                <Button variant="ghost" onClick={() => navigate({ name: 'settings' })}>
                  Revisar Ajustes
                </Button>
              </div>
            </EmptyState>
          </Card>
        ) : (
          <div className={styles.layout}>
            <Card>
              <div className={styles.cardHeader}>
                <h3 className={styles.cardTitle}>
                  Pendientes {tareas.data && <span className={styles.count}>{pendientes.length}</span>}
                </h3>
                {vencidas > 0 && <span className={styles.vencidasBadge}>⚠️ {vencidas === 1 ? '1 vencida' : `${vencidas} vencidas`}</span>}
              </div>
              {tareas.data && pendientes.length === 0 && (
                <EmptyState icon="🎉" title="No tenés tareas pendientes">
                  <p>
                    Anotá una arriba, o por WhatsApp: <strong>tarea comprar cables - 20/12</strong>
                  </p>
                </EmptyState>
              )}
              {GRUPOS.map(({ estado, titulo }) => {
                const delGrupo = pendientes.filter((t) => estadoTarea(t, hoy) === estado);
                if (delGrupo.length === 0) return null;
                return (
                  <section key={estado} className={styles.group}>
                    <h4 className={`${styles.groupTitle} ${estado === 'vencida' ? styles.groupVencida : ''}`}>
                      {titulo} <span className={styles.count}>{delGrupo.length}</span>
                    </h4>
                    <ul className={styles.list}>
                      {delGrupo.map((tarea) => (
                        <TareaFila
                          key={tarea.code}
                          tarea={tarea}
                          hoy={hoy}
                          onToggle={() => marcarHecha(tarea)}
                          onEdit={() => setEditor({ mode: 'update', tarea })}
                          onDelete={() => setABorrar(tarea)}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </Card>

            <Card>
              <div className={styles.cardHeader}>
                <h3 className={styles.cardTitle}>
                  Hechas {tareas.data && <span className={styles.count}>{hechas.length}</span>}
                </h3>
              </div>
              {tareas.data && hechas.length === 0 && <p className={styles.muted}>Todavía no marcaste ninguna. Tocá el círculo de una pendiente cuando la hagas.</p>}
              <ul className={styles.list}>
                {hechasVisibles.map((tarea) => (
                  <TareaFila
                    key={tarea.code}
                    tarea={tarea}
                    hoy={hoy}
                    onToggle={() => volverAPendiente(tarea)}
                    onEdit={() => setEditor({ mode: 'update', tarea })}
                    onDelete={() => setABorrar(tarea)}
                  />
                ))}
              </ul>
              {hechas.length > HECHAS_VISIBLES && (
                <Button variant="ghost" size="sm" className={styles.more} onClick={() => setTodasLasHechas(!todasLasHechas)}>
                  {todasLasHechas ? 'Ver menos' : `Ver todas (${hechas.length})`}
                </Button>
              )}
            </Card>
          </div>
        )}
      </div>

      <Dialog open={editor !== null} title={editor?.mode === 'update' ? `Editar ${editor.tarea.code}` : 'Tarea nueva'} onClose={() => setEditor(null)}>
        {editor && (
          <>
            <RecordForm
              fields={editor.mode === 'update' ? CAMPOS_REGISTRO_TAREA : CAMPOS_TAREA}
              mode={editor.mode}
              initial={editor.mode === 'update' ? editor.tarea : { titulo: editor.titulo }}
              submitLabel="Guardar"
              onSubmit={guardar}
              onCancel={() => setEditor(null)}
            />
            {editor.mode === 'update' && <RecordPhotos code={editor.tarea.code} />}
          </>
        )}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                <strong>{aBorrar.titulo}</strong>
                {aBorrar.hecha ? `, hecha el ${formatDate(aBorrar.hecha)}` : aBorrar.limite ? `, con fecha límite el ${formatDate(aBorrar.limite)}` : ''}.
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

interface TareaFilaProps {
  tarea: Tarea;
  hoy: string;
  /** Pendiente → hecha, o hecha → pendiente. */
  onToggle(): void;
  onEdit(): void;
  onDelete(): void;
}

function TareaFila({ tarea, hoy, onToggle, onEdit, onDelete }: TareaFilaProps) {
  const estado = estadoTarea(tarea, hoy);
  const hecha = estado === 'hecha';
  const vence = hecha ? null : textoVence(tarea.limite, hoy);
  return (
    <li className={`${styles.item} ${estado === 'vencida' ? styles.itemVencida : ''}`}>
      <button
        type="button"
        className={`${styles.check} ${hecha ? styles.checked : ''}`}
        onClick={onToggle}
        aria-label={hecha ? `Volver ${tarea.code} a pendientes` : `Marcar ${tarea.code} como hecha`}
        title={hecha ? 'Volver a pendientes' : 'Marcar como hecha'}
      >
        {hecha ? '✓' : ''}
      </button>
      <div className={styles.itemBody}>
        <div className={styles.itemMain}>
          <span className={`${styles.itemTitle} ${hecha ? styles.done : ''}`}>{tarea.titulo}</span>
          <span className={styles.code}>{tarea.code}</span>
        </div>
        {tarea.nota && <p className={styles.note}>{tarea.nota}</p>}
        <div className={styles.itemFooter}>
          {hecha && <span className={styles.muted}>Hecha el {formatDate(tarea.hecha!)}</span>}
          {vence && <span className={`${styles.badge} ${estado === 'vencida' ? styles.badgeDanger : estado === 'hoy' ? styles.badgeWarn : ''}`}>{vence}</span>}
          <span className={styles.actions}>
            <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Editar ${tarea.code}`}>
              Editar
            </Button>
            <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Borrar ${tarea.code}`}>
              Borrar
            </Button>
          </span>
        </div>
      </div>
    </li>
  );
}

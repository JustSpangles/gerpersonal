import { formatDate, todayISO, type FieldValues } from '@ger/shared';
import { etiquetaCliente, nombreCliente, type ClientesResponse } from '@ger/shared/areas/trabajo/clientes.ts';
import { CAMPOS_TRABAJO, type Trabajo, type TrabajoInput, type TrabajoResponse } from '@ger/shared/areas/trabajo/historial.ts';
import { useState } from 'react';
import { Button, ConfirmDelete, Dialog, MediaThumb, MediaViewer, RecordForm, RecordPhotos } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { BASE, diaLargo } from './common.ts';
import styles from './View.module.css';

/**
 * Un trabajo del historial (tarjeta con sus fotos y videos) y su editor. Los
 * usan Historial y la ficha de cada cliente.
 */

/** Cuántas miniaturas se ven en la tarjeta (las demás, con "+N"). */
const MINIATURAS = 6;

interface TrabajoCardProps {
  trabajo: Trabajo;
  hoy: string;
  onEdit(): void;
  onDelete(): void;
  /** Abre la ficha del cliente. Sin esto (en la ficha misma), el cliente no se muestra. */
  onCliente?(code: string): void;
}

export function TrabajoCard({ trabajo, hoy, onEdit, onDelete, onCliente }: TrabajoCardProps) {
  const [abierta, setAbierta] = useState<number | null>(null);
  const { fotos } = trabajo;
  return (
    <article className={styles.trabajo}>
      <div className={styles.trabajoHeader}>
        <span className={styles.fecha}>{diaLargo(trabajo.fecha, hoy)}</span>
        <span className={styles.code}>{trabajo.code}</span>
        <span className={styles.trabajoActions}>
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Editar ${trabajo.code}`}>
            Editar
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Borrar ${trabajo.code}`}>
            Borrar
          </Button>
        </span>
      </div>
      <h4 className={styles.trabajoTitulo}>{trabajo.trabajo}</h4>
      {onCliente && trabajo.clienteCode && (
        <p className={styles.trabajoCliente}>
          👤{' '}
          <button type="button" className={styles.linkButton} onClick={() => onCliente(trabajo.clienteCode!)}>
            {trabajo.cliente}
          </button>
        </p>
      )}
      {trabajo.comentarios && <p className={styles.texto}>{trabajo.comentarios}</p>}
      {fotos.length > 0 && (
        <ul className={styles.miniaturas} aria-label={`Fotos y videos de ${trabajo.code}`}>
          {fotos.slice(0, MINIATURAS).map((foto, i) => (
            <li key={foto.id}>
              <MediaThumb foto={foto} index={i} onOpen={() => setAbierta(i)} />
            </li>
          ))}
          {fotos.length > MINIATURAS && (
            <li>
              <button type="button" className={styles.masFotos} onClick={() => setAbierta(MINIATURAS)}>
                +{fotos.length - MINIATURAS}
              </button>
            </li>
          )}
        </ul>
      )}
      <MediaViewer fotos={fotos} index={abierta} onIndex={setAbierta} />
    </article>
  );
}

/** Qué está abierto: crear (con valores de entrada, p. ej. el cliente) o editar uno. */
export type TrabajoEditorState =
  | { mode: 'create'; initial?: Partial<TrabajoInput> }
  /** `recien`: el aviso de recién creado, para sumarle fotos o videos ahí mismo. */
  | { mode: 'update'; trabajo: Trabajo; recien?: string };

interface TrabajoEditorProps {
  state: TrabajoEditorState | null;
  onState(state: TrabajoEditorState | null): void;
  /** Después de guardar o de cambiar las fotos (con el aviso, si hay). */
  onChange(aviso?: string): void;
}

/** El texto de un trabajo guardado: `✅ T7 guardado: cambio de flexible · Juan Gómez (T3)`, más el cliente nuevo si se anotó uno. */
function avisoGuardado({ trabajo, clienteNuevo }: TrabajoResponse): string {
  const partes = [trabajo.trabajo, trabajo.cliente].filter(Boolean).join(' · ');
  const nuevo = clienteNuevo ? ` · 👤 cliente nuevo: ${clienteNuevo.code} ${nombreCliente(clienteNuevo)}` : '';
  return `✅ ${trabajo.code} guardado: ${partes}${nuevo}`;
}

/**
 * Formulario de un trabajo. Al crear uno, el diálogo sigue abierto (ya como
 * editar) para sumarle las fotos y los videos, que necesitan el código.
 */
export function TrabajoEditor({ state, onState, onChange }: TrabajoEditorProps) {
  const { api } = useCore();
  const clientes = useApiQuery<ClientesResponse>(`${BASE}/clientes`);

  async function guardar(values: FieldValues) {
    if (!state) return;
    const respuesta =
      state.mode === 'create'
        ? await api.post<TrabajoResponse>(`${BASE}/trabajos`, values)
        : await api.patch<TrabajoResponse>(`${BASE}/trabajos/${state.trabajo.code}`, values);
    const aviso = avisoGuardado(respuesta);
    if (respuesta.clienteNuevo) clientes.reload();
    if (state.mode === 'create') onState({ mode: 'update', trabajo: respuesta.trabajo, recien: `${aviso}. Si querés, sumale fotos o videos.` });
    else onState(null);
    onChange(aviso);
  }

  const titulo = state?.mode === 'update' ? `Editar ${state.trabajo.code}` : 'Trabajo nuevo';
  return (
    <Dialog open={state !== null} title={titulo} size="lg" onClose={() => onState(null)}>
      {state && (
        <>
          {state.mode === 'update' && state.recien && (
            <p className={styles.recien} role="status">
              {state.recien}
            </p>
          )}
          <RecordForm
            // Al pasar de crear a editar, el formulario arranca de nuevo con lo guardado.
            key={state.mode === 'update' ? state.trabajo.code : 'nuevo'}
            fields={CAMPOS_TRABAJO}
            mode={state.mode}
            initial={state.mode === 'update' ? state.trabajo : { fecha: todayISO(), ...state.initial }}
            suggestions={{ cliente: (clientes.data?.clientes ?? []).map(etiquetaCliente) }}
            submitLabel="Guardar"
            onSubmit={guardar}
            onCancel={() => onState(null)}
          />
          {state.mode === 'update' && <RecordPhotos code={state.trabajo.code} onChange={() => onChange()} />}
        </>
      )}
    </Dialog>
  );
}

interface BorrarTrabajoProps {
  trabajo: Trabajo | null;
  onClose(): void;
  onDeleted(aviso: string): void;
}

/** Confirmación para borrar un trabajo (con sus fotos y videos). */
export function BorrarTrabajo({ trabajo, onClose, onDeleted }: BorrarTrabajoProps) {
  const { api } = useCore();
  async function borrar(t: Trabajo) {
    await api.delete(`${BASE}/trabajos/${t.code}`);
    onDeleted(`🗑️ ${t.code} borrado`);
  }
  return (
    <Dialog open={trabajo !== null} title={`¿Borrar ${trabajo?.code ?? ''}?`} onClose={onClose}>
      {trabajo && (
        <ConfirmDelete
          description={
            <>
              Trabajo del {formatDate(trabajo.fecha, { year: true })}: <strong>{trabajo.trabajo}</strong>
              {trabajo.cliente && `, de ${trabajo.cliente}`}.
            </>
          }
          onConfirm={() => borrar(trabajo)}
          onCancel={onClose}
        />
      )}
    </Dialog>
  );
}

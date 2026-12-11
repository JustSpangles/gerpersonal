import { formatDate, todayISO, type FieldValues } from '@ger/shared';
import {
  CAMPOS_CLIENTE,
  coincideCliente,
  etiquetaCliente,
  nombreCliente,
  type Cliente,
  type ClienteDetalleResponse,
  type ClienteResponse,
  type ClientesResponse,
} from '@ger/shared/areas/trabajo/clientes.ts';
import type { Trabajo } from '@ger/shared/areas/trabajo/historial.ts';
import { useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm, RecordPhotos } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { BASE, cantidad, useAviso } from './common.ts';
import { BorrarTrabajo, TrabajoCard, TrabajoEditor, type TrabajoEditorState } from './Trabajos.tsx';
import styles from './View.module.css';

/**
 * Pestaña Clientes: la lista (por apellido, con buscador) y la ficha del
 * elegido (`?vista=clientes&c=T3`): sus datos y sus trabajos del historial.
 */

interface ClientesTabProps {
  /** El cliente elegido (código), o vacío. */
  elegido: string;
  onElegir(code: string): void;
}

type Editor = { mode: 'create' } | { mode: 'update'; cliente: Cliente };

export function ClientesTab({ elegido, onElegir }: ClientesTabProps) {
  const { api } = useCore();
  const lista = useApiQuery<ClientesResponse>(`${BASE}/clientes`);
  const [buscar, setBuscar] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Cliente | null>(null);
  const [aviso, setAviso] = useAviso();
  // Sube cada vez que se edita un cliente, para que la ficha se vuelva a pedir.
  const [version, setVersion] = useState(0);

  const recargar = (texto?: string) => {
    if (texto) setAviso(texto);
    lista.reload();
  };

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { cliente } =
      editor.mode === 'create'
        ? await api.post<ClienteResponse>(`${BASE}/clientes`, values)
        : await api.patch<ClienteResponse>(`${BASE}/clientes/${editor.cliente.code}`, values);
    setEditor(null);
    setVersion((v) => v + 1);
    recargar(`✅ ${cliente.code} guardado: ${nombreCliente(cliente)}`);
    onElegir(cliente.code);
  }

  async function borrar(cliente: Cliente) {
    await api.delete(`${BASE}/clientes/${cliente.code}`);
    setABorrar(null);
    if (elegido === cliente.code) onElegir('');
    recargar(`🗑️ ${cliente.code} borrado`);
  }

  if (lista.error && !lista.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer los clientes">
          <p>{lista.error.message}</p>
          <Button onClick={() => recargar()}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  const clientes = lista.data?.clientes ?? [];
  const visibles = clientes.filter((c) => coincideCliente(c, buscar));

  return (
    <>
      <div className={styles.toolbar}>
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
        <Button variant="primary" className={styles.toolbarAction} onClick={() => setEditor({ mode: 'create' })}>
          + Cliente
        </Button>
      </div>

      <div className={styles.split}>
        <Card className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>
              Clientes {lista.data && <span className={styles.count}>{clientes.length}</span>}
            </h3>
          </div>
          {clientes.length > 0 && (
            <input
              className={styles.search}
              type="search"
              value={buscar}
              onChange={(event) => setBuscar(event.target.value)}
              placeholder="Nombre, dirección o teléfono"
              aria-label="Buscar un cliente"
            />
          )}
          {lista.data && clientes.length === 0 && (
            <p className={styles.muted}>
              Todavía no hay clientes. Se anotan con “+ Cliente”, al cargar un trabajo con un cliente nuevo, o por WhatsApp:{' '}
              <strong>cliente Juan - Gómez - Mitre 1234</strong>
            </p>
          )}
          {clientes.length > 0 && visibles.length === 0 && <p className={styles.muted}>Ninguno tiene “{buscar.trim()}”.</p>}
          <ul className={styles.lista}>
            {visibles.map((cliente) => (
              <li key={cliente.code}>
                <button
                  type="button"
                  className={`${styles.fila} ${cliente.code === elegido ? styles.filaElegida : ''}`}
                  onClick={() => onElegir(cliente.code)}
                  aria-current={cliente.code === elegido ? 'true' : undefined}
                >
                  <span className={styles.filaTitulo}>
                    {nombreCliente(cliente)} <span className={styles.code}>{cliente.code}</span>
                  </span>
                  {(cliente.direccion || cliente.telefono) && (
                    <span className={styles.filaDetalle}>{[cliente.direccion, cliente.telefono].filter(Boolean).join(' · ')}</span>
                  )}
                  <span className={styles.filaDetalle}>
                    {cliente.trabajos === 0 ? 'Sin trabajos' : `${cantidad(cliente.trabajos, 'trabajo')} · el último, el ${formatDate(cliente.ultimoTrabajo!)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        {elegido ? (
          <Ficha
            key={`${elegido}-${version}`}
            code={elegido}
            onEdit={(cliente) => setEditor({ mode: 'update', cliente })}
            onDelete={setABorrar}
            onCambio={recargar}
            onCerrar={() => onElegir('')}
          />
        ) : (
          <Card className={styles.card}>
            <EmptyState icon="👤" title="Elegí un cliente">
              <p>Vas a ver sus datos y todos los trabajos que le hiciste.</p>
            </EmptyState>
          </Card>
        )}
      </div>

      <Dialog open={editor !== null} title={editor?.mode === 'update' ? `Editar ${editor.cliente.code}` : 'Cliente nuevo'} onClose={() => setEditor(null)}>
        {editor && (
          <>
            <RecordForm
              fields={CAMPOS_CLIENTE}
              mode={editor.mode}
              initial={editor.mode === 'update' ? editor.cliente : {}}
              submitLabel="Guardar"
              onSubmit={guardar}
              onCancel={() => setEditor(null)}
            />
            {editor.mode === 'update' && <RecordPhotos code={editor.cliente.code} />}
          </>
        )}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                El cliente <strong>{nombreCliente(aBorrar)}</strong>.
                {aBorrar.trabajos > 0 && ` ${aBorrar.trabajos === 1 ? 'Su trabajo queda' : `Sus ${aBorrar.trabajos} trabajos quedan`} en el historial, sin cliente.`}
              </>
            }
            onConfirm={() => borrar(aBorrar)}
            onCancel={() => setABorrar(null)}
          />
        )}
      </Dialog>
    </>
  );
}

interface FichaProps {
  code: string;
  onEdit(cliente: Cliente): void;
  onDelete(cliente: Cliente): void;
  /** Cambió un trabajo: la ficha se recarga sola; la lista (cuántos trabajos tiene cada uno), con esto. */
  onCambio(aviso?: string): void;
  onCerrar(): void;
}

/** La ficha de un cliente: sus datos y sus trabajos, del más nuevo al más viejo. */
function Ficha({ code, onEdit, onDelete, onCambio, onCerrar }: FichaProps) {
  const hoy = todayISO();
  const detalle = useApiQuery<ClienteDetalleResponse>(`${BASE}/clientes/${code}`);
  const [editor, setEditor] = useState<TrabajoEditorState | null>(null);
  const [aBorrar, setABorrar] = useState<Trabajo | null>(null);

  if (detalle.error && !detalle.data) {
    return (
      <Card className={styles.card}>
        <EmptyState icon="⚠️" title={`No se pudo traer ${code}`}>
          <p>{detalle.error.message}</p>
          <Button onClick={onCerrar}>Volver a la lista</Button>
        </EmptyState>
      </Card>
    );
  }
  if (!detalle.data) {
    return (
      <Card className={styles.card}>
        <p className={styles.muted}>Cargando…</p>
      </Card>
    );
  }

  const { cliente, trabajos } = detalle.data;
  return (
    <Card className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h3 className={styles.fichaTitulo}>
            {nombreCliente(cliente)} <span className={styles.code}>{cliente.code}</span>
          </h3>
          {cliente.direccion && <p>📍 {cliente.direccion}</p>}
          {cliente.telefono && <p>📞 {cliente.telefono}</p>}
        </div>
        <div className={styles.fichaActions}>
          <Button size="sm" onClick={() => onEdit(cliente)}>
            Editar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onDelete(cliente)}>
            Borrar
          </Button>
        </div>
      </div>
      {cliente.nota && (
        <div className={styles.bloque}>
          <h4 className={styles.bloqueTitulo}>Info adicional</h4>
          <p className={styles.texto}>{cliente.nota}</p>
        </div>
      )}

      <div className={styles.cardHeader}>
        <h4 className={styles.bloqueTitulo}>
          Trabajos <span className={styles.count}>{trabajos.length}</span>
        </h4>
        <Button size="sm" variant="primary" onClick={() => setEditor({ mode: 'create', initial: { cliente: etiquetaCliente(cliente) } })}>
          + Trabajo para {cliente.nombre}
        </Button>
      </div>
      {trabajos.length === 0 && <p className={styles.muted}>Todavía no tiene trabajos en el historial.</p>}
      <div className={styles.trabajos}>
        {trabajos.map((trabajo) => (
          <TrabajoCard key={trabajo.code} trabajo={trabajo} hoy={hoy} onEdit={() => setEditor({ mode: 'update', trabajo })} onDelete={() => setABorrar(trabajo)} />
        ))}
      </div>

      <TrabajoEditor
        state={editor}
        onState={setEditor}
        onChange={(aviso) => {
          detalle.reload();
          onCambio(aviso);
        }}
      />
      <BorrarTrabajo
        trabajo={aBorrar}
        onClose={() => setABorrar(null)}
        onDeleted={(aviso) => {
          setABorrar(null);
          detalle.reload();
          onCambio(aviso);
        }}
      />
    </Card>
  );
}

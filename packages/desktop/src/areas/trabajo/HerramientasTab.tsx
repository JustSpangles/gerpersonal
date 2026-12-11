import type { FieldValues } from '@ger/shared';
import {
  CAMPOS_HERRAMIENTA,
  type EstadoHerramienta,
  type Herramienta,
  type HerramientaResponse,
  type HerramientasResponse,
} from '@ger/shared/areas/trabajo/herramientas.ts';
import { useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm, RecordPhotos } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { BASE, contiene, errorMessage, useAviso } from './common.ts';
import styles from './View.module.css';

/**
 * Pestaña Herramientas: las que tiene y las que le faltan, cada una con para
 * qué sirve. Una que faltaba pasa a "la tengo" con "✓ La conseguí".
 */

type Editor = { mode: 'create'; estado: EstadoHerramienta } | { mode: 'update'; herramienta: Herramienta };

export function HerramientasTab() {
  const { api } = useCore();
  const lista = useApiQuery<HerramientasResponse>(`${BASE}/herramientas`);
  const [buscar, setBuscar] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Herramienta | null>(null);
  const [aviso, setAviso] = useAviso();

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { herramienta } =
      editor.mode === 'create'
        ? await api.post<HerramientaResponse>(`${BASE}/herramientas`, values)
        : await api.patch<HerramientaResponse>(`${BASE}/herramientas/${editor.herramienta.code}`, values);
    setEditor(null);
    setAviso(`✅ ${herramienta.code} guardada: ${herramienta.nombre} · ${herramienta.estado === 'tengo' ? 'la tenés' : 'te falta'}`);
    lista.reload();
  }

  async function conseguida(herramienta: Herramienta) {
    try {
      await api.post(`${BASE}/herramientas/${herramienta.code}/conseguida`, {});
      setAviso(`✅ ${herramienta.code} conseguida: ${herramienta.nombre}`);
    } catch (reason) {
      setAviso(`⚠️ ${errorMessage(reason)}`);
    }
    lista.reload();
  }

  async function borrar(herramienta: Herramienta) {
    await api.delete(`${BASE}/herramientas/${herramienta.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${herramienta.code} borrada`);
    lista.reload();
  }

  if (lista.error && !lista.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer las herramientas">
          <p>{lista.error.message}</p>
          <Button onClick={lista.reload}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  const filtrar = (herramientas: readonly Herramienta[]) => herramientas.filter((h) => contiene(buscar, h.nombre, h.usos, h.nota));
  const tengo = lista.data?.tengo ?? [];
  const faltan = lista.data?.faltan ?? [];
  const hayAlguna = tengo.length + faltan.length > 0;

  const columna = (titulo: string, estado: EstadoHerramienta, todas: readonly Herramienta[], vacia: string) => {
    const visibles = filtrar(todas);
    return (
      <Card className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>
            {titulo} {lista.data && <span className={styles.count}>{todas.length}</span>}
          </h3>
          <Button size="sm" onClick={() => setEditor({ mode: 'create', estado })}>
            + {estado === 'tengo' ? 'La tengo' : 'Me falta'}
          </Button>
        </div>
        {lista.data && todas.length === 0 && <p className={styles.muted}>{vacia}</p>}
        {todas.length > 0 && visibles.length === 0 && <p className={styles.muted}>Ninguna tiene “{buscar.trim()}”.</p>}
        <ul className={styles.lista}>
          {visibles.map((herramienta) => (
            <li key={herramienta.code} className={styles.herramienta}>
              <div className={styles.herramientaTexto}>
                <p className={styles.filaTitulo}>
                  {herramienta.nombre} <span className={styles.code}>{herramienta.code}</span>
                </p>
                {herramienta.usos && <p className={styles.texto}>Para: {herramienta.usos}</p>}
                {herramienta.nota && <p className={`${styles.texto} ${styles.muted}`}>{herramienta.nota}</p>}
              </div>
              <div className={styles.herramientaActions}>
                {herramienta.estado === 'falta' && (
                  <Button size="sm" variant="primary" onClick={() => void conseguida(herramienta)}>
                    ✓ La conseguí
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setEditor({ mode: 'update', herramienta })} aria-label={`Editar ${herramienta.code}`}>
                  Editar
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setABorrar(herramienta)} aria-label={`Borrar ${herramienta.code}`}>
                  Borrar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    );
  };

  return (
    <>
      <div className={styles.toolbar}>
        {hayAlguna && (
          <input
            className={styles.search}
            type="search"
            value={buscar}
            onChange={(event) => setBuscar(event.target.value)}
            placeholder="Buscar una herramienta o para qué sirve"
            aria-label="Buscar una herramienta"
          />
        )}
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
      </div>

      <div className={styles.columnas}>
        {columna('Las que tengo', 'tengo', tengo, 'Todavía no anotaste ninguna. Por WhatsApp: herramienta llave Stillson - cañerías y uniones')}
        {columna('Me faltan', 'falta', faltan, 'No te falta ninguna. Por WhatsApp: me falta detector de fugas - buscar pérdidas')}
      </div>

      <Dialog
        open={editor !== null}
        title={editor?.mode === 'update' ? `Editar ${editor.herramienta.code}` : editor?.estado === 'falta' ? 'Herramienta que te falta' : 'Herramienta nueva'}
        onClose={() => setEditor(null)}
      >
        {editor && (
          <>
            <RecordForm
              fields={CAMPOS_HERRAMIENTA}
              mode={editor.mode}
              initial={editor.mode === 'update' ? editor.herramienta : { estado: editor.estado }}
              submitLabel="Guardar"
              onSubmit={guardar}
              onCancel={() => setEditor(null)}
            />
            {editor.mode === 'update' && <RecordPhotos code={editor.herramienta.code} />}
          </>
        )}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                La herramienta <strong>{aBorrar.nombre}</strong> ({aBorrar.estado === 'tengo' ? 'la tenés' : 'te falta'}).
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

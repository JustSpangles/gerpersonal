import { normalizeText, type FieldValues } from '@ger/shared';
import type { HerramientasResponse } from '@ger/shared/areas/trabajo/herramientas.ts';
import {
  CAMPOS_PROCEDIMIENTO,
  herramientasDe,
  pasosDe,
  type Procedimiento,
  type ProcedimientoResponse,
  type ProcedimientosResponse,
} from '@ger/shared/areas/trabajo/procedimientos.ts';
import { useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm, RecordPhotos } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { BASE, cantidad, contiene, useAviso } from './common.ts';
import styles from './View.module.css';

/**
 * Pestaña Procedimientos: la lista (por título, con buscador) y el elegido
 * (`?vista=procedimientos&p=T5`) para leerlo cómodo: detalles, herramientas
 * (marcando las que tiene y las que le faltan) y el paso a paso numerado.
 */

interface ProcedimientosTabProps {
  /** El procedimiento elegido (código), o vacío. */
  elegido: string;
  onElegir(code: string): void;
}

type Editor = { mode: 'create' } | { mode: 'update'; procedimiento: Procedimiento };

export function ProcedimientosTab({ elegido, onElegir }: ProcedimientosTabProps) {
  const { api } = useCore();
  const lista = useApiQuery<ProcedimientosResponse>(`${BASE}/procedimientos`);
  const herramientas = useApiQuery<HerramientasResponse>(`${BASE}/herramientas`);
  const [buscar, setBuscar] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Procedimiento | null>(null);
  const [aviso, setAviso] = useAviso();

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { procedimiento } =
      editor.mode === 'create'
        ? await api.post<ProcedimientoResponse>(`${BASE}/procedimientos`, values)
        : await api.patch<ProcedimientoResponse>(`${BASE}/procedimientos/${editor.procedimiento.code}`, values);
    setEditor(null);
    setAviso(`✅ ${procedimiento.code} guardado: ${procedimiento.titulo}`);
    lista.reload();
    onElegir(procedimiento.code);
  }

  async function borrar(procedimiento: Procedimiento) {
    await api.delete(`${BASE}/procedimientos/${procedimiento.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${procedimiento.code} borrado`);
    if (elegido === procedimiento.code) onElegir('');
    lista.reload();
  }

  if (lista.error && !lista.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer los procedimientos">
          <p>{lista.error.message}</p>
          <Button onClick={lista.reload}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  const procedimientos = lista.data?.procedimientos ?? [];
  const visibles = procedimientos.filter((p) => contiene(buscar, p.titulo, p.detalles, p.pasos, p.herramientas));
  const actual = procedimientos.find((p) => p.code === elegido);

  /** Qué se sabe de una herramienta que usa: la tiene, le falta, o no está anotada. */
  const estados = new Map<string, 'tengo' | 'falta'>();
  for (const h of herramientas.data?.tengo ?? []) estados.set(normalizeText(h.nombre), 'tengo');
  for (const h of herramientas.data?.faltan ?? []) estados.set(normalizeText(h.nombre), 'falta');

  return (
    <>
      <div className={styles.toolbar}>
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
        <Button variant="primary" className={styles.toolbarAction} onClick={() => setEditor({ mode: 'create' })}>
          + Procedimiento
        </Button>
      </div>

      <div className={styles.split}>
        <Card className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>
              Procedimientos {lista.data && <span className={styles.count}>{procedimientos.length}</span>}
            </h3>
          </div>
          {procedimientos.length > 0 && (
            <input
              className={styles.search}
              type="search"
              value={buscar}
              onChange={(event) => setBuscar(event.target.value)}
              placeholder="Buscar en títulos y pasos"
              aria-label="Buscar un procedimiento"
            />
          )}
          {lista.data && procedimientos.length === 0 && (
            <p className={styles.muted}>Todavía no anotaste ninguno. Con “+ Procedimiento” cargás el paso a paso, un paso por renglón.</p>
          )}
          {procedimientos.length > 0 && visibles.length === 0 && <p className={styles.muted}>Ninguno tiene “{buscar.trim()}”.</p>}
          <ul className={styles.lista}>
            {visibles.map((p) => (
              <li key={p.code}>
                <button
                  type="button"
                  className={`${styles.fila} ${p.code === elegido ? styles.filaElegida : ''}`}
                  onClick={() => onElegir(p.code)}
                  aria-current={p.code === elegido ? 'true' : undefined}
                >
                  <span className={styles.filaTitulo}>
                    {p.titulo} <span className={styles.code}>{p.code}</span>
                  </span>
                  <span className={styles.filaDetalle}>{pasosDe(p).length > 0 ? cantidad(pasosDe(p).length, 'paso') : 'Sin paso a paso'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        {actual ? (
          <Card className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.fichaTitulo}>
                {actual.titulo} <span className={styles.code}>{actual.code}</span>
              </h3>
              <div className={styles.fichaActions}>
                <Button size="sm" onClick={() => setEditor({ mode: 'update', procedimiento: actual })}>
                  Editar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setABorrar(actual)}>
                  Borrar
                </Button>
              </div>
            </div>

            {actual.detalles && <p className={styles.texto}>{actual.detalles}</p>}

            {herramientasDe(actual).length > 0 && (
              <div className={styles.bloque}>
                <h4 className={styles.bloqueTitulo}>Herramientas</h4>
                <ul className={styles.chips}>
                  {herramientasDe(actual).map((nombre) => {
                    const estado = estados.get(normalizeText(nombre));
                    return (
                      <li key={nombre} className={`${styles.chip} ${estado === 'falta' ? styles.chipFalta : ''}`}>
                        {estado === 'tengo' && '✓ '}
                        {nombre}
                        {estado === 'falta' && ' · te falta'}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className={styles.bloque}>
              <h4 className={styles.bloqueTitulo}>Paso a paso</h4>
              {pasosDe(actual).length > 0 ? (
                <ol className={styles.pasos}>
                  {pasosDe(actual).map((paso, i) => (
                    <li key={i}>{paso}</li>
                  ))}
                </ol>
              ) : (
                <p className={styles.muted}>Todavía no tiene pasos. Sumalos con “Editar”, uno por renglón.</p>
              )}
            </div>

            <RecordPhotos key={actual.code} code={actual.code} />
          </Card>
        ) : (
          <Card className={styles.card}>
            <EmptyState icon="📋" title={elegido && lista.data ? `No existe el procedimiento ${elegido}` : 'Elegí un procedimiento'}>
              <p>Vas a ver los detalles, las herramientas y el paso a paso.</p>
            </EmptyState>
          </Card>
        )}
      </div>

      <Dialog
        open={editor !== null}
        title={editor?.mode === 'update' ? `Editar ${editor.procedimiento.code}` : 'Procedimiento nuevo'}
        size="lg"
        onClose={() => setEditor(null)}
      >
        {editor && (
          <RecordForm
            fields={CAMPOS_PROCEDIMIENTO}
            mode={editor.mode}
            initial={editor.mode === 'update' ? editor.procedimiento : {}}
            submitLabel="Guardar"
            onSubmit={guardar}
            onCancel={() => setEditor(null)}
          />
        )}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                El procedimiento <strong>{aBorrar.titulo}</strong>
                {pasosDe(aBorrar).length > 0 && `, con ${cantidad(pasosDe(aBorrar).length, 'paso')}`}.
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

import { formatDate, formatMonth, monthOf, todayISO } from '@ger/shared';
import type { ClientesResponse } from '@ger/shared/areas/trabajo/clientes.ts';
import type { Trabajo, TrabajosResponse } from '@ger/shared/areas/trabajo/historial.ts';
import { useState } from 'react';
import { Button, Card, EmptyState, Stat } from '../../components/index.ts';
import { useApiQuery } from '../../core/useApi.ts';
import { BASE, contiene, useAviso } from './common.ts';
import { BorrarTrabajo, TrabajoCard, TrabajoEditor, type TrabajoEditorState } from './Trabajos.tsx';
import styles from './View.module.css';

/**
 * Pestaña Historial: los trabajos hechos, del más nuevo al más viejo y
 * agrupados por mes, con fecha, cliente, qué se hizo, comentarios, fotos y
 * videos. Se filtran escribiendo (trabajo, comentarios o cliente).
 */

interface HistorialTabProps {
  /** Abre la ficha de un cliente. */
  onCliente(code: string): void;
}

/** Los trabajos agrupados por mes (`AAAA-MM`), en el mismo orden. */
function porMes(trabajos: readonly Trabajo[]): [string, Trabajo[]][] {
  const grupos = new Map<string, Trabajo[]>();
  for (const trabajo of trabajos) {
    const mes = monthOf(trabajo.fecha);
    grupos.set(mes, [...(grupos.get(mes) ?? []), trabajo]);
  }
  return [...grupos];
}

export function HistorialTab({ onCliente }: HistorialTabProps) {
  const hoy = todayISO();
  const lista = useApiQuery<TrabajosResponse>(`${BASE}/trabajos`);
  const clientes = useApiQuery<ClientesResponse>(`${BASE}/clientes`);
  const [buscar, setBuscar] = useState('');
  const [editor, setEditor] = useState<TrabajoEditorState | null>(null);
  const [aBorrar, setABorrar] = useState<Trabajo | null>(null);
  const [aviso, setAviso] = useAviso();

  const recargar = (texto?: string) => {
    if (texto) setAviso(texto);
    lista.reload();
    clientes.reload();
  };

  if (lista.error && !lista.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer los trabajos">
          <p>{lista.error.message}</p>
          <Button onClick={() => recargar()}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  const trabajos = lista.data?.trabajos ?? [];
  const visibles = trabajos.filter((t) => contiene(buscar, t.trabajo, t.comentarios, t.cliente));
  const esteMes = trabajos.filter((t) => monthOf(t.fecha) === monthOf(hoy)).length;
  const cargado = lista.data !== undefined;

  return (
    <>
      <div className={styles.toolbar}>
        <input
          className={styles.search}
          type="search"
          value={buscar}
          onChange={(event) => setBuscar(event.target.value)}
          placeholder="Buscar un trabajo o un cliente"
          aria-label="Buscar en el historial"
        />
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
        <Button variant="primary" className={styles.toolbarAction} onClick={() => setEditor({ mode: 'create' })}>
          + Trabajo
        </Button>
      </div>

      <div className={styles.stats}>
        <Stat label="Trabajos" value={cargado ? trabajos.length : '…'} detail={trabajos[0] && `El último, el ${formatDate(trabajos[0].fecha, { year: !trabajos[0].fecha.startsWith(hoy.slice(0, 4)) })}`} />
        <Stat label="Este mes" value={cargado ? esteMes : '…'} />
        <Stat label="Clientes" value={clientes.data ? clientes.data.clientes.length : '…'} />
      </div>

      <Card className={styles.card}>
        {cargado && trabajos.length === 0 && (
          <EmptyState icon="🔧" title="Todavía no anotaste ningún trabajo">
            <p>
              Anotalo con “+ Trabajo” o por WhatsApp: <strong>trabajo cambio de flexible - Gómez - pérdida en la cocina</strong>
            </p>
          </EmptyState>
        )}
        {trabajos.length > 0 && visibles.length === 0 && <p className={styles.muted}>Ningún trabajo tiene “{buscar.trim()}”.</p>}
        {porMes(visibles).map(([mes, delMes]) => (
          <section key={mes} className={styles.mes}>
            <h3 className={styles.mesTitulo}>
              {capitalizar(formatMonth(mes))} <span className={styles.count}>{delMes.length}</span>
            </h3>
            <div className={styles.trabajos}>
              {delMes.map((trabajo) => (
                <TrabajoCard
                  key={trabajo.code}
                  trabajo={trabajo}
                  hoy={hoy}
                  onEdit={() => setEditor({ mode: 'update', trabajo })}
                  onDelete={() => setABorrar(trabajo)}
                  onCliente={onCliente}
                />
              ))}
            </div>
          </section>
        ))}
      </Card>

      <TrabajoEditor state={editor} onState={setEditor} onChange={recargar} />
      <BorrarTrabajo
        trabajo={aBorrar}
        onClose={() => setABorrar(null)}
        onDeleted={(texto) => {
          setABorrar(null);
          recargar(texto);
        }}
      />
    </>
  );
}

const capitalizar = (texto: string) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;

import { formatDate, todayISO, type FieldValues } from '@ger/shared';
import {
  CAMPOS_PESO,
  type PesoCorporal,
  type PesoResponse,
  type PesosResponse,
  type ResumenPeso,
} from '@ger/shared/areas/gimnasio/registros.ts';
import { useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm, RecordPhotos, Stat } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { BodyweightChart } from './charts.tsx';
import { BASE, resumen, useAviso } from './common.ts';
import styles from './View.module.css';

/** Pestaña Peso: el último, cuánto cambió, el gráfico y el historial. */

type Editor = { mode: 'create' } | { mode: 'update'; peso: PesoCorporal };

const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const kg = (value: number) => `${number.format(value)} kg`;

/** `-2,5 kg`, `+1 kg` o `0 kg`. */
function diferencia(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${kg(Math.abs(rounded))}`;
}

export function PesoTab() {
  const { api } = useCore();
  const lista = useApiQuery<PesosResponse>(`${BASE}/pesos`);
  // El primero y el último de todos (la lista tiene límite).
  const resumenPeso = useApiQuery<ResumenPeso>(`${BASE}/resumen-peso`);
  const recargar = () => {
    lista.reload();
    resumenPeso.reload();
  };
  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<PesoCorporal | null>(null);
  const [aviso, setAviso] = useAviso();

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { peso } =
      editor.mode === 'create'
        ? await api.post<PesoResponse>(`${BASE}/pesos`, values)
        : await api.patch<PesoResponse>(`${BASE}/pesos/${editor.peso.code}`, values);
    setEditor(null);
    setAviso(`✅ ${peso.code} guardado: ${resumen(CAMPOS_PESO, peso)}`);
    recargar();
  }

  async function borrar(peso: PesoCorporal) {
    await api.delete(`${BASE}/pesos/${peso.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${peso.code} borrado`);
    recargar();
  }

  if (lista.error && !lista.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer los datos">
          <p>{lista.error.message}</p>
          <Button onClick={recargar}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  // La lista viene del más nuevo al más viejo.
  const pesos = lista.data?.pesos ?? [];
  const { primero, ultimo, cantidad } = resumenPeso.data ?? { primero: null, ultimo: null, cantidad: 0 };
  const cargado = resumenPeso.data !== undefined;

  return (
    <>
      <div className={styles.toolbar}>
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
        <Button variant="primary" className={styles.toolbarAction} onClick={() => setEditor({ mode: 'create' })}>
          + Peso
        </Button>
      </div>

      <div className={styles.stats}>
        <Stat label="Último peso" value={ultimo ? kg(ultimo.peso) : cargado ? '—' : '…'} detail={ultimo && `El ${formatDate(ultimo.fecha, { year: true })}`} />
        <Stat
          label="Cambio"
          value={ultimo && primero && cantidad > 1 ? diferencia(ultimo.peso - primero.peso) : cargado ? '—' : '…'}
          detail={primero && cantidad > 1 ? `Desde el ${formatDate(primero.fecha, { year: true })} (${kg(primero.peso)})` : undefined}
        />
        <Stat label="Registros" value={cargado ? cantidad : '…'} />
      </div>

      <Card className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Peso corporal</h3>
            <p className={styles.cardSubtitle}>En kg, cada vez que te pesaste</p>
          </div>
        </div>
        {pesos.length > 0 ? (
          <BodyweightChart pesos={pesos} />
        ) : (
          lista.data && (
            <EmptyState icon="⚖️" title="Todavía no te pesaste">
              <p>Anotalo con “+ Peso” o por WhatsApp: peso 80,5.</p>
            </EmptyState>
          )
        )}
      </Card>

      {pesos.length > 0 && (
        <Card className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>Historial</h3>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Fecha</th>
                <th scope="col">Peso</th>
                <th scope="col">Nota</th>
                <th scope="col">
                  <span className={styles.hidden}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pesos.map((peso) => (
                <tr key={peso.code}>
                  <td className={styles.code}>{peso.code}</td>
                  <td>{formatDate(peso.fecha, { year: true })}</td>
                  <td className={styles.strong}>{kg(peso.peso)}</td>
                  <td className={styles.note}>{peso.nota}</td>
                  <td className={styles.actions}>
                    <Button variant="ghost" size="sm" onClick={() => setEditor({ mode: 'update', peso })} aria-label={`Editar ${peso.code}`}>
                      Editar
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setABorrar(peso)} aria-label={`Borrar ${peso.code}`}>
                      Borrar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={editor !== null} title={editor?.mode === 'update' ? `Editar ${editor.peso.code}` : 'Nuevo peso'} onClose={() => setEditor(null)}>
        {editor && (
          <RecordForm
            fields={CAMPOS_PESO}
            mode={editor.mode}
            initial={editor.mode === 'update' ? editor.peso : { fecha: todayISO() }}
            submitLabel="Guardar"
            onSubmit={guardar}
            onCancel={() => setEditor(null)}
          />
        )}
        {editor?.mode === 'update' && <RecordPhotos code={editor.peso.code} />}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                Peso de <strong>{resumen(CAMPOS_PESO, aBorrar)}</strong>.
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

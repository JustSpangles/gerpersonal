import { addMonths, formatDate, formatFieldValue, formatMonth, isValidMonth, monthOf, monthRange, todayISO, type FieldValues } from '@ger/shared';
import {
  CAMPOS_EJERCICIO,
  describirSerie,
  textoNuevoRecord,
  type Ejercicio,
  type EjercicioResponse,
  type EjerciciosResponse,
  type EvolucionResponse,
  type NombresResponse,
  type RecordsResponse,
} from '@ger/shared/areas/gimnasio/registros.ts';
import { useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm, RecordPhotos, SelectField } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { ExerciseChart } from './charts.tsx';
import { BASE, diaLargo, resumen, useAviso } from './common.ts';
import { ejercicioDelGrafico } from './seleccion.ts';
import styles from './View.module.css';

/** Pestaña Ejercicios: récords, evolución del ejercicio elegido e historial de un mes. */

type Editor = { mode: 'create' } | { mode: 'update'; ejercicio: Ejercicio };

const campo = (key: string) => CAMPOS_EJERCICIO.find((field) => field.key === key)!;

interface EjerciciosTabProps {
  /** `mes` (AAAA-MM) y `ejercicio` (el del gráfico), de la ruta. */
  query: Record<string, string>;
  setQuery(next: Record<string, string>): void;
}

export function EjerciciosTab({ query, setQuery }: EjerciciosTabProps) {
  const { api } = useCore();
  const hoy = todayISO();
  const mesActual = monthOf(hoy);
  const mes = query.mes && isValidMonth(query.mes) ? query.mes : mesActual;
  const { desde, hasta } = monthRange(mes);

  const records = useApiQuery<RecordsResponse>(`${BASE}/records`);
  const nombres = useApiQuery<NombresResponse>(`${BASE}/nombres`);
  const lista = useApiQuery<EjerciciosResponse>(`${BASE}/ejercicios?desde=${desde}&hasta=${hasta}`);

  // El del gráfico: el elegido si todavía existe o, si no, el del récord más reciente.
  const elegido = ejercicioDelGrafico(query.ejercicio || undefined, nombres.data?.nombres, records.data?.records ?? []);
  const evolucion = useApiQuery<EvolucionResponse>(elegido ? `${BASE}/evolucion?ejercicio=${encodeURIComponent(elegido)}` : null);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Ejercicio | null>(null);
  const [aviso, setAviso] = useAviso();

  const irAMes = (m: string) => setQuery({ ...query, mes: m === mesActual ? '' : m });
  const elegir = (ejercicio: string) => setQuery({ ...query, ejercicio });
  const recargar = () => {
    records.reload();
    nombres.reload();
    lista.reload();
    evolucion.reload();
  };

  async function guardar(values: FieldValues) {
    if (!editor) return;
    if (editor.mode === 'create') {
      const { ejercicio, nuevoRecord } = await api.post<EjercicioResponse>(`${BASE}/ejercicios`, values);
      setAviso([`✅ ${ejercicio.code} guardado: ${resumen(CAMPOS_EJERCICIO, ejercicio)}`, nuevoRecord && textoNuevoRecord(nuevoRecord)].filter(Boolean).join(' · '));
      // Se ve en el historial y en el gráfico.
      setQuery({ ...query, mes: monthOf(ejercicio.fecha) === mesActual ? '' : monthOf(ejercicio.fecha), ejercicio: ejercicio.ejercicio });
    } else {
      const { ejercicio } = await api.patch<EjercicioResponse>(`${BASE}/ejercicios/${editor.ejercicio.code}`, values);
      setAviso(`✅ ${ejercicio.code} guardado: ${resumen(CAMPOS_EJERCICIO, ejercicio)}`);
      // Si le cambió la fecha a otro mes, se va a ese mes para seguir viéndolo (como en Finanzas).
      if (monthOf(ejercicio.fecha) !== mes) irAMes(monthOf(ejercicio.fecha));
    }
    setEditor(null);
    recargar();
  }

  async function borrar(ejercicio: Ejercicio) {
    await api.delete(`${BASE}/ejercicios/${ejercicio.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${ejercicio.code} borrado`);
    recargar();
  }

  const error = records.error ?? lista.error;
  if (error && !records.data) {
    return (
      <Card>
        <EmptyState icon="⚠️" title="No se pudieron traer los datos">
          <p>{error.message}</p>
          <Button onClick={recargar}>Reintentar</Button>
        </EmptyState>
      </Card>
    );
  }

  const ejercicios = lista.data?.ejercicios ?? [];
  // Por día, del más nuevo al más viejo; dentro del día, en el orden en que se hicieron.
  const dias = [...new Set(ejercicios.map((e) => e.fecha))].map((fecha) => ({
    fecha,
    ejercicios: ejercicios.filter((e) => e.fecha === fecha).reverse(),
  }));
  const conPeso = evolucion.data?.dias.some((dia) => dia.pesoMax !== null) ?? true;

  return (
    <>
      <div className={styles.toolbar}>
        {aviso && (
          <p className={styles.aviso} role="status">
            {aviso}
          </p>
        )}
        <Button variant="primary" className={styles.toolbarAction} onClick={() => setEditor({ mode: 'create' })}>
          + Ejercicio
        </Button>
      </div>

      <div className={styles.split}>
        <Card className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Récords</h3>
              <p className={styles.cardSubtitle}>La mejor serie de cada ejercicio. Tocá uno para ver su evolución.</p>
            </div>
          </div>
          {records.data && records.data.records.length > 0 ? (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Ejercicio</th>
                  <th scope="col">Mejor serie</th>
                  <th scope="col">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {records.data.records.map((record) => (
                  <tr key={record.ejercicio} className={record.ejercicio === evolucion.data?.ejercicio ? styles.selected : undefined}>
                    <td>
                      <button type="button" className={styles.linkButton} onClick={() => elegir(record.ejercicio)}>
                        {record.ejercicio}
                      </button>
                    </td>
                    <td className={styles.strong}>{describirSerie(record)}</td>
                    <td className={styles.muted}>
                      {formatDate(record.fecha)} · {record.code}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={styles.muted}>{records.data ? 'Todavía no hay ejercicios.' : '…'}</p>
          )}
        </Card>

        <Card className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Evolución{evolucion.data && `: ${evolucion.data.ejercicio}`}</h3>
              <p className={styles.cardSubtitle}>{conPeso ? 'El peso más alto de cada día' : 'Las repeticiones más altas de cada día (sin peso)'}</p>
            </div>
            {nombres.data && nombres.data.nombres.length > 0 && (
              <div className={styles.picker}>
                <SelectField
                  label="Ejercicio"
                  value={elegido}
                  options={nombres.data.nombres.map((nombre) => ({ value: nombre, label: nombre }))}
                  onChange={elegir}
                />
              </div>
            )}
          </div>
          {evolucion.data && evolucion.data.dias.length > 0 ? (
            <ExerciseChart dias={evolucion.data.dias} />
          ) : (
            <p className={styles.muted}>{elegido ? (evolucion.data ? `Sin datos de ${elegido}.` : '…') : 'Anotá un ejercicio para ver cómo progresa.'}</p>
          )}
        </Card>
      </div>

      <Card className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Historial</h3>
            <p className={styles.cardSubtitle}>{lista.data ? `${ejercicios.length} ${ejercicios.length === 1 ? 'ejercicio' : 'ejercicios'} en ${formatMonth(mes)}` : '…'}</p>
          </div>
          <div className={styles.monthNav}>
            <Button variant="ghost" size="sm" onClick={() => irAMes(addMonths(mes, -1))} aria-label="Mes anterior">
              ‹
            </Button>
            <span className={styles.month}>{formatMonth(mes)}</span>
            <Button variant="ghost" size="sm" onClick={() => irAMes(addMonths(mes, 1))} aria-label="Mes siguiente">
              ›
            </Button>
            {mes !== mesActual && (
              <Button variant="ghost" size="sm" onClick={() => irAMes(mesActual)}>
                Ir a este mes
              </Button>
            )}
          </div>
        </div>
        {lista.error && (
          <div className={styles.errorRow} role="alert">
            <span>No se pudo traer el historial: {lista.error.message}</span>
            <Button size="sm" onClick={lista.reload}>
              Reintentar
            </Button>
          </div>
        )}
        {dias.length > 0 ? (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Ejercicio</th>
                <th scope="col">Series</th>
                <th scope="col">Peso</th>
                <th scope="col" title="Cómo lo sentiste, del 1 al 10 (10 = lo más difícil)">
                  Dificultad
                </th>
                <th scope="col">Nota</th>
                <th scope="col">
                  <span className={styles.hidden}>Acciones</span>
                </th>
              </tr>
            </thead>
            {dias.map((dia) => (
              <tbody key={dia.fecha}>
                <tr className={styles.dayRow}>
                  <th scope="rowgroup" colSpan={7}>
                    {diaLargo(dia.fecha)}
                  </th>
                </tr>
                {dia.ejercicios.map((e) => (
                  <tr key={e.code}>
                    <td className={styles.code}>{e.code}</td>
                    <td>{e.ejercicio}</td>
                    <td className={styles.strong}>{formatFieldValue(campo('series'), e.series)}</td>
                    <td>{e.peso ? formatFieldValue(campo('peso'), e.peso) : <span className={styles.muted}>con el cuerpo</span>}</td>
                    <td>
                      {e.dificultad !== null && (
                        <span className={styles.difficulty} title={`Dificultad ${e.dificultad} de 10`}>
                          {e.dificultad}
                          <span className={styles.muted}>/10</span>
                        </span>
                      )}
                    </td>
                    <td className={styles.note}>{e.nota}</td>
                    <td className={styles.actions}>
                      <Button variant="ghost" size="sm" onClick={() => setEditor({ mode: 'update', ejercicio: e })} aria-label={`Editar ${e.code}`}>
                        Editar
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setABorrar(e)} aria-label={`Borrar ${e.code}`}>
                        Borrar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        ) : (
          lista.data && (
            <EmptyState icon="🏋️" title={`Sin ejercicios en ${formatMonth(mes)}`}>
              <p>Anotá uno con “+ Ejercicio” o por WhatsApp: hice press banca - 3x10 - 60.</p>
            </EmptyState>
          )
        )}
      </Card>

      <Dialog open={editor !== null} title={editor?.mode === 'update' ? `Editar ${editor.ejercicio.code}` : 'Nuevo ejercicio'} onClose={() => setEditor(null)}>
        {editor && (
          <RecordForm
            fields={CAMPOS_EJERCICIO}
            mode={editor.mode}
            initial={editor.mode === 'update' ? editor.ejercicio : { fecha: hoy }}
            suggestions={{ ejercicio: nombres.data?.nombres ?? [] }}
            submitLabel="Guardar"
            onSubmit={guardar}
            onCancel={() => setEditor(null)}
          />
        )}
        {editor?.mode === 'update' && <RecordPhotos code={editor.ejercicio.code} />}
      </Dialog>

      <Dialog open={aBorrar !== null} title={`¿Borrar ${aBorrar?.code ?? ''}?`} onClose={() => setABorrar(null)}>
        {aBorrar && (
          <ConfirmDelete
            description={
              <>
                Ejercicio <strong>{resumen(CAMPOS_EJERCICIO, aBorrar)}</strong>.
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

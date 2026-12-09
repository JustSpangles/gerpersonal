import {
  addDays,
  addMonths,
  daysBetween,
  formatDate,
  formatMoney,
  formatMonth,
  isValidISODate,
  isValidMonth,
  monthOf,
  monthRange,
  todayISO,
  weekday,
  type FieldValues,
} from '@ger/shared';
import {
  CAMPOS_EVENTO,
  itemsDelDia,
  nombreItem,
  type Evento,
  type EventoResponse,
  type EventosResponse,
  type ItemDia,
} from '@ger/shared/areas/calendario/eventos.ts';
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, ConfirmDelete, Dialog, EmptyState, RecordForm } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { useApiQuery } from '../../core/useApi.ts';
import { areaRoute, navigate } from '../../router.ts';
import { AreaLayout } from '../AreaLayout.tsx';
import type { AreaViewProps } from '../types.ts';
import styles from './View.module.css';

/**
 * Calendario: el mes en una grilla (`#/area/calendario?mes=2026-12&dia=2026-12-19`)
 * con lo de cada día, y al costado el día elegido y lo que viene. Los pagos
 * de cuotas del mismo día se ven juntos como "Pago de cuotas".
 */

const BASE = '/areas/calendario';
const DIAS_SEMANA = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
/** Cuántas cosas se ven en un día de la grilla antes de "+N más". */
const MAX_EN_DIA = 3;
const AVISO_TEXTO: Record<Evento['aviso'], string | null> = { no: null, '3': '🔔 3 días antes', '7': '🔔 7 y 3 días antes' };

type Editor = { mode: 'create'; fecha: string } | { mode: 'update'; evento: Evento };

/** Las fechas de la grilla del mes: de lunes a domingo, semanas enteras. */
function diasDeLaGrilla(mes: string): string[] {
  const { desde, hasta } = monthRange(mes);
  const lunes = (iso: string) => addDays(iso, -((['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'].indexOf(weekday(iso)) + 7) % 7));
  const inicio = lunes(desde);
  const total = Math.ceil((daysBetween(inicio, hasta) + 1) / 7) * 7;
  return Array.from({ length: total }, (_, i) => addDays(inicio, i));
}

function capitalizar(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function CalendarioView({ area, query }: AreaViewProps) {
  const { api } = useCore();
  const hoy = todayISO();
  const mes = query.mes && isValidMonth(query.mes) ? query.mes : monthOf(hoy);
  const dia = query.dia && isValidISODate(query.dia) ? query.dia : monthOf(hoy) === mes ? hoy : `${mes}-01`;
  const grilla = useMemo(() => diasDeLaGrilla(mes), [mes]);

  const delMes = useApiQuery<EventosResponse>(`${BASE}/eventos?desde=${grilla[0]}&hasta=${grilla.at(-1)}`);
  const proximos = useApiQuery<EventosResponse>(`${BASE}/eventos?desde=${hoy}&hasta=${addDays(hoy, 60)}&limit=30`);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [aBorrar, setABorrar] = useState<Evento | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(timer);
  }, [aviso]);

  const ir = (next: { mes?: string; dia?: string }) => {
    const nuevoMes = next.mes ?? mes;
    const q: Record<string, string> = {};
    if (nuevoMes !== monthOf(hoy)) q.mes = nuevoMes;
    if (next.dia) q.dia = next.dia;
    navigate(areaRoute(area.id, q));
  };
  const recargar = () => {
    delMes.reload();
    proximos.reload();
  };

  const porDia = useMemo(() => {
    const map = new Map<string, Evento[]>();
    for (const e of delMes.data?.eventos ?? []) map.set(e.fecha, [...(map.get(e.fecha) ?? []), e]);
    return map;
  }, [delMes.data]);

  async function guardar(values: FieldValues) {
    if (!editor) return;
    const { evento } =
      editor.mode === 'create'
        ? await api.post<EventoResponse>(`${BASE}/eventos`, values)
        : await api.patch<EventoResponse>(`${BASE}/eventos/${editor.evento.code}`, values);
    setEditor(null);
    setAviso(`✅ ${evento.code} guardado: ${evento.titulo} · ${formatDate(evento.fecha)}${evento.hora ? ` ${evento.hora}` : ''}`);
    ir({ mes: monthOf(evento.fecha), dia: evento.fecha });
    recargar();
  }

  async function borrar(evento: Evento) {
    await api.delete(`${BASE}/eventos/${evento.code}`);
    setABorrar(null);
    setAviso(`🗑️ ${evento.code} borrado`);
    recargar();
  }

  const error = delMes.error ?? proximos.error;
  const delDia = itemsDelDia(porDia.get(dia) ?? []);

  return (
    <AreaLayout area={area} subtitle={`Eventos y responsabilidades · códigos ${area.prefix}1, ${area.prefix}2…`}>
      <div className={styles.page}>
        <div className={styles.toolbar}>
          <div className={styles.monthNav}>
            <Button variant="ghost" onClick={() => ir({ mes: addMonths(mes, -1) })} aria-label="Mes anterior">
              ‹
            </Button>
            <h2 className={styles.month}>{capitalizar(formatMonth(mes))}</h2>
            <Button variant="ghost" onClick={() => ir({ mes: addMonths(mes, 1) })} aria-label="Mes siguiente">
              ›
            </Button>
            {(mes !== monthOf(hoy) || dia !== hoy) && (
              <Button variant="ghost" size="sm" onClick={() => ir({ mes: monthOf(hoy), dia: hoy })}>
                Hoy
              </Button>
            )}
          </div>
          {aviso && (
            <p className={styles.aviso} role="status">
              {aviso}
            </p>
          )}
          <Button variant="primary" className={styles.add} onClick={() => setEditor({ mode: 'create', fecha: dia < hoy ? hoy : dia })}>
            + Agendar
          </Button>
        </div>

        {error && !delMes.data ? (
          <Card>
            <EmptyState icon="⚠️" title="No se pudieron traer los datos">
              <p>{error.message}</p>
              <div className={styles.errorActions}>
                <Button onClick={recargar}>Reintentar</Button>
                <Button variant="ghost" onClick={() => navigate({ name: 'settings' })}>
                  Revisar Ajustes
                </Button>
              </div>
            </EmptyState>
          </Card>
        ) : (
          <div className={styles.layout}>
            <Card className={styles.gridCard}>
              <div className={styles.grid} role="grid" aria-label={capitalizar(formatMonth(mes))}>
                {DIAS_SEMANA.map((nombre) => (
                  <div key={nombre} className={styles.weekday} role="columnheader">
                    {nombre}
                  </div>
                ))}
                {grilla.map((fecha) => {
                  const items = itemsDelDia(porDia.get(fecha) ?? []);
                  const classes = [
                    styles.day,
                    monthOf(fecha) !== mes && styles.otherMonth,
                    fecha === hoy && styles.today,
                    fecha === dia && styles.selected,
                  ].filter(Boolean);
                  return (
                    <button
                      key={fecha}
                      type="button"
                      role="gridcell"
                      className={classes.join(' ')}
                      aria-selected={fecha === dia}
                      aria-label={`${weekday(fecha)} ${formatDate(fecha)}${items.length > 0 ? `: ${items.map(nombreItem).join(', ')}` : ''}`}
                      onClick={() => ir({ mes: monthOf(fecha), dia: fecha })}
                      onDoubleClick={() => setEditor({ mode: 'create', fecha })}
                    >
                      <span className={styles.dayNumber}>{Number(fecha.slice(8, 10))}</span>
                      {items.slice(0, MAX_EN_DIA).map((item) => (
                        <span key={itemKey(item)} className={`${styles.chip} ${chipClass(item)}`}>
                          {item.tipo === 'evento' && item.evento.hora && <span className={styles.chipTime}>{item.evento.hora}</span>}
                          {nombreItem(item)}
                        </span>
                      ))}
                      {items.length > MAX_EN_DIA && <span className={styles.more}>+{items.length - MAX_EN_DIA} más</span>}
                    </button>
                  );
                })}
              </div>
            </Card>

            <div className={styles.side}>
              <Card>
                <div className={styles.cardHeader}>
                  <div>
                    <h3 className={styles.cardTitle}>{capitalizar(`${weekday(dia)} ${formatDate(dia, { year: true })}`)}</h3>
                    <p className={styles.muted}>{dia === hoy ? 'Hoy' : cuantoFalta(hoy, dia)}</p>
                  </div>
                  <Button size="sm" onClick={() => setEditor({ mode: 'create', fecha: dia })}>
                    + Agendar acá
                  </Button>
                </div>
                {delDia.length > 0 ? (
                  <ul className={styles.list}>
                    {delDia.flatMap((item) =>
                      item.tipo === 'evento'
                        ? [<EventoFila key={item.evento.code} evento={item.evento} onEdit={() => setEditor({ mode: 'update', evento: item.evento })} onDelete={() => setABorrar(item.evento)} />]
                        : [
                            <li key="cuotas" className={styles.groupTitle}>
                              💳 Pago de cuotas ({item.eventos.length})
                            </li>,
                            ...item.eventos.map((e) => (
                              <EventoFila key={e.code} evento={e} onEdit={() => setEditor({ mode: 'update', evento: e })} onDelete={() => setABorrar(e)} nested />
                            )),
                          ],
                    )}
                  </ul>
                ) : (
                  <p className={styles.muted}>Nada agendado. Doble clic en un día de la grilla también agenda.</p>
                )}
              </Card>

              <Card>
                <h3 className={styles.cardTitle}>Lo que viene</h3>
                <p className={`${styles.muted} ${styles.spaced}`}>Los próximos 60 días</p>
                {proximos.data && proximos.data.eventos.length > 0 ? (
                  <ul className={styles.upcoming}>
                    {agruparPorDia(proximos.data.eventos).map(([fecha, items]) => (
                      <li key={fecha}>
                        <button type="button" className={styles.upcomingDay} onClick={() => ir({ mes: monthOf(fecha), dia: fecha })}>
                          <span className={styles.upcomingDate}>
                            {weekday(fecha).slice(0, 3)} {formatDate(fecha)}
                          </span>
                          <span className={styles.upcomingItems}>
                            {items.map((item) => (
                              <span key={itemKey(item)}>
                                {item.tipo === 'evento' && item.evento.hora ? `${item.evento.hora} ` : ''}
                                {nombreItem(item)}
                              </span>
                            ))}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  proximos.data && <p className={styles.muted}>No hay nada agendado.</p>
                )}
              </Card>
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={editor !== null}
        title={editor?.mode === 'update' ? `Editar ${editor.evento.code}` : 'Agendar'}
        onClose={() => setEditor(null)}
      >
        {editor && (
          <RecordForm
            fields={CAMPOS_EVENTO}
            mode={editor.mode}
            initial={editor.mode === 'update' ? editor.evento : { fecha: editor.fecha, aviso: 'no' }}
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
                <strong>{aBorrar.titulo}</strong> del {formatDate(aBorrar.fecha)}.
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

function EventoFila({ evento, onEdit, onDelete, nested = false }: { evento: Evento; onEdit(): void; onDelete(): void; nested?: boolean }) {
  const avisoTexto = AVISO_TEXTO[evento.aviso];
  return (
    <li className={`${styles.item} ${nested ? styles.nested : ''}`}>
      <div className={styles.itemMain}>
        <span className={styles.itemTime}>{evento.hora ?? 'Todo el día'}</span>
        <span className={styles.itemTitle}>
          {evento.cuota && '💳 '}
          {evento.titulo}
          {evento.cuota && <span className={styles.amount}> · {formatMoney(evento.cuota.monto)}</span>}
        </span>
        <span className={styles.code}>{evento.code}</span>
      </div>
      {evento.mensaje && <p className={styles.message}>💬 {evento.mensaje}</p>}
      <div className={styles.itemFooter}>
        {evento.cuota?.pagada && <span className={styles.badgeOk}>✓ pagada</span>}
        {avisoTexto && !evento.cuota?.pagada && <span className={styles.badge}>{avisoTexto}</span>}
        <span className={styles.actions}>
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Editar ${evento.code}`}>
            Editar
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Borrar ${evento.code}`}>
            Borrar
          </Button>
        </span>
      </div>
    </li>
  );
}

function itemKey(item: ItemDia): string {
  return item.tipo === 'evento' ? item.evento.code : `cuotas-${item.eventos[0]!.code}`;
}

function chipClass(item: ItemDia): string {
  if (item.tipo === 'cuotas' || item.evento.cuota) return styles.chipCuota!;
  return '';
}

function cuantoFalta(hoy: string, dia: string): string {
  const dias = daysBetween(hoy, dia);
  if (dias === 1) return 'Mañana';
  if (dias === -1) return 'Ayer';
  return dias > 0 ? `Faltan ${dias} días` : `Hace ${-dias} días`;
}

/** Los próximos eventos agrupados por día (con las cuotas juntas). */
function agruparPorDia(eventos: readonly Evento[]): [string, ItemDia[]][] {
  const map = new Map<string, Evento[]>();
  for (const e of eventos) map.set(e.fecha, [...(map.get(e.fecha) ?? []), e]);
  return [...map.entries()].map(([fecha, lista]) => [fecha, itemsDelDia(lista)]);
}

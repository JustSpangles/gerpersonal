import { formatDate } from '@ger/shared';
import { describirSerie, type DiaEjercicio, type PesoCorporal } from '@ger/shared/areas/gimnasio/registros.ts';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { tokens } from '../../theme/index.ts';
import { niceAxis } from './axis.ts';
import styles from './charts.module.css';

/**
 * Gráficos de Gimnasio: una sola serie cada uno, así que sin leyenda (el
 * título de la tarjeta dice qué es). El eje X es tiempo de verdad: los días
 * sin datos quedan como espacio, no se juntan. Colores y grilla salen del tema.
 */

const CHART_HEIGHT = 240;
const DAY_MS = 86_400_000;
const axisTick = { fill: tokens.chart.label, fontSize: 12 };

/** `2026-11-20` → número de día (para un eje de tiempo). */
const toDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / DAY_MS;
};
const fromDay = (day: number) => new Date(Math.round(day) * DAY_MS).toISOString().slice(0, 10);

const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const kg = (value: number) => `${number.format(value)} kg`;

/** Un día de margen a cada lado: con un solo punto, el eje igual tiene ancho. */
const timeDomain: [(min: number) => number, (max: number) => number] = [(min) => min - 1, (max) => max + 1];

function ChartTooltip({ title, color, value, lines }: { title: string; color: string; value: string; lines: string[] }) {
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipTitle}>{title}</p>
      <p className={styles.tooltipRow}>
        <span className={styles.key} style={{ background: color }} aria-hidden="true" />
        <strong>{value}</strong>
      </p>
      {lines.map((line) => (
        <p key={line} className={styles.tooltipLine}>
          {line}
        </p>
      ))}
    </div>
  );
}

interface TimeLineProps<T> {
  data: readonly (T & { day: number; value: number })[];
  color: string;
  formatValue(value: number): string;
  tooltip(item: T): { value: string; lines: string[] };
  /** Margen del eje Y alrededor de los datos (así las líneas no tocan los bordes). */
  pad: number;
}

/** Línea sobre un eje de tiempo, con marcas en cada punto y tooltip. */
function TimeLine<T extends { fecha: string }>({ data, color, formatValue, tooltip, pad }: TimeLineProps<T>) {
  const y = niceAxis(
    data.map((item) => item.value),
    pad,
  );
  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <LineChart data={[...data]} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={tokens.chart.grid} />
        <XAxis
          dataKey="day"
          type="number"
          scale="time"
          domain={timeDomain}
          tickFormatter={(day: number) => formatDate(fromDay(day))}
          tickLine={false}
          axisLine={{ stroke: tokens.chart.axis }}
          tick={axisTick}
          minTickGap={32}
        />
        <YAxis
          tickFormatter={formatValue}
          tickLine={false}
          axisLine={false}
          tick={axisTick}
          width={72}
          domain={y.domain}
          ticks={y.ticks}
          interval={0}
        />
        <Tooltip
          cursor={{ stroke: tokens.chart.axis, strokeWidth: 1 }}
          content={({ active, payload }) => {
            const item = payload?.[0]?.payload as (T & { day: number }) | undefined;
            if (!active || !item) return null;
            return <ChartTooltip title={formatDate(item.fecha, { year: true })} color={color} {...tooltip(item)} />;
          }}
        />
        <Line
          type="linear"
          dataKey="value"
          stroke={color}
          strokeWidth={2}
          dot={{ r: 4, fill: color, stroke: tokens.color.surface, strokeWidth: 2 }}
          activeDot={{ r: 6, fill: color, stroke: tokens.color.surface, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * Un ejercicio día por día: el peso más alto que se levantó, o las
 * repeticiones más altas si nunca tuvo peso (dominadas, flexiones…).
 */
export function ExerciseChart({ dias }: { dias: readonly DiaEjercicio[] }) {
  const conPeso = dias.some((dia) => dia.pesoMax !== null);
  const data = dias
    .filter((dia) => !conPeso || dia.pesoMax !== null)
    .map((dia) => ({ ...dia, day: toDay(dia.fecha), value: conPeso ? dia.pesoMax! : dia.repeticiones }));

  return (
    <TimeLine
      data={data}
      color={tokens.chart.strength}
      formatValue={conPeso ? kg : (value) => number.format(value)}
      pad={conPeso ? 5 : 2}
      tooltip={(dia) => ({
        value: describirSerie({ peso: dia.pesoMax, repeticiones: dia.repeticiones }),
        lines: [
          `${dia.series} ${dia.series === 1 ? 'serie' : 'series'} · ${dia.totalRepeticiones} repeticiones`,
          ...(dia.volumen > 0 ? [`Volumen: ${kg(dia.volumen)}`] : []),
        ],
      })}
    />
  );
}

/** El peso corporal en el tiempo. */
export function BodyweightChart({ pesos }: { pesos: readonly PesoCorporal[] }) {
  const data = [...pesos]
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.code.localeCompare(b.code, 'es', { numeric: true }))
    .map((peso) => ({ ...peso, day: toDay(peso.fecha), value: peso.peso }));
  return (
    <TimeLine
      data={data}
      color={tokens.chart.bodyweight}
      formatValue={kg}
      pad={1}
      tooltip={(peso) => ({ value: kg(peso.peso), lines: [peso.code, ...(peso.nota ? [peso.nota] : [])] })}
    />
  );
}

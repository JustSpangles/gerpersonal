import { formatDate, formatMoney, formatMoneyShort, formatMonth, formatMonthShort, monthRange } from '@ger/shared';
import type { ResumenMes, TotalCategoria } from '@ger/shared/areas/finanzas/movimientos.ts';
import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { palettes, tokens } from '../../theme/index.ts';
import styles from './charts.module.css';

/**
 * Gráficos de Finanzas. Colores, grilla y textos salen del tema
 * (`tokens.chart`); para cambiar el aspecto no hace falta tocar este archivo.
 */

const CHART_HEIGHT = 220;
const axisTick = { fill: tokens.chart.label, fontSize: 12 };

// --- Partes comunes ------------------------------------------------------------

interface TooltipRow {
  color: string;
  label: string;
  value: number;
}

/** Tooltip: el valor primero y bien visible; la serie, al lado y más suave. */
function ChartTooltip({ title, rows, footer }: { title: string; rows: TooltipRow[]; footer?: ReactNode }) {
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipTitle}>{title}</p>
      {rows.map((row) => (
        <p key={row.label} className={styles.tooltipRow}>
          <span className={styles.key} style={{ background: row.color }} aria-hidden="true" />
          <strong>{formatMoney(row.value)}</strong>
          <span className={styles.tooltipLabel}>{row.label}</span>
        </p>
      ))}
      {footer && <p className={styles.tooltipFooter}>{footer}</p>}
    </div>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <ul className={styles.legend}>
      {items.map((item) => (
        <li key={item.label}>
          <span className={styles.swatch} style={{ background: item.color }} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** El mes elegido se marca en negrita en el eje. */
interface TickProps {
  x?: number | string;
  y?: number | string;
  payload?: { value?: unknown };
}

function MonthTick({ x, y, payload, selected }: TickProps & { selected: string }) {
  const value = String(payload?.value ?? '');
  const isSelected = value === selected;
  return (
    <text
      x={Number(x)}
      y={Number(y) + 12}
      textAnchor="middle"
      fontSize={12}
      fill={isSelected ? tokens.color.text : tokens.chart.label}
      fontWeight={isSelected ? 700 : 400}
    >
      {formatMonthShort(value)}
    </text>
  );
}

// --- Ingresos y gastos por mes --------------------------------------------------

interface MonthlyChartProps {
  meses: readonly ResumenMes[];
  selected: string;
  onSelectMonth(mes: string): void;
}

/** Barras de ingresos y gastos de cada mes. Tocar un mes lo abre. */
export function MonthlyChart({ meses, selected, onSelectMonth }: MonthlyChartProps) {
  return (
    <div>
      <Legend
        items={[
          { color: tokens.chart.income, label: 'Ingresos' },
          { color: tokens.chart.expense, label: 'Gastos' },
        ]}
      />
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={[...meses]}
          barGap={2}
          barCategoryGap="22%"
          margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
          onClick={(state) => {
            const mes = meses[Number(state.activeIndex)]?.mes;
            if (mes) onSelectMonth(mes);
          }}
          style={{ cursor: 'pointer' }}
        >
          <CartesianGrid vertical={false} stroke={tokens.chart.grid} />
          <XAxis
            dataKey="mes"
            tickLine={false}
            axisLine={{ stroke: tokens.chart.axis }}
            interval={0}
            tick={(props: TickProps) => <MonthTick {...props} selected={selected} />}
          />
          <YAxis tickFormatter={formatMoneyShort} tickLine={false} axisLine={false} tick={axisTick} width={76} />
          <Tooltip
            cursor={{ fill: tokens.color.surfaceAlt, opacity: 0.6 }}
            content={({ active, payload }) => {
              const mes = payload?.[0]?.payload as ResumenMes | undefined;
              if (!active || !mes) return null;
              return (
                <ChartTooltip
                  title={formatMonth(mes.mes)}
                  rows={[
                    { color: tokens.chart.income, label: 'Ingresos', value: mes.ingresos },
                    { color: tokens.chart.expense, label: 'Gastos', value: mes.egresos },
                  ]}
                  footer={`Saldo del mes: ${formatMoney(mes.saldo)}`}
                />
              );
            }}
          />
          <Bar dataKey="ingresos" name="Ingresos" fill={tokens.chart.income} radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="egresos" name="Gastos" fill={tokens.chart.expense} radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// --- Evolución del saldo acumulado ----------------------------------------------

/** Línea del saldo acumulado al cierre de cada mes. */
export function BalanceChart({ meses }: { meses: readonly ResumenMes[] }) {
  const negative = meses.some((m) => m.saldoAcumulado < 0);
  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <AreaChart data={[...meses]} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={tokens.chart.grid} />
        <XAxis
          dataKey="mes"
          tickFormatter={formatMonthShort}
          tickLine={false}
          axisLine={{ stroke: tokens.chart.axis }}
          interval={0}
          tick={axisTick}
        />
        <YAxis
          tickFormatter={formatMoneyShort}
          tickLine={false}
          axisLine={false}
          tick={axisTick}
          width={76}
          domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]}
        />
        {negative && <ReferenceLine y={0} stroke={tokens.chart.axis} />}
        <Tooltip
          cursor={{ stroke: tokens.chart.axis, strokeWidth: 1 }}
          content={({ active, payload }) => {
            const mes = payload?.[0]?.payload as ResumenMes | undefined;
            if (!active || !mes) return null;
            return (
              <ChartTooltip
                title={`Al ${formatDate(monthRange(mes.mes).hasta, { year: true })}`}
                rows={[{ color: tokens.chart.balance, label: 'Saldo acumulado', value: mes.saldoAcumulado }]}
              />
            );
          }}
        />
        <Area
          type="linear"
          dataKey="saldoAcumulado"
          name="Saldo acumulado"
          stroke={tokens.chart.balance}
          strokeWidth={2}
          fill={tokens.chart.balance}
          fillOpacity={0.1}
          baseValue={0}
          dot={false}
          activeDot={{ r: 5, fill: tokens.chart.balance, stroke: tokens.color.surface, strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// --- Por concepto ----------------------------------------------------------------

interface CategoryBarsProps {
  items: readonly TotalCategoria[];
  /** El color de cada concepto (el elegido o el automático). */
  colorOf(concepto: string): string;
  selected: string | null;
  onSelect(categoria: string | null): void;
  /** Tocar el color de un concepto, para cambiarlo. */
  onPickColor?(concepto: string): void;
}

/**
 * Barras horizontales ordenadas, de mayor a menor, con el monto y el % del
 * total, cada una con el color de su concepto. Tocar un concepto filtra la
 * lista de movimientos; tocar su color, lo cambia.
 */
export function CategoryBars({ items, colorOf, selected, onSelect, onPickColor }: CategoryBarsProps) {
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const max = items[0]?.total ?? 0;
  return (
    <ul className={styles.categories}>
      {items.map((item) => {
        const isSelected = item.categoria === selected;
        const color = colorOf(item.categoria);
        return (
          <li key={item.categoria} className={styles.categoryRow}>
            {onPickColor && (
              <button
                type="button"
                className={styles.swatchButton}
                style={{ background: color }}
                onClick={() => onPickColor(item.categoria)}
                title={`Cambiar el color de ${item.categoria}`}
                aria-label={`Cambiar el color de ${item.categoria}`}
              />
            )}
            <button
              type="button"
              className={styles.category}
              aria-pressed={isSelected}
              onClick={() => onSelect(isSelected ? null : item.categoria)}
              title={isSelected ? 'Mostrar todos los conceptos' : `Ver solo ${item.categoria}`}
            >
              <span className={styles.categoryName}>{item.categoria}</span>
              <span className={styles.categoryValue}>
                {formatMoney(item.total)}
                <span className={styles.share}>{Math.round((item.total / total) * 100)}%</span>
              </span>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.bar} style={{ width: `${(item.total / max) * 100}%`, background: color }} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Cuántos conceptos van con su propia porción; el resto se junta en "Otros". */
const PIE_MAX_SLICES = 7;

interface PieSlice {
  concepto: string;
  total: number;
  color: string;
}

/**
 * Torta (con agujero) de los gastos del mes por concepto, con el % en las
 * porciones grandes y el total en el medio. Los conceptos chicos van juntos en "Otros".
 */
export function ConceptPie({ items, colorOf }: { items: readonly TotalCategoria[]; colorOf(concepto: string): string }) {
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const grandes = items.slice(0, items.length > PIE_MAX_SLICES ? PIE_MAX_SLICES - 1 : PIE_MAX_SLICES);
  const resto = items.slice(grandes.length);
  const data: PieSlice[] = grandes.map((item) => ({ concepto: item.categoria, total: item.total, color: colorOf(item.categoria) }));
  if (resto.length > 0) {
    data.push({ concepto: `Otros (${resto.length})`, total: resto.reduce((sum, item) => sum + item.total, 0), color: palettes.other });
  }
  const pct = (value: number) => `${Math.round((value / total) * 100)}%`;

  return (
    <div className={styles.pie}>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={data}
            dataKey="total"
            nameKey="concepto"
            innerRadius="52%"
            outerRadius="92%"
            startAngle={90}
            endAngle={-270}
            stroke={tokens.color.surface}
            strokeWidth={2}
            isAnimationActive={false}
            labelLine={false}
            label={(props: { cx?: number; cy?: number; midAngle?: number; innerRadius?: number; outerRadius?: number; value?: number }) => {
              const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, value = 0 } = props;
              // Solo en las porciones que tienen lugar para el número.
              if (value / total < 0.06) return null;
              const radius = (Number(innerRadius) + Number(outerRadius)) / 2;
              const x = cx + radius * Math.cos((-midAngle * Math.PI) / 180);
              const y = cy + radius * Math.sin((-midAngle * Math.PI) / 180);
              return (
                <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize={12} fontWeight={700}>
                  {pct(value)}
                </text>
              );
            }}
          >
            {data.map((slice) => (
              <Cell key={slice.concepto} fill={slice.color} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              const slice = payload?.[0]?.payload as PieSlice | undefined;
              if (!active || !slice) return null;
              return <ChartTooltip title={`${slice.concepto} · ${pct(slice.total)}`} rows={[{ color: slice.color, label: 'Gastado', value: slice.total }]} />;
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className={styles.pieCenter} aria-hidden="true">
        <span className={styles.pieTotal}>{formatMoneyShort(total)}</span>
        <span className={styles.pieLabel}>en total</span>
      </div>
    </div>
  );
}

// --- Tabla (los mismos datos, sin depender del color ni del mouse) ---------------

export function MonthlyTable({ meses }: { meses: readonly ResumenMes[] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">Mes</th>
          <th scope="col">Ingresos</th>
          <th scope="col">Gastos</th>
          <th scope="col">Saldo del mes</th>
          <th scope="col">Saldo acumulado</th>
        </tr>
      </thead>
      <tbody>
        {[...meses].reverse().map((m) => (
          <tr key={m.mes}>
            <th scope="row">{formatMonth(m.mes)}</th>
            <td>{formatMoney(m.ingresos)}</td>
            <td>{formatMoney(m.egresos)}</td>
            <td>{formatMoney(m.saldo)}</td>
            <td>{formatMoney(m.saldoAcumulado)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

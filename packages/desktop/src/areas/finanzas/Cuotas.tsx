import { formatDate, formatMoney } from '@ger/shared';
import type { AgendarCuotasResponse } from '@ger/shared/areas/calendario/eventos.ts';
import type { CuotasResponse, PlanCuotas } from '@ger/shared/areas/finanzas/movimientos.ts';
import { useState } from 'react';
import { Button, Card } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { areaRoute, navigate } from '../../router.ts';
import styles from './Cuotas.module.css';

/**
 * Cuotas: los planes que siguen (cuál va, cuántas faltan, cuánto y cuándo
 * toca la próxima) y los terminados. Un plan son los movimientos con cuota del
 * mismo concepto; se arman solos al anotar `mercado crédito cuota 2 de 12`.
 */
export function Cuotas({ datos }: { datos: CuotasResponse | undefined }) {
  const activos = datos?.activos ?? [];
  const terminados = datos?.terminados ?? [];
  const gastos = activos.filter((plan) => plan.tipo === 'egreso');
  const porMes = gastos.reduce((sum, plan) => sum + plan.montoCuota, 0);
  const falta = gastos.reduce((sum, plan) => sum + (plan.falta ?? 0), 0);

  return (
    <Card>
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Cuotas</h3>
          <p className={styles.subtitle}>
            {!datos
              ? '…'
              : gastos.length === 0
                ? 'No tenés cuotas por pagar.'
                : `${gastos.length === 1 ? '1 en curso' : `${gastos.length} en curso`} · ${formatMoney(porMes)} por mes · faltan ${formatMoney(falta)}${
                    gastos.some((plan) => plan.total === null) ? ' (sin contar las que no dicen de cuántas son)' : ''
                  }`}
          </p>
        </div>
      </div>

      {activos.length > 0 ? (
        <ul className={styles.list}>
          {activos.map((plan) => (
            <Plan key={plan.movimientos[0]} plan={plan} />
          ))}
        </ul>
      ) : (
        datos && (
          <p className={styles.hint}>
            Para anotar una cuota, ponela al final del concepto: <code>gasté 15.000 - mercado crédito cuota 2 de 12</code>. Las
            siguientes alcanzan con <code>cuota 3</code>.
          </p>
        )
      )}

      {terminados.length > 0 && (
        <details className={styles.done}>
          <summary>Terminadas ({terminados.length})</summary>
          <ul className={styles.doneList}>
            {terminados.map((plan) => (
              <li key={plan.movimientos[0]}>
                <span className={styles.concept}>{plan.concepto}</span>
                <span className={styles.muted}>
                  {plan.total} cuotas · {formatMoney(plan.pagado)} anotados · la última el {formatDate(plan.fechaUltima, { year: true })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function Plan({ plan }: { plan: PlanCuotas }) {
  const ultimoCodigo = plan.movimientos.at(-1)!;
  const { api } = useCore();
  const [agenda, setAgenda] = useState<{ busy: boolean; texto?: string; primera?: string }>({ busy: false });

  /** Agenda en el Calendario los pagos que faltan, con aviso 3 días antes. */
  async function agendar() {
    setAgenda({ busy: true });
    try {
      const { agendados, yaEstaban } = await api.post<AgendarCuotasResponse>('/areas/calendario/cuotas', {
        tipo: plan.tipo,
        concepto: plan.concepto,
      });
      const texto =
        agendados.length === 0
          ? 'Ya estaban agendados.'
          : `📅 Agendé ${agendados.length === 1 ? '1 pago' : `${agendados.length} pagos`}${yaEstaban > 0 ? ` (ya estaban ${yaEstaban})` : ''}, con aviso 3 días antes.`;
      setAgenda({ busy: false, texto, primera: agendados[0]?.fecha });
    } catch (error) {
      setAgenda({ busy: false, texto: error instanceof Error ? error.message : String(error) });
    }
  }
  return (
    <li className={styles.plan}>
      <div className={styles.planMain}>
        <span className={styles.concept}>
          {plan.concepto}
          {plan.tipo === 'ingreso' && <span className={styles.badge}>cobro</span>}
        </span>
        <span className={styles.which}>
          Cuota {plan.ultima}
          {plan.total !== null && ` de ${plan.total}`}
        </span>
      </div>
      {plan.total !== null ? (
        <div
          className={styles.track}
          role="meter"
          aria-label={`Cuotas de ${plan.concepto}`}
          aria-valuemin={0}
          aria-valuemax={plan.total}
          aria-valuenow={plan.ultima}
        >
          <span className={styles.bar} style={{ width: `${(plan.ultima / plan.total) * 100}%` }} />
        </div>
      ) : (
        <p className={styles.unknown}>
          No sé de cuántas cuotas es: editá {ultimoCodigo} y completá la cuota (por ejemplo, {plan.ultima} de 12).
        </p>
      )}
      <div className={styles.details}>
        <span>
          <strong>{formatMoney(plan.montoCuota)}</strong> por cuota
        </span>
        {plan.faltan !== null && (
          <span>
            faltan {plan.faltan} · <strong>{formatMoney(plan.falta!)}</strong>
          </span>
        )}
        {plan.proxima && <span>próxima: {formatDate(plan.proxima)}</span>}
      </div>
      <div className={styles.agenda}>
        <Button size="sm" disabled={agenda.busy} onClick={() => void agendar()}>
          {agenda.busy ? 'Agendando…' : '📅 Agendar pagos'}
        </Button>
        {agenda.texto && <span className={styles.muted}>{agenda.texto}</span>}
        {agenda.primera && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(areaRoute('calendario', { mes: agenda.primera!.slice(0, 7), dia: agenda.primera! }))}
          >
            Ver en el calendario
          </Button>
        )}
      </div>
    </li>
  );
}

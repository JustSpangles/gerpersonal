import type { FieldValues } from '@ger/shared';
import {
  CAMPOS_REGISTRO_MOVIMIENTO,
  formatCuota,
  textoCuota,
  type Movimiento,
  type MovimientoInput,
} from '@ger/shared/areas/finanzas/movimientos.ts';
import { defineAreaRecords, type CreateFromCommand, type RecordView } from '../../records/areaRecords.ts';
import { createMovimiento, deleteMovimiento, findMovimiento, planDeMovimiento, updateMovimiento } from './service.ts';

/**
 * Finanzas para el bot: `ver`, `editar` y `borrar` con códigos F…, y los
 * comandos `gasté`/`cobré`. Solo llama al servicio, que valida todo lo que
 * recibe: por eso los valores genéricos se le pasan tal cual.
 */

function view(movimiento: Movimiento, notice?: string): RecordView {
  return {
    code: movimiento.code,
    fields: CAMPOS_REGISTRO_MOVIMIENTO,
    values: {
      tipo: movimiento.tipo,
      monto: movimiento.monto,
      categoria: movimiento.categoria,
      nota: movimiento.nota,
      fecha: movimiento.fecha,
      cuota: movimiento.cuota === null ? null : formatCuota(movimiento.cuota, movimiento.cuotas),
    },
    ...(notice ? { notice } : {}),
  };
}

/** Los valores vienen sin tipo propio; el servicio los valida igual que si vinieran de la API. */
const asInput = <T>(values: FieldValues) => values as unknown as T;

// Los dos comandos crean un movimiento; el tipo lo pone la palabra clave (`fixed`).
// Si es una cuota, la confirmación dice cuántas faltan y cuánto.
const crear: CreateFromCommand = (db, values, now) => {
  const movimiento = createMovimiento(db, asInput<MovimientoInput>(values), now);
  const plan = movimiento.cuota === null ? null : planDeMovimiento(db, movimiento.code);
  return view(movimiento, plan ? textoCuota(plan, movimiento.code) : undefined);
};

export default defineAreaRecords({
  find(db, code) {
    const movimiento = findMovimiento(db, code);
    return movimiento ? view(movimiento) : null;
  },
  update: (db, code, patch, now) => view(updateMovimiento(db, code, asInput<Partial<MovimientoInput>>(patch), now)),
  delete: (db, code) => view(deleteMovimiento(db, code)),
  commands: { gasto: crear, ingreso: crear },
});

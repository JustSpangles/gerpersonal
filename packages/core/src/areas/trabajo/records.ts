import { formatDate, type FieldValues } from '@ger/shared';
import { CAMPOS_CLIENTE, nombreCliente, type Cliente, type ClienteInput } from '@ger/shared/areas/trabajo/clientes.ts';
import trabajoArea from '@ger/shared/areas/trabajo/definition.ts';
import { CAMPOS_HERRAMIENTA, type Herramienta, type HerramientaInput, type HerramientasResponse } from '@ger/shared/areas/trabajo/herramientas.ts';
import { CAMPOS_TRABAJO, type Trabajo, type TrabajoInput } from '@ger/shared/areas/trabajo/historial.ts';
import { CAMPOS_PROCEDIMIENTO, pasosDe, type Procedimiento, type ProcedimientoInput } from '@ger/shared/areas/trabajo/procedimientos.ts';
import type { Db } from '../../db/database.ts';
import { defineAreaRecords, type RecordView } from '../../records/areaRecords.ts';
import { NotFoundError } from '../../records/errors.ts';
import {
  conseguirHerramienta,
  createCliente,
  createHerramienta,
  createProcedimiento,
  createTrabajo,
  deleteCliente,
  deleteHerramienta,
  deleteProcedimiento,
  deleteTrabajo,
  findCliente,
  findHerramienta,
  findProcedimiento,
  findTrabajo,
  listClientes,
  listHerramientas,
  listProcedimientos,
  listTrabajos,
  updateCliente,
  updateHerramienta,
  updateProcedimiento,
  updateTrabajo,
} from './service.ts';

/**
 * Trabajo para el bot: `ver`, `editar` y `borrar` con códigos T…, y los
 * comandos para la calle: anotar un trabajo, un cliente o una herramienta
 * (que tenés o que te falta), pasar una que faltaba a las que tenés, y las
 * consultas (`trabajos`, `clientes`, `herramientas`, `procedimientos`, con
 * un texto para buscar). Los cuatro registros comparten el prefijo T: un
 * código es de una sola tabla, así que se busca en las cuatro.
 * Solo llama al servicio, que valida todo lo que recibe.
 */

const EMOJI = trabajoArea.emoji;
/** Cuántos renglones muestra una consulta como mucho (en la PC están todos). */
const MAX_EN_LISTA = 15;
/** Cuántos trabajos muestra `trabajos` sin buscar nada. */
const ULTIMOS_TRABAJOS = 10;

const ejemplo = (id: string) => trabajoArea.commands!.find((command) => command.id === id)!.example;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// --- Cómo se ve cada registro ------------------------------------------------------

const herramienta = (h: Herramienta, extra: Pick<RecordView, 'action' | 'notice'> = {}): RecordView => ({
  code: h.code,
  fields: CAMPOS_HERRAMIENTA,
  values: { nombre: h.nombre, estado: h.estado, usos: h.usos, nota: h.nota },
  ...extra,
});

const procedimiento = (p: Procedimiento): RecordView => ({
  code: p.code,
  fields: CAMPOS_PROCEDIMIENTO,
  values: { titulo: p.titulo, detalles: p.detalles, pasos: p.pasos, herramientas: p.herramientas },
});

/** `• T14 05/12 · cambio de flexible · Juan Gómez` */
function lineaTrabajo(t: Trabajo, conCliente = true): string {
  const cliente = conCliente && t.cliente ? ` · ${t.cliente.replace(/ \(T\d+\)$/, '')}` : '';
  const fotos = t.fotos.length > 0 ? ` · 📎${t.fotos.length}` : '';
  return `• ${t.code} ${formatDate(t.fecha)} · ${t.trabajo}${cliente}${fotos}`;
}

function cliente(db: Db, c: Cliente): RecordView {
  // Los trabajos del cliente, para `ver` (no se editan desde acá).
  const trabajos = listTrabajos(db, { cliente: c.code });
  const details =
    trabajos.length === 0
      ? ['🔧 Sin trabajos todavía.']
      : [
          `🔧 Trabajos (${trabajos.length}):`,
          ...trabajos.slice(0, MAX_EN_LISTA).map((t) => lineaTrabajo(t, false)),
          ...(trabajos.length > MAX_EN_LISTA ? [`_…y ${trabajos.length - MAX_EN_LISTA} más (en la PC están todos)_`] : []),
        ];
  return {
    code: c.code,
    fields: CAMPOS_CLIENTE,
    values: { nombre: c.nombre, apellido: c.apellido, direccion: c.direccion, telefono: c.telefono, nota: c.nota },
    details,
  };
}

const trabajo = (t: Trabajo, notice?: string): RecordView => ({
  code: t.code,
  fields: CAMPOS_TRABAJO,
  values: { trabajo: t.trabajo, fecha: t.fecha, cliente: t.cliente, comentarios: t.comentarios },
  ...(notice ? { notice } : {}),
});

/** Debajo de la confirmación, si se anotó un cliente nuevo al vuelo. */
const textoClienteNuevo = (c: Cliente) =>
  `👤 Cliente nuevo: ${c.code} ${nombreCliente(c)}. Para sumar la dirección: editar ${c.code} dirección - Mitre 1234`;

// --- Consultas -----------------------------------------------------------------------

/** Respuesta de `trabajos` (los últimos) y de `trabajos gómez` (los que lo tienen). */
export function textoTrabajos(db: Db, buscar: string | null): string {
  if (!buscar) {
    const todos = listTrabajos(db, {});
    if (todos.length === 0) return [`${EMOJI} Todavía no anotaste trabajos.`, `_Para anotar uno: ${ejemplo('trabajo')}_`].join('\n');
    const ultimos = todos.slice(0, ULTIMOS_TRABAJOS);
    const titulo = todos.length > ultimos.length ? `Últimos trabajos* (${ultimos.length} de ${todos.length})` : `Trabajos* (${todos.length})`;
    return [`${EMOJI} *${titulo}`, ...ultimos.map((t) => lineaTrabajo(t)), `_Para ver uno con sus fotos: ver ${ultimos[0]!.code}_`].join('\n');
  }
  const encontrados = listTrabajos(db, { buscar });
  if (encontrados.length === 0) return `${EMOJI} No encontré trabajos con «${buscar}».`;
  return [
    `${EMOJI} *Trabajos con «${buscar}»* (${encontrados.length})`,
    ...encontrados.slice(0, MAX_EN_LISTA).map((t) => lineaTrabajo(t)),
    ...(encontrados.length > MAX_EN_LISTA ? [`_…y ${encontrados.length - MAX_EN_LISTA} más (en la PC están todos)_`] : []),
    `_Para ver uno con sus fotos: ver ${encontrados[0]!.code}_`,
  ].join('\n');
}

/** `• T3 Juan Gómez · Mitre 1234 · 📞 11 5555-1234 · 2 trabajos (el último, 05/12)` */
function lineaCliente(c: Cliente): string {
  const partes = [`${c.code} ${nombreCliente(c)}`];
  if (c.direccion) partes.push(c.direccion);
  if (c.telefono) partes.push(`📞 ${c.telefono}`);
  partes.push(c.ultimoTrabajo ? `${plural(c.trabajos, 'trabajo', 'trabajos')} (el último, ${formatDate(c.ultimoTrabajo)})` : 'sin trabajos');
  return `• ${partes.join(' · ')}`;
}

/** Respuesta de `clientes` (todos) y de `clientes gómez` (los que lo tienen). */
export function textoClientes(db: Db, buscar: string | null): string {
  const clientes = listClientes(db, buscar ?? undefined);
  if (clientes.length === 0) {
    if (buscar) return `${EMOJI} No encontré clientes con «${buscar}».`;
    return [`${EMOJI} Todavía no anotaste clientes.`, `_Para anotar uno: ${ejemplo('cliente')}_`].join('\n');
  }
  return [
    `${EMOJI} *${buscar ? `Clientes con «${buscar}»` : 'Clientes'}* (${clientes.length})`,
    ...clientes.slice(0, MAX_EN_LISTA).map(lineaCliente),
    ...(clientes.length > MAX_EN_LISTA ? [`_…y ${clientes.length - MAX_EN_LISTA} más: buscá por nombre o calle (clientes Gómez)_`] : []),
    `_Para ver uno con sus trabajos: ver ${clientes[0]!.code}_`,
  ].join('\n');
}

/** Respuesta de `herramientas`: las que faltan, una por renglón, y las que tiene, en una línea. */
export function textoHerramientas({ tengo, faltan }: HerramientasResponse): string {
  if (tengo.length === 0 && faltan.length === 0) {
    return [`${EMOJI} Todavía no anotaste herramientas.`, `_Para anotar una: ${ejemplo('herramienta')}_`, `_Una que te falta: ${ejemplo('falta')}_`].join(
      '\n',
    );
  }
  const faltanTexto =
    faltan.length === 0
      ? ['No te falta ninguna 🎉']
      : [`*Te faltan* (${faltan.length}):`, ...faltan.map((h) => `• ${h.code} ${h.nombre}${h.usos ? ` · ${h.usos.split('\n')[0]}` : ''}`)];
  return [
    `${EMOJI} *Herramientas*`,
    ...faltanTexto,
    ...(tengo.length > 0 ? [`*Tenés* (${tengo.length}): ${tengo.map((h) => h.nombre).join(', ')}`] : []),
    ...(faltan.length > 0 ? [`_Cuando consigas una: conseguí ${faltan[0]!.code}_`] : []),
  ].join('\n');
}

/** Debajo de `conseguí`: cuántas faltan todavía. */
function textoFaltan({ faltan }: HerramientasResponse): string {
  if (faltan.length === 0) return '🎉 ¡Ya no te falta ninguna!';
  return `🔧 ${faltan.length === 1 ? 'Te falta 1' : `Te faltan ${faltan.length}`}. Para verlas: herramientas`;
}

/** Respuesta de `procedimientos` (todos) y de `procedimientos calefactor` (los que lo tienen). */
export function textoProcedimientos(db: Db, buscar: string | null): string {
  const lista = listProcedimientos(db, buscar ?? undefined);
  if (lista.length === 0) {
    if (buscar) return `${EMOJI} No encontré procedimientos con «${buscar}».`;
    return [`${EMOJI} Todavía no anotaste procedimientos.`, `_Para anotar uno: ${ejemplo('procedimiento')} (el paso a paso, desde la PC)_`].join('\n');
  }
  const linea = (p: Procedimiento) => {
    const pasos = pasosDe(p).length;
    return `• ${p.code} ${p.titulo} · ${pasos === 0 ? 'sin pasos' : plural(pasos, 'paso', 'pasos')}`;
  };
  return [
    `${EMOJI} *${buscar ? `Procedimientos con «${buscar}»` : 'Procedimientos'}* (${lista.length})`,
    ...lista.slice(0, MAX_EN_LISTA).map(linea),
    ...(lista.length > MAX_EN_LISTA ? [`_…y ${lista.length - MAX_EN_LISTA} más: buscá uno (procedimientos calefactor)_`] : []),
    `_Para verlo entero: ver ${lista[0]!.code}_`,
  ].join('\n');
}

// --- Registro genérico -----------------------------------------------------------------

/** Los valores vienen sin tipo propio; el servicio los valida igual que si vinieran de la API. */
const asInput = <T>(values: FieldValues) => values as unknown as T;
const buscado = (values: FieldValues) => (typeof values.buscar === 'string' && values.buscar.trim() !== '' ? values.buscar.trim() : null);

interface Tipo {
  find(db: Db, code: string): RecordView | null;
  update(db: Db, code: string, patch: FieldValues, now: Date): RecordView;
  delete(db: Db, code: string): RecordView;
}

const TIPOS: readonly Tipo[] = [
  {
    find: (db, code) => {
      const found = findTrabajo(db, code);
      return found && trabajo(found);
    },
    update(db, code, patch, now) {
      const { trabajo: t, clienteNuevo } = updateTrabajo(db, code, asInput<Partial<TrabajoInput>>(patch), now);
      return trabajo(t, clienteNuevo && textoClienteNuevo(clienteNuevo));
    },
    delete: (db, code) => trabajo(deleteTrabajo(db, code)),
  },
  {
    find: (db, code) => {
      const found = findCliente(db, code);
      return found && cliente(db, found);
    },
    update: (db, code, patch, now) => cliente(db, updateCliente(db, code, asInput<Partial<ClienteInput>>(patch), now)),
    delete: (db, code) => cliente(db, deleteCliente(db, code)),
  },
  {
    find: (db, code) => {
      const found = findHerramienta(db, code);
      return found && herramienta(found);
    },
    update: (db, code, patch, now) => herramienta(updateHerramienta(db, code, asInput<Partial<HerramientaInput>>(patch), now)),
    delete: (db, code) => herramienta(deleteHerramienta(db, code)),
  },
  {
    find: (db, code) => {
      const found = findProcedimiento(db, code);
      return found && procedimiento(found);
    },
    update: (db, code, patch, now) => procedimiento(updateProcedimiento(db, code, asInput<Partial<ProcedimientoInput>>(patch), now)),
    delete: (db, code) => procedimiento(deleteProcedimiento(db, code)),
  },
];

function tipoDe(db: Db, code: string): Tipo {
  const tipo = TIPOS.find((t) => t.find(db, code) !== null);
  if (!tipo) throw new NotFoundError(`No existe el registro ${code.trim().toUpperCase()}`);
  return tipo;
}

export default defineAreaRecords({
  find(db, code) {
    for (const tipo of TIPOS) {
      const found = tipo.find(db, code);
      if (found) return found;
    }
    return null;
  },
  update: (db, code, patch, now) => tipoDe(db, code).update(db, code, patch, now),
  delete: (db, code) => tipoDe(db, code).delete(db, code),
  commands: {
    trabajo(db, values, now) {
      const { trabajo: t, clienteNuevo } = createTrabajo(db, asInput<TrabajoInput>(values), now);
      return trabajo(t, clienteNuevo && textoClienteNuevo(clienteNuevo));
    },
    trabajos: (db, values) => ({ answer: textoTrabajos(db, buscado(values)) }),
    cliente: (db, values, now) => cliente(db, createCliente(db, asInput<ClienteInput>(values), now)),
    clientes: (db, values) => ({ answer: textoClientes(db, buscado(values)) }),
    herramienta: (db, values, now) => herramienta(createHerramienta(db, asInput<HerramientaInput>(values), now)),
    falta: (db, values, now) => herramienta(createHerramienta(db, asInput<HerramientaInput>(values), now)),
    conseguida(db, values, now) {
      const { herramienta: h, yaLaTenia } = conseguirHerramienta(db, String(values.herramienta), now);
      if (yaLaTenia) return herramienta(h, { action: 'ya la tenías' });
      return herramienta(h, { action: 'conseguida', notice: textoFaltan(listHerramientas(db)) });
    },
    herramientas: (db) => ({ answer: textoHerramientas(listHerramientas(db)) }),
    procedimiento: (db, values, now) => procedimiento(createProcedimiento(db, asInput<ProcedimientoInput>(values), now)),
    procedimientos: (db, values) => ({ answer: textoProcedimientos(db, buscado(values)) }),
  },
});

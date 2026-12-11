import { z } from 'zod';

/**
 * Definición de áreas y comandos.
 *
 * Cada área declara sus comandos y cada comando declara sus campos UNA sola vez.
 * De esa declaración se derivan el mensaje de formato del bot, el parser,
 * la validación y el formulario de la UI.
 */

const fieldKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/, 'la clave del campo va en minúsculas, sin espacios ni tildes');

const fieldBase = {
  key: fieldKey,
  /** Texto para mostrar (formulario, mensaje de formato). Si falta, se usa `key`. */
  label: z.string().min(1).optional(),
  /** Ayuda corta debajo del campo en el formulario. */
  hint: z.string().min(1).optional(),
  required: z.boolean().optional(),
  /**
   * En el bot, un opcional que le cede su lugar al campo siguiente: si es lo
   * último que se escribió y sirve para el siguiente, va al siguiente.
   * `gasté 1500 - super - ayer`: "ayer" es la fecha, no la nota. No puede ser
   * el último campo que se escribe.
   */
  skipIfNextFits: z.boolean().optional(),
  /**
   * En el bot, un opcional que se puede saltear sin dejar el lugar vacío: si
   * lo escrito en su lugar no es de su tipo, el campo queda vacío y lo escrito
   * pasa al siguiente. `hice press banca - 3x10 - 60 - me costó`: "me costó"
   * no es la dificultad, es la nota. (Un número fuera de rango sí es un error.)
   * Puede ir antes de un obligatorio, pero no puede ser el último campo.
   */
  skippable: z.boolean().optional(),
  /** En el resumen de una línea, el valor va con su nombre: `cuota 2 de 12` en vez de `2 de 12`. */
  summaryWithLabel: z.boolean().optional(),
  /** Un valor que no se muestra en el resumen de una línea porque no dice nada (el aviso `no` de un evento). */
  summaryOmit: z.union([z.string(), z.number()]).optional(),
};

const numberLimits = {
  min: z.number().optional(),
  max: z.number().optional(),
  /** Unidad (`kg`): se muestra después del valor y se acepta al final de lo escrito. */
  unit: z.string().min(1).optional(),
};

/** Tipos de campo disponibles. Se amplía cuando un área lo necesite. */
export const fieldSchema = z.discriminatedUnion('type', [
  z.object({
    ...fieldBase,
    type: z.literal('text'),
    default: z.string().optional(),
    /**
     * Texto largo, con renglones (comentarios, detalles): en la PC, un cuadro
     * de varias líneas; en el resumen de una línea, solo el principio.
     */
    multiline: z.boolean().optional(),
    /**
     * Una cosa por renglón, numeradas (el paso a paso). El valor es cómo se
     * cuenta cada una, en singular (`paso`): en el resumen de una línea va
     * `5 pasos` (plural con s). Implica `multiline`.
     */
    numbered: z.string().min(1).optional(),
    /** Lo más largo que puede ser. Si falta, `TEXT_MAX_LENGTH`. */
    maxLength: z.number().int().min(1).optional(),
  }),
  z.object({ ...fieldBase, ...numberLimits, type: z.literal('number'), default: z.number().optional() }),
  z.object({ ...fieldBase, ...numberLimits, type: z.literal('int'), default: z.number().int().optional() }),
  /**
   * Lista de números (`10/8/6`); al escribir, `3x10` = tres veces 10. Viaja
   * y se valida como texto canónico (`"10/8/6"`, con punto decimal).
   * `min` y `max` son de cada valor.
   */
  z.object({
    ...fieldBase,
    ...numberLimits,
    type: z.literal('list'),
    /** Solo números enteros. */
    integer: z.boolean().optional(),
    /** Cuántos valores puede tener como máximo. Si falta, 100. */
    maxItems: z.number().int().min(1).optional(),
    default: z.undefined().optional(),
  }),
  /** Monto en pesos, mayor a 0. Se guarda en centavos (entero). */
  z.object({ ...fieldBase, type: z.literal('money'), default: z.number().int().optional() }),
  z
    .object({
      ...fieldBase,
      type: z.literal('enum'),
      options: z.array(z.string().min(1)).min(1),
      /** Cómo se muestra cada opción en la UI, p. ej. `{ egreso: 'Gasto' }`. */
      optionLabels: z.record(z.string(), z.string().min(1)).optional(),
      default: z.string().optional(),
    })
    .refine((f) => f.default === undefined || f.options.includes(f.default), {
      message: 'el valor por defecto tiene que ser una de las opciones',
    }),
  /** Fecha (AAAA-MM-DD). `today` = hoy en la zona horaria del sistema. */
  z.object({
    ...fieldBase,
    type: z.literal('date'),
    default: z.literal('today').optional(),
    /** Para lo que se agenda: sin año, una fecha que ya pasó es la del año que viene. */
    future: z.boolean().optional(),
  }),
  /** Hora (HH:mm, 24 h). `now` = ahora. */
  z.object({ ...fieldBase, type: z.literal('time'), default: z.literal('now').optional() }),
]);

export const commandSchema = z.object({
  /** Identificador dentro del área, p. ej. `gasto`. */
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  description: z.string().min(1),
  /** Palabras clave del bot. Se comparan sin mayúsculas ni tildes. */
  keywords: z.array(z.string().min(1)).min(1),
  /**
   * Campos del registro, en el orden en que se escriben en el bot. Los
   * opcionales (o con valor por defecto) van al final.
   */
  fields: z.array(fieldSchema),
  /**
   * Valores que pone el comando sin preguntarlos. P. ej. `gasté` y `cobré`
   * comparten campos y solo cambian `{ tipo: 'egreso' }` / `{ tipo: 'ingreso' }`.
   */
  fixed: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  /**
   * El comando solo sirve como pie de una foto (p. ej. `progreso`): sin foto,
   * el bot no crea nada y pide que la manden.
   */
  requiresPhoto: z.boolean().optional(),
  /**
   * Una consulta con un filtro opcional (`clientes`, `clientes gómez`): no
   * crea nada. Con la palabra clave sola se hace (no muestra el formato) y
   * como pie de una foto no cuenta. Sus campos tienen que ser opcionales.
   */
  query: z.boolean().optional(),
  /** Una pista que el bot suma debajo de los errores de este comando (p. ej. el error más común). */
  errorHint: z.string().min(1).optional(),
  example: z.string().min(1),
});

export const areaSchema = z.object({
  /** Igual al nombre de la carpeta del área. */
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  /** Una letra mayúscula: prefijo de los códigos de registro (C14, F203…). */
  prefix: z.string().regex(/^[A-Z]$/, 'el prefijo es una sola letra mayúscula'),
  emoji: z.string().min(1),
  /** Orden en el menú y en `ayuda`. */
  order: z.number().int(),
  description: z.string().min(1),
  commands: z.array(commandSchema).default([]),
});

export type FieldDefinition = z.output<typeof fieldSchema>;
export type FieldType = FieldDefinition['type'];
export type CommandDefinition = z.output<typeof commandSchema>;
export type AreaDefinitionInput = z.input<typeof areaSchema>;
export type AreaDefinition = z.output<typeof areaSchema>;

/**
 * Declara un área. Solo sirve para tener tipos y autocompletado en
 * `areas/<area>/definition.ts`; la validación la hace el registro.
 */
export function defineArea(definition: AreaDefinitionInput): AreaDefinitionInput {
  return definition;
}

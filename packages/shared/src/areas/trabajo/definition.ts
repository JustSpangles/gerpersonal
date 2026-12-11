import { defineArea } from '../../area.ts';
import { CAMPOS_CLIENTE } from './clientes.ts';
import { CAMPO_CUAL_HERRAMIENTA, CAMPOS_HERRAMIENTA } from './herramientas.ts';
import { CAMPO_BUSCAR, CAMPOS_TRABAJO } from './historial.ts';
import { CAMPOS_PROCEDIMIENTO_BOT } from './procedimientos.ts';

/**
 * Trabajo (gasista): historial de trabajos, clientes, herramientas y
 * procedimientos. Los cuatro registros comparten el prefijo T y su contador.
 * El estudio con repetición espaciada y la experiencia quedan para después.
 */
export default defineArea({
  id: 'trabajo',
  name: 'Trabajo (gasista)',
  prefix: 'T',
  emoji: '🔥',
  order: 3,
  description:
    'Historial de trabajos con fotos y videos, clientes, herramientas (las que tenés y las que te faltan) y procedimientos paso a paso.',
  commands: [
    {
      id: 'trabajo',
      description: 'Anotar un trabajo que hiciste',
      // `hice un trabajo` le gana a `hice` (Gimnasio): gana la palabra clave más larga.
      keywords: ['trabajo', 'hice un trabajo'],
      fields: CAMPOS_TRABAJO,
      example: 'trabajo cambio de flexible - Gómez - pérdida en la cocina',
    },
    {
      id: 'trabajos',
      description: 'Ver los últimos trabajos (o buscar: trabajos Gómez)',
      keywords: ['trabajos'],
      fields: [CAMPO_BUSCAR],
      query: true,
      example: 'trabajos Gómez',
    },
    {
      id: 'cliente',
      description: 'Anotar un cliente',
      keywords: ['cliente'],
      fields: CAMPOS_CLIENTE,
      example: 'cliente Juan - Gómez - Mitre 1234 - 11 5555-1234',
    },
    {
      id: 'clientes',
      description: 'Buscar un cliente (dirección, teléfono y trabajos)',
      keywords: ['clientes'],
      fields: [CAMPO_BUSCAR],
      query: true,
      example: 'clientes Gómez',
    },
    {
      id: 'herramienta',
      description: 'Anotar una herramienta que tenés',
      keywords: ['herramienta'],
      fields: CAMPOS_HERRAMIENTA,
      fixed: { estado: 'tengo' },
      example: 'herramienta llave Stillson - cañerías y uniones',
    },
    {
      id: 'falta',
      description: 'Anotar una herramienta que te falta',
      keywords: ['me falta'],
      fields: CAMPOS_HERRAMIENTA,
      fixed: { estado: 'falta' },
      example: 'me falta detector de fugas - buscar pérdidas',
    },
    {
      id: 'conseguida',
      description: 'Pasar una herramienta que te faltaba a las que tenés',
      keywords: ['conseguí', 'ya tengo'],
      fields: [CAMPO_CUAL_HERRAMIENTA],
      example: 'conseguí T4',
    },
    {
      id: 'herramientas',
      description: 'Ver las herramientas (primero las que te faltan)',
      keywords: ['herramientas'],
      fields: [],
      example: 'herramientas',
      errorHint: 'Para anotar una, en singular: herramienta llave Stillson',
    },
    {
      id: 'procedimiento',
      description: 'Anotar un procedimiento (el paso a paso, mejor desde la PC)',
      keywords: ['procedimiento'],
      fields: CAMPOS_PROCEDIMIENTO_BOT,
      example: 'procedimiento purgar un calefactor - cerrar el gas antes de empezar',
    },
    {
      id: 'procedimientos',
      description: 'Ver los procedimientos (o buscar: procedimientos calefactor)',
      keywords: ['procedimientos'],
      fields: [CAMPO_BUSCAR],
      query: true,
      example: 'procedimientos calefactor',
    },
  ],
});

import { defineArea } from '../../area.ts';
import { CAMPO_CODIGO_OBJETIVO, CAMPOS_OBJETIVO_PERSONAL, CAMPOS_OBJETIVO_PLATA, CAMPOS_SUMAR } from './objetivos.ts';

export default defineArea({
  id: 'objetivos',
  name: 'Objetivos',
  prefix: 'O',
  emoji: '🎯',
  order: 8,
  description: 'Objetivos personales o de plata, con fecha límite opcional. Los de plata, con la meta y cuánto llevás. En curso y cumplidos.',
  commands: [
    {
      id: 'personal',
      description: 'Anotar un objetivo personal',
      keywords: ['objetivo'],
      fields: CAMPOS_OBJETIVO_PERSONAL,
      fixed: { tipo: 'personal' },
      example: 'objetivo correr 10 km - 31/3',
    },
    {
      id: 'plata',
      description: 'Anotar un objetivo de plata',
      keywords: ['ahorrar', 'juntar', 'objetivo de plata'],
      fields: CAMPOS_OBJETIVO_PLATA,
      fixed: { tipo: 'plata' },
      example: 'ahorrar 500.000 - vacaciones en Bariloche - 31/3',
      // La costumbre de poner primero qué y después cuánto da un error de monto que no orienta.
      errorHint: 'Primero va cuánto y después para qué: ahorrar 500.000 - vacaciones',
    },
    {
      id: 'sumar',
      description: 'Sumar plata a un objetivo',
      keywords: ['sumé', 'sumar', 'ahorré', 'junté'],
      fields: CAMPOS_SUMAR,
      example: 'sumé 50.000 - O2',
    },
    {
      id: 'cumplido',
      description: 'Marcar un objetivo como cumplido',
      keywords: ['cumplí', 'cumplido'],
      fields: [CAMPO_CODIGO_OBJETIVO],
      example: 'cumplí O1',
    },
    {
      id: 'en-curso',
      description: 'Ver los objetivos en curso',
      keywords: ['objetivos'],
      fields: [],
      example: 'objetivos',
      errorHint: 'Para anotar uno, en singular: objetivo correr 10 km',
    },
  ],
});

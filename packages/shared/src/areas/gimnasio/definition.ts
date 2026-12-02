import { defineArea } from '../../area.ts';
import { CAMPOS_EJERCICIO, CAMPOS_PESO, CAMPOS_PROGRESO } from './registros.ts';

export default defineArea({
  id: 'gimnasio',
  name: 'Gimnasio',
  prefix: 'G',
  emoji: '🏋️',
  order: 2,
  description: 'Ejercicios (series, repeticiones y peso), peso corporal y fotos de progreso. Récords, evolución y comparador de fotos.',
  commands: [
    {
      id: 'ejercicio',
      description: 'Anotar un ejercicio',
      keywords: ['hice', 'ejercicio'],
      fields: CAMPOS_EJERCICIO,
      example: 'hice press banca - 10/8/6 - 50/55/60',
      // La costumbre de escribir series y repeticiones por separado da un error de fecha que no orienta.
      errorHint: 'Si las series son iguales, van juntas: 3x10 (no 3 - 10).',
    },
    {
      id: 'peso',
      description: 'Anotar tu peso',
      keywords: ['peso', 'me pesé'],
      fields: CAMPOS_PESO,
      example: 'peso 80,5',
      // `peso muerto - …` sin `hice` cae acá.
      errorHint: '¿Era un ejercicio? Empezá con *hice*: hice peso muerto - 3x5 - 140',
    },
    {
      id: 'progreso',
      description: 'Guardar una foto de progreso',
      keywords: ['progreso'],
      fields: CAMPOS_PROGRESO,
      requiresPhoto: true,
      example: 'progreso perfil',
    },
  ],
});

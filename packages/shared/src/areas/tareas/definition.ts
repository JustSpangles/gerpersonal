import { defineArea } from '../../area.ts';
import { CAMPO_CODIGO_TAREA, CAMPOS_TAREA } from './tareas.ts';

export default defineArea({
  id: 'tareas',
  name: 'Tareas',
  prefix: 'A',
  emoji: '📝',
  order: 7,
  description: 'Cosas para hacer, con o sin fecha límite. Las pendientes primero (las vencidas resaltadas) y las hechas aparte.',
  commands: [
    {
      id: 'tarea',
      description: 'Anotar una tarea',
      keywords: ['tarea'],
      fields: CAMPOS_TAREA,
      example: 'tarea comprar cables - 20/12',
    },
    {
      id: 'hecha',
      description: 'Marcar una tarea como hecha',
      keywords: ['hecha', 'hecho'],
      fields: [CAMPO_CODIGO_TAREA],
      example: 'hecha A3',
    },
    {
      id: 'pendientes',
      description: 'Ver las tareas pendientes',
      keywords: ['tareas', 'pendientes'],
      fields: [],
      example: 'tareas',
      // `tareas comprar pan` (en plural) suele ser una tarea nueva.
      errorHint: 'Para anotar una, en singular: tarea comprar pan',
    },
  ],
});

import { defineArea } from '../../area.ts';
import { CAMPOS_AGENDAR } from './eventos.ts';

export default defineArea({
  id: 'calendario',
  name: 'Calendario',
  prefix: 'E',
  emoji: '📅',
  order: 5,
  description: 'Eventos y responsabilidades con fecha y hora, con avisos por WhatsApp 3 o 7 días antes. También los pagos de cuotas.',
  commands: [
    {
      id: 'agendar',
      description: 'Agendar algo',
      keywords: ['agendar', 'agendá'],
      fields: CAMPOS_AGENDAR,
      example: 'agendar 19/12 - 21:30 - cenar con papá - acordate de comprar papas',
    },
  ],
});

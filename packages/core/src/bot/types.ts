/**
 * Lo que entra y sale del bot, sin nada de WhatsApp. El transporte
 * (`whatsapp.ts`) traduce los mensajes de Baileys a `IncomingMessage` y manda
 * cada `OutgoingMessage` (ver `BotTransport` en `transport.ts`).
 */

/** Una foto o un video que llegó, ya bajado. */
export interface IncomingFile {
  data: Uint8Array;
  /** `image/jpeg`, `image/png`, `image/webp` o `video/mp4`. */
  mime: string;
}

export type IncomingPhoto = IncomingFile;
export type IncomingVideo = IncomingFile;

export interface IncomingMessage {
  /**
   * Número de quien escribe, con código de país (`5491112345678`). También
   * sirve el JID de WhatsApp: se normaliza solo. Es lo que se compara con la lista blanca.
   */
  from: string;
  /** Texto del mensaje, o el pie de la foto. Vacío si no hay (audio, sticker…). */
  text: string;
  photo?: IncomingPhoto;
  /** true si vino una foto pero no se pudo bajar (el bot pide que la manden de nuevo). */
  photoFailed?: boolean;
  /** Un video (su texto de pie va en `text`). Se guarda igual que una foto. */
  video?: IncomingVideo;
  /** Vino un video pero no se pudo bajar, o pasa del límite (no se baja). */
  videoFailed?: 'download' | 'too-big';
  /** El mensaje que se está respondiendo (citando), si hay uno. */
  quoted?: {
    text: string;
    /** true si el mensaje citado lo mandó el bot (solo esos sirven para adjuntar fotos). */
    fromBot: boolean;
  };
}

export type OutgoingMessage =
  | { type: 'text'; text: string }
  /** Una foto guardada: `path` es la ruta absoluta del archivo en `data/media/`. */
  | { type: 'photo'; path: string; mime: string; caption?: string }
  /** Un video guardado, igual que una foto. */
  | { type: 'video'; path: string; mime: string; caption?: string };

export interface Bot {
  /**
   * Procesa un mensaje y devuelve las respuestas, en orden. Si el número no
   * está en la lista blanca, no devuelve nada (el bot lo ignora).
   */
  handle(message: IncomingMessage): Promise<OutgoingMessage[]>;
}

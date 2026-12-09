import os from 'node:os';

/**
 * Interfaces de red del equipo donde corre el núcleo.
 *
 * En Android 11 o más nuevo (Termux), leerlas puede estar prohibido:
 * `os.networkInterfaces()` tira "uv_interface_addresses returned Unknown
 * system error 13" (EACCES). El núcleo no las necesita para andar, así que
 * ese error nunca lo tiene que tirar abajo.
 */

type ReadInterfaces = () => NodeJS.Dict<os.NetworkInterfaceInfo[]>;

export interface LanAddresses {
  /** IPv4 que no son internas (Wi-Fi, Tailscale…), para configurar la PC. */
  addresses: string[];
  /** Si no se pudieron leer: el motivo. */
  error?: string;
}

export function lanAddresses(read: ReadInterfaces = () => os.networkInterfaces()): LanAddresses {
  try {
    const addresses = Object.values(read())
      .flat()
      .filter((info) => info !== undefined && info.family === 'IPv4' && !info.internal)
      .map((info) => info!.address);
    return { addresses };
  } catch (error) {
    return { addresses: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const PROTECTED = Symbol('ger.protectedNetworkInterfaces');

/**
 * Hace que `os.networkInterfaces()` devuelva "ninguna interfaz" en vez de
 * tirar error. Hace falta por Fastify: al escuchar en `0.0.0.0` las lee para
 * anotar las direcciones, y lo hace dentro de un evento, así que el error no
 * se puede atrapar y cerraría el núcleo apenas arranca. Si leerlas anda, no
 * cambia nada.
 */
export function protectNetworkInterfaces(target: { networkInterfaces: ReadInterfaces } = os): void {
  const original = target.networkInterfaces;
  if ((original as { [PROTECTED]?: true })[PROTECTED]) return;

  const safe = () => {
    try {
      return original.call(target);
    } catch {
      return {};
    }
  };
  Object.assign(safe, { [PROTECTED]: true });
  target.networkInterfaces = safe;
}

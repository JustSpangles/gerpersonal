import os from 'node:os';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { lanAddresses, protectNetworkInterfaces } from './network.ts';

/** Lo que tira Android 11 o más nuevo cuando una app pide las interfaces de red. */
const eacces = () => {
  throw Object.assign(new Error('A system error occurred: uv_interface_addresses returned Unknown system error 13'), {
    code: 'ERR_SYSTEM_ERROR',
  });
};

const iface = (address: string, family: 'IPv4' | 'IPv6', internal = false) =>
  ({ address, family, internal, netmask: '', mac: '', cidr: null }) as os.NetworkInterfaceInfo;

describe('lanAddresses', () => {
  it('devuelve las IPv4 que no son internas', () => {
    const result = lanAddresses(() => ({
      lo: [iface('127.0.0.1', 'IPv4', true)],
      wlan0: [iface('192.168.0.50', 'IPv4'), iface('fe80::1', 'IPv6')],
      tailscale0: [iface('100.101.102.103', 'IPv4')],
    }));
    expect(result).toEqual({ addresses: ['192.168.0.50', '100.101.102.103'] });
  });

  it('si Android no deja leer las interfaces, no tira el núcleo: avisa el error', () => {
    const result = lanAddresses(eacces);
    expect(result.addresses).toEqual([]);
    expect(result.error).toMatch(/uv_interface_addresses/);
  });
});

describe('protectNetworkInterfaces', () => {
  const original = os.networkInterfaces;
  afterEach(() => {
    os.networkInterfaces = original;
  });

  it('si leer las interfaces falla, devuelve ninguna en vez del error', () => {
    const target = { networkInterfaces: eacces as typeof os.networkInterfaces };
    protectNetworkInterfaces(target);
    expect(target.networkInterfaces()).toEqual({});
  });

  it('si anda, no cambia nada', () => {
    const interfaces = { wlan0: [iface('192.168.0.50', 'IPv4')] };
    const target = { networkInterfaces: () => interfaces };
    protectNetworkInterfaces(target);
    expect(target.networkInterfaces()).toBe(interfaces);
  });

  it('protegerla dos veces no la envuelve dos veces', () => {
    const target = { networkInterfaces: eacces as typeof os.networkInterfaces };
    protectNetworkInterfaces(target);
    const once = target.networkInterfaces;
    protectNetworkInterfaces(target);
    expect(target.networkInterfaces).toBe(once);
  });

  // Fastify, al escuchar en 0.0.0.0, lee las interfaces para anotar las
  // direcciones. Sin protección, en Android eso tira el núcleo apenas arranca.
  it('Fastify puede escuchar en 0.0.0.0 aunque Android no deje leer las interfaces', async () => {
    os.networkInterfaces = eacces as typeof os.networkInterfaces;
    protectNetworkInterfaces();

    const app = Fastify();
    app.get('/health', async () => ({ ok: true }));
    try {
      await app.listen({ host: '0.0.0.0', port: 0 });
      const { port } = app.server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      expect(await response.json()).toEqual({ ok: true });
    } finally {
      await app.close();
    }
  });
});

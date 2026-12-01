/** Tipos mínimos de `qrcode-terminal` (no trae los suyos). */
declare module 'qrcode-terminal' {
  const qrcode: {
    generate(text: string, options: { small?: boolean }, callback: (output: string) => void): void;
  };
  export default qrcode;
}

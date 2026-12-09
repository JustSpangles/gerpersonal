# gerpersonal
Un programa para llevar registro de todas las areas de interes de mi vida

## Cómo usarlo (en la PC)

Requisitos: Node.js 22.18 o más nuevo.

```bash
npm install
```

1. **Núcleo** (base de datos + API). La primera vez crea `config.json` con un token:

   ```bash
   npm run dev:core
   ```

2. **Programa de PC** (Electron). La primera vez baja Electron:

   ```bash
   npm run dev:desktop
   ```

   En **Ajustes** poné la URL del núcleo (`http://localhost:3210` si corre en la misma PC) y el `apiToken` de `config.json`.

3. **Acceso directo** (Windows, una sola vez): compila el programa y deja "Ger Personal" en el Escritorio, en el menú Inicio y en el arranque de Windows, para abrirlo sin consola. Si después cambia el código, el programa se vuelve a compilar solo al abrirlo:

   ```bash
   npm run acceso-directo
   ```

Otros comandos: `npm test`, `npm run typecheck`, `npm run dev:web` (la interfaz sola en el navegador).

## En el celular (Android)

El núcleo vive en el celular del bot, con Termux. Paso a paso, en castellano simple: [docs/celular.md](docs/celular.md). Se instala pegando esto en Termux:

```bash
curl -fsSL https://raw.githubusercontent.com/JustSpangles/gerpersonal/main/scripts/termux/instalar.sh | bash
```

La guía completa del proyecto está en [CLAUDE.md](CLAUDE.md).

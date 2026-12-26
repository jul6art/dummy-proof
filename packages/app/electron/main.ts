import { fileURLToPath } from 'node:url';
import { app, BrowserWindow } from 'electron';

async function open(): Promise<void> {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  await window.loadFile(fileURLToPath(new URL('../ui/index.html', import.meta.url)));
}

app.on('window-all-closed', () => app.quit());

// Not awaited at the top level: Electron is ready only once this module has finished loading.
app
  .whenReady()
  .then(open)
  .catch((error: unknown) => {
    // Without its interface the app is a process nobody can see or close.
    console.error(error);
    app.exit(1);
  });

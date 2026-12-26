import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { Root } from './app/root';
import { Preferences } from './shell/preferences';
import { en } from './text/en';
import { fr } from './text/fr';

bootstrapApplication(Root, {
  providers: [provideAppInitializer(() => inject(Preferences).load())],
}).catch((error: unknown) => {
  console.error(error);
  // The language may be what could not be read: both are shown.
  const alert = document.createElement('div');
  alert.className = 'failure';
  alert.role = 'alert';
  for (const text of [en['shell.failed'], fr['shell.failed'], String(error)]) {
    const line = document.createElement('p');
    line.textContent = text;
    alert.append(line);
  }
  document.body.replaceChildren(alert);
});

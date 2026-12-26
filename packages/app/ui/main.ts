import { bootstrapApplication } from '@angular/platform-browser';
import { Root } from './app/root';

bootstrapApplication(Root).catch((error: unknown) => console.error(error));

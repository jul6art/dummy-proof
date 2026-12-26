import { computed, Injectable, inject, Pipe, type PipeTransform } from '@angular/core';
import { Preferences } from '../shell/preferences';
import { type Catalogue, en, type TextKey } from './en';
import { fr } from './fr';

@Injectable({ providedIn: 'root' })
export class Translator {
  private readonly preferences = inject(Preferences);
  private readonly catalogue = computed<Catalogue>(() => (this.preferences.language() === 'fr' ? fr : en));

  text(key: TextKey): string {
    return this.catalogue()[key];
  }

  /** 60% in English, 60 % in French. */
  percent(value: number): string {
    return new Intl.NumberFormat(this.preferences.language(), { style: 'percent' }).format(value / 100);
  }
}

/** Not pure: the same key gives another text when the language changes. */
@Pipe({ name: 't', pure: false })
export class T implements PipeTransform {
  private readonly translator = inject(Translator);

  transform(key: TextKey): string {
    return this.translator.text(key);
  }
}

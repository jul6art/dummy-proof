import { computed, Injectable, inject, Pipe, type PipeTransform } from '@angular/core';
import { Preferences } from '../shell/preferences';
import { type Catalogue, en, type TextKey, type Values } from './en';
import { fr } from './fr';

@Injectable({ providedIn: 'root' })
export class Translator {
  private readonly preferences = inject(Preferences);
  private readonly catalogue = computed<Catalogue>(() => (this.preferences.language() === 'fr' ? fr : en));

  /** The text of a key, its `{names}` replaced by the values given. */
  text<Key extends TextKey>(key: Key, ...[values]: Values<Key>): string {
    const given: Record<string, string | number> = values ?? {};
    return this.catalogue()[key].replace(/\{(\w+)\}/g, (_, name: string) => String(given[name]));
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

  transform<Key extends TextKey>(key: Key, ...values: Values<Key>): string {
    return this.translator.text(key, ...values);
  }
}

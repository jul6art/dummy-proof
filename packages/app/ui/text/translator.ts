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

  /** A text of the project, in the language of the person when it is there. */
  own(text: string | Readonly<Record<string, string>>): string {
    if (typeof text === 'string') return text;
    return text[this.preferences.language()] ?? text.en ?? Object.values(text)[0] ?? '';
  }

  date(at: string): string {
    const how = { dateStyle: 'medium', timeStyle: 'short' } as const;
    return new Intl.DateTimeFormat(this.preferences.language(), how).format(new Date(at));
  }

  /** The hour, with its day when it is not the one of what is said beside it. */
  time(at: string, beside: string = at): string {
    const [one, other] = [new Date(at), new Date(beside)];
    if (one.toDateString() !== other.toDateString()) return this.date(at);
    return new Intl.DateTimeFormat(this.preferences.language(), { timeStyle: 'short' }).format(one);
  }

  /** The name of a language, from its code. */
  language(tag: string): string {
    const locale = this.preferences.language();
    try {
      const name = new Intl.DisplayNames([locale], { type: 'language', fallback: 'none' }).of(tag);
      return name ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : tag;
    } catch {
      return tag;
    }
  }

  /** 1.2 MB in English, 1,2 Mo in French. */
  size(bytes: number): string {
    const [unit, by] = (
      bytes < 1_000 ? ['byte', 1] : bytes < 1_000_000 ? ['kilobyte', 1_000] : ['megabyte', 1_000_000]
    ) as ['byte' | 'kilobyte' | 'megabyte', number];
    const how = { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 } as const;
    return new Intl.NumberFormat(this.preferences.language(), how).format(bytes / by);
  }

  /** 60% in English, 60 % in French. */
  percent(value: number): string {
    return new Intl.NumberFormat(this.preferences.language(), { style: 'percent' }).format(value / 100);
  }

  /** $1.23 in English, 1,23 $US in French. */
  dollars(value: number): string {
    const inDollars = { style: 'currency', currency: 'USD' } as const;
    return new Intl.NumberFormat(this.preferences.language(), inDollars).format(value);
  }

  /** A day of the calendar, the same wherever the person is. */
  day(at: number): string {
    const inFull = { dateStyle: 'long', timeZone: 'UTC' } as const;
    return new Intl.DateTimeFormat(this.preferences.language(), inFull).format(at);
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

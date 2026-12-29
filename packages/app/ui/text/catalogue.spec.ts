import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AST,
  ASTWithSource,
  Binary,
  BindingPipe,
  Conditional,
  Interpolation,
  LiteralPrimitive,
  ParenthesizedExpression,
  parseTemplate,
  TemplateLiteral,
  type TmplAstBoundAttribute,
  TmplAstBoundText,
  TmplAstLetDeclaration,
  TmplAstText,
  type TmplAstTextAttribute,
} from '@angular/compiler';
import { en, type TextKey } from './en';
import { fr } from './fr';
import type { Translator } from './translator';

const ui = join(process.cwd(), 'ui');
const sources = readdirSync(ui, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
  .map((file) => ({ file, text: readFileSync(join(ui, file), 'utf8') }));

/** Names, which no language changes. */
const names = ['Dummy-Proof', 'Powered by', 'devinthehood', 'Claude Code', 'Codex'];
/** The attributes and the inputs a person reads or hears. */
const spoken = ['alt', 'aria-label', 'aria-description', 'hint', 'label', 'placeholder', 'proof', 'title'];

/** The texts an expression can show. What goes through the catalogue, or is only compared, is not one. */
function shown(ast: AST): string[] {
  if (ast instanceof ASTWithSource) return shown(ast.ast);
  if (ast instanceof Interpolation) return [...ast.strings, ...ast.expressions.flatMap(shown)];
  if (ast instanceof LiteralPrimitive) return typeof ast.value === 'string' ? [ast.value] : [];
  if (ast instanceof ParenthesizedExpression) return shown(ast.expression);
  if (ast instanceof Conditional) return [ast.trueExp, ast.falseExp].flatMap(shown);
  if (ast instanceof BindingPipe) return ast.name === 't' ? [] : shown(ast.exp);
  if (ast instanceof TemplateLiteral) {
    return [...ast.elements.map(({ text }) => text), ...ast.expressions.flatMap(shown)];
  }
  if (ast instanceof Binary) return /^[!=<>]/.test(ast.operation) ? [] : [ast.left, ast.right].flatMap(shown);
  return [];
}

/** Every text written in a template instead of coming from the catalogue. */
function hardcoded(template: string): string[] {
  const found: string[] = [];
  const keep = (text: string) => {
    const left = names.reduce((rest, name) => rest.replaceAll(name, ''), text);
    if (/\p{L}/u.test(left)) found.push(text.trim());
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    if (value instanceof TmplAstText) keep(value.value);
    if (value instanceof TmplAstBoundText || value instanceof TmplAstLetDeclaration) {
      shown(value.value).forEach(keep);
    }
    const node = value as Record<string, unknown>;
    for (const attribute of (node.attributes ?? []) as TmplAstTextAttribute[]) {
      if (spoken.includes(attribute.name)) keep(attribute.value);
    }
    for (const input of (node.inputs ?? []) as TmplAstBoundAttribute[]) {
      if (spoken.includes(input.name)) shown(input.value).forEach(keep);
    }
    for (const branch of ['children', 'branches', 'groups', 'cases', 'empty']) visit(node[branch]);
  };
  const { nodes, errors } = parseTemplate(template, 'template.html');
  if (errors) throw new Error(String(errors));
  visit(nodes);
  return found;
}

describe('the catalogue', () => {
  it('has the same keys in every language, and no empty text', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    for (const text of [...Object.values(en), ...Object.values(fr)]) expect(text.trim()).not.toBe('');
  });

  it('names the same values in every language', () => {
    const named = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();
    for (const key of Object.keys(en) as TextKey[]) expect(named(fr[key]), key).toEqual(named(en[key]));
  });

  it('is not asked for a text without its values, or the build fails', () => {
    const wrong = (translator: Translator) => [
      // @ts-expect-error: the name is missing.
      translator.text('projects.forget.one'),
      // @ts-expect-error: the text takes another name.
      translator.text('projects.forget.one', { project: 'Clinic' }),
      // @ts-expect-error: the text takes no value.
      translator.text('projects.none', { name: 'Clinic' }),
    ];
    expect(wrong).toBeTypeOf('function');
  });

  it('has no key that nothing uses', () => {
    const code = sources
      .filter(({ file }) => !/^text[\\/](en|fr)\.ts$/.test(file))
      .map(({ text }) => text)
      .join('\n');
    expect(Object.keys(en).filter((key) => !code.includes(`'${key}'`))).toEqual([]);
  });

  it('is where every text of the templates comes from', () => {
    let read = 0;
    for (const { file, text } of sources) {
      const templates = [...text.matchAll(/\btemplate: (?:`([^`]*)`|'([^'\n]*)')/g)];
      read += templates.length;
      for (const [, long, short] of templates) expect(hardcoded(long ?? short ?? ''), file).toEqual([]);
    }
    const components = sources.flatMap(({ text }) => text.match(/^@Component\(/gm) ?? []);
    expect(read).toBe(components.length);
    expect(read).toBeGreaterThan(0);
    // It reads every template there is: seconds, on a small computer.
  }, 60_000);

  it('would see a text left in a template, wherever it hides', () => {
    expect(hardcoded('<p>Hello</p>')).toEqual(['Hello']);
    expect(hardcoded('@if (a) { <p>{{ n }} items</p> } @else { <b>None</b> }')).toEqual(['items', 'None']);
    expect(hardcoded('@for (a of b; track a) { <i>Row</i> } @empty { Empty }')).toEqual(['Row', 'Empty']);
    expect(hardcoded('@switch (a) { @case (1) { One } @default { Other } }')).toEqual(['One', 'Other']);
    expect(hardcoded('<input placeholder="Search" class="wide" />')).toEqual(['Search']);
    expect(hardcoded("{{ 'Hard' }} {{ a ? 'Yes' : 'No' }} {{ 'a' + b }}")).toEqual([
      'Hard',
      'Yes',
      'No',
      'a',
    ]);
    expect(hardcoded(`<p [attr.aria-label]="'Label'" [title]="\`Row \${n}\`"></p>`)).toEqual([
      'Label',
      'Row',
    ]);
    expect(hardcoded('<dp-box proof="waiting" /><dp-toggle hint="Each" />')).toEqual(['waiting', 'Each']);
    expect(hardcoded("@let word = 'Hard'; {{ word }}")).toEqual(['Hard']);
    expect(hardcoded("{{ (a === 'x' ? 'one.key' : 'two.key') | t }}<b [class]=\"'x'\"></b>")).toEqual([]);
    expect(hardcoded("<p title='Dummy-Proof'>{{ 'a.key' | t }} · 3</p>")).toEqual([]);
  });
});

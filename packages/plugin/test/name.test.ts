import { engineVersion } from '@dummy-proof/engine';
import { builtOnEngine, pluginName } from '@dummy-proof/plugin';
import { expect, it } from 'vitest';

it('has a name that does not pass for a plugin of the vendor of the agent', () => {
  expect(pluginName).toBe('dummy-proof');
  expect(pluginName).not.toMatch(/claude|anthropic/i);
});

it('loads the engine without the app', () => {
  expect(builtOnEngine).toBe(engineVersion);
});

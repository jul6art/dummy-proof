// Loaded before the app: lists every path its main process touches, and every program it starts. What those
// programs read is not seen from here.
const childProcess = require('node:child_process');
const fs = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');

/** @type {string[]} */
const touched = [];
/** @type {string[][]} */
const started = [];
Object.assign(globalThis, { touched, started });

/** Puts a witness in front of every function of a module. @param {any} owner @param {(args: any[]) => void} see */
function watch(owner, see) {
  for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(owner))) {
    // The names with a capital are classes.
    if (typeof value !== 'function' || !/^[a-z]/.test(name)) continue;
    const witness = function (/** @type {any[]} */ ...args) {
      see(args);
      // @ts-expect-error: whatever it is called on.
      return value.apply(this, args);
    };
    owner[name] = Object.defineProperties(witness, Object.getOwnPropertyDescriptors(value));
  }
}

/** @param {any[]} args */
function touch([path]) {
  if (typeof path === 'string' || path instanceof URL || Buffer.isBuffer(path)) touched.push(String(path));
}

watch(fs, touch);
watch(fs.promises, touch);
watch(childProcess, ([file, args]) => started.push([file, ...(Array.isArray(args) ? args : [])]));
syncBuiltinESMExports();

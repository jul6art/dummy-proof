// Loaded before the app: lists what its main process opens through Node, which Chromium's proxy does not see.
// Electron only takes CommonJS here.
const { Socket } = require('node:net');
const dgram = require('node:dgram');

/** @type {string[]} */
const connections = [];
Object.assign(globalThis, { connections });

/** @param {any} owner @param {string} name */
function watch(owner, name) {
  const original = owner[name];
  owner[name] = function (/** @type {unknown[]} */ ...args) {
    connections.push(name);
    return original.apply(this, args);
  };
}

watch(Socket.prototype, 'connect');
watch(dgram.Socket.prototype, 'send');

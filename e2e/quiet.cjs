// Loaded before the app: its windows open without coming to the front. The keys of the person at work on this
// computer stay out of the tests, and the tests out of their way.
const { app, BrowserWindow } = require('electron');

if (process.platform === 'darwin') app.setActivationPolicy('accessory');
BrowserWindow.prototype.show = BrowserWindow.prototype.showInactive;

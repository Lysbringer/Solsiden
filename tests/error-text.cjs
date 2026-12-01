const { test } = require('node:test');
const assert = require('node:assert/strict');
const { errorText } = require('../dist-electron/shared/error-text.js');

test('errorText strips the Electron IPC prefix', () => {
 assert.equal(errorText(new Error("Error invoking remote method 'x:y': Error: Nøkkelen er ugyldig.")), 'Nøkkelen er ugyldig.');
 assert.equal(errorText(new Error("Error invoking remote method 'x:y': Noe gikk galt.")), 'Noe gikk galt.');
 assert.equal(errorText("Error: Error invoking remote method 'a': Error: Feil"), 'Feil');
});
test('errorText keeps ordinary messages and handles non-Errors', () => {
 assert.equal(errorText(new Error('Vanlig feil')), 'Vanlig feil');
 assert.equal(errorText('tekst'), 'tekst');
 assert.equal(errorText(42), '42');
});

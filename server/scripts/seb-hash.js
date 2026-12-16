'use strict';
// Calcule les en-têtes que Safe Exam Browser enverrait pour une adresse et des clés données.
// Sert à tester la vérification du serveur SANS installer SEB :
//   node server/scripts/seb-hash.js https://quest.flem.pro/jouer <config-key> [browser-exam-key]
// puis copier les en-têtes affichés dans un curl (voir docs/safe-exam-browser.md).
const crypto = require('crypto');
const [url, configKey, examKey] = process.argv.slice(2);
if (!url || !configKey) {
  console.error('Usage : node server/scripts/seb-hash.js <adresse> <config-key> [browser-exam-key]');
  process.exit(2);
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const u = url.split('#')[0];
console.log(`-H "X-SafeExamBrowser-ConfigKeyHash: ${sha(u + configKey.toLowerCase())}"`);
if (examKey) console.log(`-H "X-SafeExamBrowser-RequestHash: ${sha(u + examKey.toLowerCase())}"`);

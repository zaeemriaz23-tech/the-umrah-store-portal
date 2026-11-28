/* Regression: the website chat assistant must always produce a sensible answer without any AI key. */
const assert = require('assert');
process.env.DATA_DIR = require('fs').mkdtempSync(require('os').tmpdir() + '/chatbot-');
const Bot = require('../lib/chatbot');
(async () => {
  const v = await Bot.answer('what vehicles do you have for transfer?', []); assert(/45 passengers/.test(v) && /Hiace/.test(v), 'fleet answer: ' + v);
  assert(/bank-accounts/.test(await Bot.answer('how can I pay', [])));
  assert(/Assalam/.test(await Bot.answer('hello', [])));
  assert(/passed it to our team/.test(await Bot.answer('zzz qqq', [])), 'unknown questions are handed to the team');
  console.log('chatbot-test: OK'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

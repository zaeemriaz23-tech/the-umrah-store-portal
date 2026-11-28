/* Regression: Brand.cleanDoc must never rewrite CSS selectors inside <style> blocks. */
const assert = require('assert');
const Brand = require('../lib/brand');
const css = '.bkc .fl{display:grid}.a :hover{color:red}.x  .y{margin:0}';
const html = `<html><head><style>${css}</style></head><body><p>Hello  world .</p></body></html>`;
const out = Brand.cleanDoc(html);
assert(out.includes(css), 'style block must be untouched, got: ' + out);
assert(!out.includes('world .'), 'prose punctuation tidy should still run outside <style>');
const js = "<script>a.select();b.remove();f(function(){x()})</script>";
assert(Brand.cleanDoc('<p>hi</p>' + js).includes(js), 'executable scripts must keep their parentheses');
assert.strictEqual(Brand.cleanDoc(''), '');
assert.strictEqual(Brand.cleanDoc(null), '');
console.log('clean-doc-css-test: OK');

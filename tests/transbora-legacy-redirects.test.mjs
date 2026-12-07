import test from 'node:test';
import assert from 'node:assert/strict';
import {redirectsFor} from '../scripts/netlify-legacy-redirects.mjs';

test('legacy cutover bridge redirects only existing HTML pages; never API writes or fragments',()=>{
  const result=redirectsFor('https://transbora.example.com/');
  assert.equal(result,'/choix.html https://transbora.example.com/choix.html 302!\n'+
    '/suivi.html https://transbora.example.com/suivi.html 302!\n'+
    '/organisation.html https://transbora.example.com/organisation.html 302!\n');
  assert.doesNotMatch(result, /api|#/);
  for(const u of ['http://example.com','https://foo.netlify.app','https://example.com/a',
    'https://pass@login.example.com','https://example.com/#fragment','https://foo.invalid','https://example.com:8443'])
    assert.throws(()=>redirectsFor(u));
});

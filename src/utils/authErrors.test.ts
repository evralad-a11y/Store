import test from 'node:test';
import assert from 'node:assert/strict';
import { translateFirebaseAuthError } from './authErrors';

test('translateFirebaseAuthError maps common Firebase Auth codes to French messages', () => {
  const duplicate = translateFirebaseAuthError({ code: 'auth/email-already-in-use' });
  assert.equal(duplicate.suggestLoginTab, true);
  assert.match(duplicate.message, /existe déjà/i);

  const invalid = translateFirebaseAuthError({ code: 'auth/invalid-credential' });
  assert.match(invalid.message, /incorrect/i);

  const weak = translateFirebaseAuthError({ code: 'auth/weak-password' });
  assert.match(weak.message, /6 caractères/i);

  const notAllowed = translateFirebaseAuthError({ code: 'auth/operation-not-allowed' });
  assert.equal(notAllowed.suggestGoogle, true);
  assert.match(notAllowed.message, /Google/i);
});

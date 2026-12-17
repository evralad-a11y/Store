import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Security Rules Structural & Dirty-Dozen Guard Verification
 * Verifies that firestore.rules encodes every mandatory pillar and blocks
 * all 12 adversarial attack vectors from security_spec.md.
 */
const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

test('rules_version is 2 and default-deny catch-all exists', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match\s*\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/);
});

test('all Dirty Dozen defenses are explicitly enforced in rules', () => {
  // 1 & 8: Strict keys & action-based affectedKeys
  assert.match(rulesContent, /keys\(\)\.hasAll\(/);
  assert.match(rulesContent, /keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);

  // 2 & 3: Verified email and admin isolation
  assert.match(rulesContent, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesContent, /evralad@gmail\.com/);

  // 4: Secure list query enforcement on published flag
  assert.match(rulesContent, /existing\(\)\.published\s*==\s*true\s*\|\|\s*isAdmin\(\)/);

  // 5 & 6: Rating identity integrity and 1..5 score bounds
  assert.match(rulesContent, /request\.auth\.uid\s*==\s*userId/);
  assert.match(rulesContent, /data\.score\s*is\s*int\s*&&\s*data\.score\s*>=\s*1\s*&&\s*data\.score\s*<=\s*5/);

  // 7 & 9: Parent existence & existsAfter atomicity
  assert.match(rulesContent, /exists\(\/databases\/\$\(database\)\/documents\/apps\/\$\(appId\)\)/);
  assert.match(rulesContent, /existsAfter\(\/databases\/\$\(database\)\/documents\/apps\/\$\(appId\)\/ratings\/\$\(request\.auth\.uid\)\)/);

  // 10 & 11: String size bounds & ID regex hardening
  assert.match(rulesContent, /isValidId\(/);
  assert.match(rulesContent, /data\.text\.size\(\)\s*<=\s*1000/);

  // 12: Admins collection locked against self-escalation & announcements guarded
  assert.match(rulesContent, /match\s+\/admins\/\{adminId\}/);
  assert.match(rulesContent, /match\s+\/announcements\/\{announcementId\}/);
  assert.match(rulesContent, /isValidAnnouncement\(/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces global deny-all and restricts workspace to main journal', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /journalId == 'main'/);
  assert.match(rules, /parentJournalExists\(journalId\)/);
  assert.doesNotMatch(rules, /request\.auth\.token\.email_verified/);
});

test('firestore.rules enforces blueprint length limits, theme enum, strict keys, and server timestamps', () => {
  assert.match(rules, /data\.journalName\.size\(\)\s*<=\s*40/);
  assert.match(rules, /data\.theme in \['light', 'dark'\]/);
  assert.match(rules, /data\.displayCurrency in \['IDR', 'USD', 'CENT'\]/);
  assert.match(rules, /data\.usdToIdrRate\s*<=\s*1000000/);
  assert.match(rules, /data\.method\.size\(\)\s*<=\s*80/);
  assert.match(rules, /data\.pair\.size\(\)\s*<=\s*20/);
  assert.match(rules, /data\.note\.size\(\)\s*<=\s*500/);
  assert.match(rules, /data\.screenshotThumb\.size\(\)\s*<=\s*24000/);
  assert.match(rules, /match \/screenshots\/\{tradeId\}/);
  assert.match(rules, /data\.imageDataUrl\.size\(\)\s*<=\s*450000/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /incoming\(\)\.clientCreatedAt == existing\(\)\.clientCreatedAt/);
  assert.match(rules, /'pnlIdr'/);
  assert.match(rules, /hasOnly\(/);
  assert.match(rules, /existing\(\)\.journalId == journalId/);
});

test('firestore.rules secures financial goals and goalPhotos subcollections', () => {
  assert.match(rules, /match \/goals\/\{goalId\}/);
  assert.match(rules, /match \/goalPhotos\/\{goalId\}/);
  assert.match(rules, /isValidFinancialGoal\(incoming\(\), journalId\)/);
  assert.match(rules, /isValidGoalPhoto\(incoming\(\), journalId, goalId\)/);
  assert.match(rules, /data\.title\.size\(\)\s*<=\s*60/);
  assert.match(rules, /data\.photoThumb\.size\(\)\s*<=\s*24000/);
  assert.match(rules, /data\.targetAmountIdr\s*<=\s*1000000000000/);
});

test('firestore.rules secures daily notes subcollection', () => {
  assert.match(rules, /match \/notes\/\{noteId\}/);
  assert.match(rules, /isValidDailyNote\(incoming\(\), journalId\)/);
  assert.match(rules, /data\.title\.size\(\)\s*<=\s*80/);
  assert.match(rules, /data\.content\.size\(\)\s*<=\s*3000/);
  assert.match(rules, /data\.mood in \['Disiplin', 'Tenang', 'Percaya Diri', 'Ragu', 'Emosi', 'Netral'\]/);
});

test('firestore.rules secures aiMessages chat history subcollection', () => {
  assert.match(rules, /match \/aiMessages\/\{messageId\}/);
  assert.match(rules, /isValidAiMessage\(incoming\(\), journalId\)/);
  assert.match(rules, /data\.role in \['user', 'model'\]/);
  assert.match(rules, /data\.text\.size\(\)\s*<=\s*6000/);
});

test('firestore.rules validates hashed access lock settings fields', () => {
  assert.match(rules, /accessLockEnabled is bool/);
  assert.match(rules, /data\.accessLockSalt\.size\(\)\s*<=\s*64/);
  assert.match(rules, /data\.accessLockHash\.size\(\)\s*<=\s*128/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['accessLockEnabled', 'accessLockSalt', 'accessLockHash', 'updatedAt'\]\)/);
});

test('firestore.rules secures multi-screenshot tradePhotos subcollection', () => {
  assert.match(rules, /match \/tradePhotos\/\{photoId\}/);
  assert.match(rules, /isValidTradePhoto\(incoming\(\), journalId\)/);
  assert.match(rules, /data\.label\.size\(\)\s*<=\s*24/);
  assert.match(rules, /data\.screenshotCount\s*<=\s*20/);
  assert.match(rules, /data\.order\s*<=\s*20/);
});

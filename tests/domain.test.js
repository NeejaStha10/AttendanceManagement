const test = require('node:test');
const assert = require('node:assert/strict');
const { calculatePercentage, isValidDate, isValidStatus, accountConflict } = require('../lib/domain');

test('attendance percentage counts recorded Present sessions and handles zero records', () => {
  assert.equal(calculatePercentage([
    { status: 'Present' }, { status: 'Present' }, { status: 'Absent' }, { status: 'Absent' }, { status: 'Absent' }
  ]), 40);
  assert.equal(calculatePercentage([]), null);
});

test('date and attendance status validation reject malformed values', () => {
  assert.equal(isValidDate('2026-12-03'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('03/12/2026'), false);
  assert.equal(isValidStatus('Present'), true);
  assert.equal(isValidStatus('Excused'), false);
});

test('account uniqueness is case-insensitive and permits the edited account', () => {
  const accounts = [{ id: 'one', username: 'Teacher1', email: 'teacher@example.test' }];
  assert.equal(accountConflict(accounts, 'teacher1', 'other@example.test'), true);
  assert.equal(accountConflict(accounts, 'other', 'TEACHER@example.test'), true);
  assert.equal(accountConflict(accounts, 'teacher1', 'teacher@example.test', 'one'), false);
});

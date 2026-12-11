const { randomUUID } = require('node:crypto');

function calculatePercentage(records) {
  if (!records.length) return null;
  const present = records.filter((record) => record.status === 'Present').length;
  return Math.round((present / records.length) * 10000) / 100;
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isValidStatus(status) {
  return status === 'Present' || status === 'Absent';
}

function newId(prefix) {
  return `${prefix}-${randomUUID()}`;
}

function normalized(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

function accountConflict(accounts, username, email, exceptId) {
  return accounts.some((account) =>
    account.id !== exceptId &&
    (normalized(account.username) === normalized(username) ||
      normalized(account.email) === normalized(email))
  );
}

module.exports = { accountConflict, calculatePercentage, isValidDate, isValidStatus, newId, normalized };

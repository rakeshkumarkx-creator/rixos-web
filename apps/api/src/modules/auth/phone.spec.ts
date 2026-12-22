import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from './phone';

describe('normalizePhone', () => {
  it('canonicalizes +91 formatted numbers to 10 digits', () => {
    assert.equal(normalizePhone('+91 98765 43210'), '9876543210');
    assert.equal(normalizePhone('919876543210'), '9876543210');
    assert.equal(normalizePhone('+919876543210'), '9876543210');
  });

  it('strips trunk zero and formatting', () => {
    assert.equal(normalizePhone('09876543210'), '9876543210');
    assert.equal(normalizePhone('98765-43210'), '9876543210');
    assert.equal(normalizePhone(' 9876543210 '), '9876543210');
  });

  it('keeps international numbers as full digit strings', () => {
    assert.equal(normalizePhone('+1 415 555 0132'), '14155550132');
  });

  it('rejects invalid numbers', () => {
    assert.equal(normalizePhone('12345'), null);
    assert.equal(normalizePhone(''), null);
    assert.equal(normalizePhone('abcdefghij'), null);
    assert.equal(normalizePhone(undefined), null);
    assert.equal(normalizePhone(null), null);
    assert.equal(normalizePhone(9876543210), null);
  });
});

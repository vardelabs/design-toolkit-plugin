import { test } from 'node:test';

const REQUIRED = process.env.VL_REQUIRE_DEPS === '1';
const named = new Set();

// The value for a test's `skip` option: false when the dependency is present, else the reason to skip.
// With VL_REQUIRE_DEPS=1 a missing dependency also fails the run, once, by name.
export function missingDep(name, present, reason = `no ${name} installed`) {
  if (present) return false;
  if (REQUIRED && !named.has(name)) {
    named.add(name);
    test(`VL_REQUIRE_DEPS=1: ${name} is installed`, () => {
      throw new Error(`${name} is missing, so the tests that need it would skip`);
    });
  }
  return reason;
}

import assert from 'node:assert/strict';

const OK = { found: true, code: 0, stdout: '', stderr: '' };

// Stands in for the real runner. `script` lists the calls a test expects:
//   { tool: 'sbx', args: ['ls'], result: { stdout: '...' } }
// Each entry answers one call. `calls` records what was run, in order.
export function createFakeRunner(script = []) {
  const remaining = [...script];
  const calls = [];
  const unscripted = [];

  async function run(tool, args = [], options = {}) {
    calls.push({ tool, args, interactive: options.interactive ?? false });
    const index = remaining.findIndex(
      (entry) => entry.tool === tool && JSON.stringify(entry.args ?? []) === JSON.stringify(args),
    );
    if (index === -1) {
      const call = [tool, ...args].join(' ');
      unscripted.push(call);
      throw new Error(`Unscripted call: ${call}`);
    }
    const [entry] = remaining.splice(index, 1);
    return { ...OK, ...entry.result };
  }

  // Call at the end of a test. Catches unscripted calls even if the code under test hid the error.
  function verify() {
    assert.deepEqual(unscripted, [], 'unscripted calls were made');
    assert.deepEqual(remaining, [], 'scripted calls were never made');
  }

  return { run, calls, verify };
}

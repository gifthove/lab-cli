import { spawn } from 'node:child_process';

// The only programs lab-cli may start. It never uses a shell, which would interpret special characters in arguments.
const TOOLS = ['sbx', 'git'];

// Returns run(tool, args, options). Tests pass their own `start`.
export function createRunner({ start = spawn } = {}) {
  return async function run(tool, args = [], { interactive = false } = {}) {
    if (!TOOLS.includes(tool)) throw new Error(`Unknown tool: ${tool}`);
    const options = {
      shell: false,
      stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      windowsHide: !interactive,
    };
    const begin = () => finish(start(tool, args, options));
    return interactive ? attached(begin) : begin();
  };
}

// Leaves Ctrl+C to the program that has the terminal, so lab-cli does not end before it.
async function attached(action) {
  const ignore = () => {};
  process.on('SIGINT', ignore);
  try {
    return await action();
  } finally {
    process.off('SIGINT', ignore);
  }
}

// Waits for the program to end. Failing is a result, not an exception.
function finish(child) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (text) => (stdout += text));
    child.stderr?.setEncoding('utf8').on('data', (text) => (stderr += text));
    child.on('error', (error) => resolve({ found: error.code !== 'ENOENT', code: null, stdout, stderr }));
    child.on('close', (code) => resolve({ found: true, code, stdout, stderr }));
  });
}

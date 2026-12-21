import { spawn } from 'node:child_process';

// The only programs lab-cli may start. Node cannot start a Windows .cmd file without a shell.
const TOOLS = {
  sbx: { cmdOnWindows: false },
  git: { cmdOnWindows: false },
  az: { cmdOnWindows: true },
};

const SAFE_IN_SHELL = /^[A-Za-z0-9\-_.=/]+$/;

// Returns run(tool, args, options). Tests pass their own `start` and `platform`.
export function createRunner({ start = spawn, platform = process.platform } = {}) {
  return async function run(tool, args = [], { interactive = false } = {}) {
    if (!Object.hasOwn(TOOLS, tool)) throw new Error(`Unknown tool: ${tool}`);
    const shell = platform === 'win32' && TOOLS[tool].cmdOnWindows;
    const options = {
      shell,
      stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      windowsHide: !interactive,
    };
    if (interactive) return attached(() => finish(start(tool, args, options)));
    if (!shell) return finish(start(tool, args, options));

    if (!args.every((arg) => SAFE_IN_SHELL.test(arg))) throw new Error(`Unsafe shell argument for ${tool}`);
    return finish(start([tool, ...args].join(' '), [], options));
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

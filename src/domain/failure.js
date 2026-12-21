export const FAILED = 1;
export const BAD_INPUT = 2;

// Replaces characters that could control the terminal. Use it for names lab-cli did not choose.
export function printable(text) {
  return text.replace(/\p{Cc}/gu, '?');
}

// An expected problem. `fix` is one line telling the user what to do next.
export function failure(message, fix, exitCode = FAILED) {
  return Object.assign(new Error(message), { fix, exitCode });
}

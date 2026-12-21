export const FAILED = 1;
export const BAD_INPUT = 2;

// An expected problem. `fix` is one line telling the user what to do next.
export function failure(message, fix, exitCode = FAILED) {
  return Object.assign(new Error(message), { fix, exitCode });
}

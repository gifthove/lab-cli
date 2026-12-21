#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { create, doctor } from '../src/application/commands.js';
import { validateSandboxName, validateSettings } from '../src/domain/config.js';
import { BAD_INPUT, FAILED, failure } from '../src/domain/failure.js';
import { loadSettingsFile, resolveFolder, scanFolder } from '../src/infrastructure/files.js';
import { createRunner } from '../src/infrastructure/runner.js';
import { createSandboxes, inspectMachine } from '../src/infrastructure/sbx.js';

const USAGE = `Usage:
  lab doctor
  lab create <name> <folder> [more folders]
  lab run <name>`;

const CONFIG_PATH = fileURLToPath(new URL('../lab.config.json', import.meta.url));

const COMMANDS = { doctor, create };

// Runs one command and returns the exit code. Tests replace the second argument.
export async function main(argv, overrides = {}) {
  const { commands, configPath, home, run, print, printError } = {
    commands: COMMANDS,
    configPath: CONFIG_PATH,
    home: homedir(),
    run: createRunner(),
    print: console.log,
    printError: console.error,
    ...overrides,
  };
  try {
    const [name, ...args] = argv;
    checkUsage(name, args);
    const settings = validateSettings(loadSettingsFile(configPath));
    if (!commands[name]) throw failure(`"${name}" is not available yet`, 'update lab-cli to a version that includes it');
    return await commands[name]({
      args,
      settings,
      print,
      home: resolveFolder(home) ?? home,
      platform: process.platform,
      files: { resolveFolder, scanFolder },
      sandboxes: createSandboxes(run),
      inspectMachine: async () => ({ ...(await inspectMachine(run)), nodeVersion: process.versions.node }),
    });
  } catch (error) {
    const known = error.fix !== undefined;
    printError(known ? error.message : 'lab-cli stopped because of an unexpected error');
    printError(`Fix: ${known ? error.fix : 'report this to your platform team, with the command you ran'}`);
    return known ? error.exitCode : FAILED;
  }
}

function checkUsage(name, args) {
  const usable =
    (name === 'doctor' && args.length === 0) ||
    (name === 'create' && args.length >= 2) ||
    (name === 'run' && args.length === 1);
  if (!usable) throw failure(USAGE, 'use one of the commands shown above', BAD_INPUT);
  if (name !== 'doctor') validateSandboxName(args[0]);
}

// Start only when run as a program, including through the link npm creates. Tests import this file.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}

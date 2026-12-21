#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as COMMANDS from '../src/application/commands.js';
import { resolveSettings, validateSandboxName } from '../src/domain/config.js';
import { BAD_INPUT, FAILED, failure } from '../src/domain/failure.js';
import { holdsHome, loadSettingsFile, resolveFolder, resolveHome, scanFolder } from '../src/infrastructure/files.js';
import { createRunner } from '../src/infrastructure/runner.js';
import { createSandboxes, inspectMachine } from '../src/infrastructure/sbx.js';
import { addFile, loadSpecKit, readSetup, removeLeftovers } from '../src/infrastructure/speckit.js';

const USAGE = `Usage:
  lab doctor
  lab create <name> <folder> [more folders] [--no-speckit]
  lab run <name>`;

const NO_SPECKIT = '--no-speckit';
const CONFIG_PATH = fileURLToPath(new URL('../lab.config.json', import.meta.url));

// Runs one command and returns the exit code. Tests replace the second argument.
export async function main(argv, overrides = {}) {
  const { commands, configPath, env, files, getHome, run, print, printError } = {
    commands: COMMANDS,
    configPath: CONFIG_PATH,
    env: process.env,
    files: {},
    getHome: homedir,
    run: createRunner(),
    print: console.log,
    printError: console.error,
    ...overrides,
  };
  try {
    const [name, ...rest] = argv;
    const args = name === 'create' ? rest.filter((arg) => arg !== NO_SPECKIT) : rest;
    checkUsage(name, args);
    const settings = resolveSettings(loadSettingsFile(configPath), env);
    return await commands[name]({
      args,
      settings,
      specKit: !rest.includes(NO_SPECKIT),
      print,
      platform: process.platform,
      files: {
        resolveFolder,
        scanFolder,
        holdsHome,
        resolveHome: () => resolveHome(getHome),
        loadSpecKit,
        readSetup,
        addFile,
        removeLeftovers,
        ...files,
      },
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

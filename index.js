#!/usr/bin/env node
const fs = require('fs').promises;
const path = require('path');
const prompts = require('prompts');
const { execSync } = require('child_process');
const packageJson = require('./package.json');

async function getTemplateFiles() {
  try {
    const localFiles = await fs.readdir(path.resolve(__dirname, 'template-files'));
    const remoteConfigPath = path.resolve(__dirname, 'remote-templates.json');
    let remoteTemplates = [];
    
    try {
      const remoteConfig = JSON.parse(await fs.readFile(remoteConfigPath, 'utf8'));
      if (Array.isArray(remoteConfig?.templates)) {
        remoteTemplates = remoteConfig.templates
          .filter(
            (t) =>
              t &&
              typeof t.filename === 'string' &&
              t.filename.trim().length > 0 &&
              typeof t.url === 'string' &&
              t.url.trim().length > 0,
          )
          .map((t) => ({
            ...t,
            isRemote: true,
          }));
      }
    } catch (e) {
      console.warn('No remote templates found or invalid config');
    }

    return [
      ...localFiles.map(f => ({ filename: f, isRemote: false })),
      ...remoteTemplates
    ];
  } catch (error) {
    console.error('Error reading template files:', error.message);
    process.exit(1);
  }
}

async function selectFile(files) {
  const response = await prompts({
    type: 'autocomplete',
    name: 'file',
    message: 'Select a file to copy:',
    choices: files.map(file => ({ 
      title: file.filename + (file.isRemote ? ' (remote)' : ''),
      value: file
    })),
  });

  return response.file;
}

function resolveDestinationPath(targetDir, filename) {
  if (typeof filename !== 'string' || !filename.trim()) {
    throw new Error('Template filename must be a non-empty string');
  }
  const rootDir = path.resolve(targetDir);
  const destinationPath = path.resolve(rootDir, filename);
  const rel = path.relative(rootDir, destinationPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Template filename "${filename}" resolves outside target directory`);
  }
  return destinationPath;
}

async function copyFile(template, targetDir = process.cwd()) {
  try {
    const destinationPath = resolveDestinationPath(targetDir, template?.filename);

    if (template.isRemote) {
      const response = await fetch(template.url);
      if (!response.ok) {
        throw new Error(
          `Failed to download "${template.filename}" (HTTP ${response.status})`,
        );
      }
      const content = await response.text();
      await fs.mkdir(path.dirname(destinationPath), { recursive: true });
      await fs.writeFile(destinationPath, content);
      console.log(`Remote file "${template.filename}" downloaded successfully to the current directory.`);
    } else {
      const sourcePath = path.resolve(__dirname, 'template-files', template.filename);
      await fs.mkdir(path.dirname(destinationPath), { recursive: true });
      await fs.copyFile(sourcePath, destinationPath);
      console.log(`File "${template.filename}" copied successfully to the current directory.`);
    }
    return true;
  } catch (error) {
    console.error('Error copying/downloading file:', error.message);
    return false;
  }
}

async function checkLatestVersion() {
  try {
    const response = await fetch('https://registry.npmjs.org/@tscircuit/plop');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const npmData = await response.json();
    const latest = npmData?.['dist-tags']?.latest;
    if (typeof latest !== 'string' || !latest.trim()) {
      throw new Error('Missing dist-tags.latest in registry response');
    }
    return latest;
  } catch (error) {
    throw new Error(`Failed to check latest version: ${error.message}`);
  }
}

async function checkForUpdates() {
  try {
    const latestVersion = await checkLatestVersion();
    const currentVersion = packageJson.version;
    
    if (latestVersion !== currentVersion) {
      const shouldUpdate = await prompts({
        type: 'confirm',
        name: 'value',
        message: `A new version of @tscircuit/plop is available (${latestVersion}). Would you like to update?`,
        initial: true
      });

      if (shouldUpdate.value) {
        console.log('Updating...');
        execSync('npm install -g @tscircuit/plop', { stdio: 'inherit' });
        console.log('Update complete! Please run the command again.');
        process.exit(0);
      }
    }
  } catch (error) {
    console.warn('Unable to check for updates:', error.message);
  }
}

async function main() {
  await checkForUpdates();
  const files = await getTemplateFiles();
  const selectedFile = await selectFile(files);

  if (selectedFile) {
    await copyFile(selectedFile);
  } else {
    console.log('No file selected. Exiting...');
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  getTemplateFiles,
  copyFile,
  checkLatestVersion,
};

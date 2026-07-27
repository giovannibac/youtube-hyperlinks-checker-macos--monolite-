/**
 * Utility script to manually download and setup Electron on macOS.
 * This fixes the "path.txt" ENOENT error caused by failed post-install scripts on macOS arm64/x64 under Node 24.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');

const ELECTRON_VERSION = '32.3.0';
const targetDir = path.join(__dirname, 'node_modules', 'electron');
const distDir = path.join(targetDir, 'dist');
const pathTxtFile = path.join(targetDir, 'path.txt');

// Helper to download a file, following redirects
function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);
    
    function get(currentUrl) {
      https.get(currentUrl, (response) => {
        if (response.statusCode === 301 || response.statusCode === 302) {
          get(response.headers.location);
          return;
        }
        
        if (response.statusCode !== 200) {
          reject(new Error(`Server returned status code: ${response.statusCode}`));
          return;
        }
        
        response.pipe(file);
        
        file.on('finish', () => {
          file.close(resolve);
        });
      }).on('error', (err) => {
        fs.unlink(destPath, () => reject(err));
      });
    }
    
    get(url);
  });
}

async function run() {
  console.log('=== macOS Electron Setup Utility ===');
  
  if (process.platform !== 'darwin') {
    // If run on a non-Mac system, warn but allow running in case of cross-compilation helpers
    console.warn('⚠️ Warning: You are not running on macOS. This script is helper-designed for macOS developers.');
  }

  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const zipName = `electron-v${ELECTRON_VERSION}-darwin-${arch}.zip`;
  const downloadUrl = `https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/${zipName}`;
  const tempZipPath = path.join(__dirname, zipName);

  console.log(`📍 Detected platform: macOS (${arch})`);
  console.log(`📍 Target Version: Electron v${ELECTRON_VERSION}`);
  console.log(`📍 Download URL: ${downloadUrl}`);
  
  if (!fs.existsSync(targetDir)) {
    console.log('Creating node_modules/electron directory...');
    fs.mkdirSync(targetDir, { recursive: true });
  }

  // Ensure index.js exists and is correct (the main entry point for the Electron package)
  const indexJsPath = path.join(targetDir, 'index.js');
  console.log('Writing/Overwriting electron/index.js entry point wrapper...');
  const wrapperCode = `
var fs = require('fs')
var path = require('path')

function getElectronPath () {
  if (process.env.ELECTRON_OVERRIDE_DIST_PATH) {
    return path.join(process.env.ELECTRON_OVERRIDE_DIST_PATH, 'Electron.app/Contents/MacOS/Electron')
  }
  var platformPath = path.join(__dirname, 'path.txt')
  if (fs.existsSync(platformPath)) {
    var executablePath = fs.readFileSync(platformPath, 'utf-8').trim()
    return path.join(__dirname, 'dist', executablePath)
  }
  throw new Error('Electron failed to install correctly, please delete node_modules/electron and try again')
}

module.exports = getElectronPath()
`;
  fs.writeFileSync(indexJsPath, wrapperCode.trim());

  // 1. Download
  console.log(`\nStep 1: Downloading Electron binary (approx. 100MB)... Please wait...`);
  try {
    await downloadFile(downloadUrl, tempZipPath);
    console.log('✅ Download completed successfully!');
  } catch (error) {
    console.error('❌ Failed to download Electron archive:', error.message);
    process.exit(1);
  }

  // 2. Unzip
  console.log(`\nStep 2: Extracting Electron archive to node_modules/electron/dist...`);
  try {
    if (fs.existsSync(distDir)) {
      console.log('Cleaning up existing dist directory...');
      fs.rmSync(distDir, { recursive: true, force: true });
    }
    fs.mkdirSync(distDir, { recursive: true });

    // Use fast and reliable Mac unzip command
    console.log('Running system unzip...');
    execSync(`unzip -q "${tempZipPath}" -d "${distDir}"`);
    console.log('✅ Extraction completed!');
  } catch (error) {
    console.error('❌ Failed to extract Electron binary:', error.message);
    // Cleanup ZIP
    try { fs.unlinkSync(tempZipPath); } catch (e) {}
    process.exit(1);
  }

  // Cleanup zip file
  try {
    fs.unlinkSync(tempZipPath);
  } catch (e) {}

  // 3. Make sure binary has execute permissions
  console.log('\nStep 3: Configuring file permissions...');
  try {
    const binaryPath = path.join(distDir, 'Electron.app', 'Contents', 'MacOS', 'Electron');
    if (fs.existsSync(binaryPath)) {
      execSync(`chmod +x "${binaryPath}"`);
      console.log('✅ Done! Executable permissions granted.');
    } else {
      console.warn('⚠️ Warning: Could not locate Electron binary inside extracted app directory.');
    }
  } catch (error) {
    console.warn('⚠️ Failed to chmod Electron executable:', error.message);
  }

  // 4. Create path.txt
  console.log('\nStep 4: Writing path.txt and restoring CLI scripts...');
  try {
    const relativeExecutablePath = 'Electron.app/Contents/MacOS/Electron';
    fs.writeFileSync(pathTxtFile, relativeExecutablePath);
    console.log(`✅ successfully created path.txt with value: "${relativeExecutablePath}"`);

    // Write node_modules/electron/cli.js
    const cliJsPath = path.join(targetDir, 'cli.js');
    console.log('Writing electron/cli.js...');
    const cliCode = `#!/usr/bin/env node
const { spawn } = require('child_process');
const electronPath = require('./index.js');

const child = spawn(electronPath, process.argv.slice(2), { stdio: 'inherit' });
child.on('close', (code) => {
  process.exit(code || 0);
});

const handleTerminationSignal = (signal) => {
  process.on(signal, () => {
    if (!child.killed) {
      child.kill(signal);
    }
  });
};

handleTerminationSignal('SIGINT');
handleTerminationSignal('SIGTERM');
`;
    fs.writeFileSync(cliJsPath, cliCode.trim());
    fs.chmodSync(cliJsPath, '755');

    // Create node_modules/.bin/electron wrapper script
    const binDir = path.join(__dirname, 'node_modules', '.bin');
    if (!fs.existsSync(binDir)) {
      fs.mkdirSync(binDir, { recursive: true });
    }
    const binElectronPath = path.join(binDir, 'electron');
    console.log('Writing node_modules/.bin/electron runner wrapper...');
    const binWrapperCode = `#!/bin/sh
node "$(dirname "$0")/../electron/cli.js" "$@"
`;
    fs.writeFileSync(binElectronPath, binWrapperCode.trim());
    fs.chmodSync(binElectronPath, '755');
    console.log('✅ CLI scripts restored successfully!');
  } catch (error) {
    console.error('❌ Failed to write path.txt or CLI wrappers:', error.message);
    process.exit(1);
  }

  console.log('\n🌟 SETUP COMPLETED SUCCESSFULLY! 🌟');
  console.log('You can now run:');
  console.log('👉 npm run electron:dev');
  console.log('inside Terminal 2 to launch your Electron app in hot reload developer mode!');
}

run();

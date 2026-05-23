'use strict';

const fs = require('node:fs');
const path = require('node:path');

const sourceRoot = path.join(__dirname, 'n8n-master');
const packagePath = path.join(sourceRoot, 'package.json');

if (!fs.existsSync(packagePath)) {
  console.error('n8n source was not found at tools/n8n-master.');
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
const cliPkgPath = path.join(sourceRoot, 'packages', 'cli', 'package.json');
const cliPkg = fs.existsSync(cliPkgPath) ? JSON.parse(fs.readFileSync(cliPkgPath, 'utf8')) : {};

console.log(`n8n source: ${sourceRoot}`);
console.log(`monorepo version: ${pkg.version || 'unknown'}`);
console.log(`cli package version: ${cliPkg.version || 'unknown'}`);
console.log(`required node: ${pkg.engines && pkg.engines.node ? pkg.engines.node : 'unknown'}`);
console.log(`package manager: ${pkg.packageManager || 'unknown'}`);
console.log('runtime command: .\\tools\\npm.cmd run n8n:start');

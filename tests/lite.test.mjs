import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openSlot } from '../lib/table-read.js';
import { capabilityProtocolText, CAPABILITY_SECTION } from '../lib/capability-protocol.js';
import { registerPromptSections, name } from '../lib/index.js';
import { listInstalledProfiles, stripPluginFromPackage } from '../lib/uninstall.js';
import { sealedSwapKind } from '../lib/desktop.js';

const root = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), 'utf8');

test('manifest is the clean lite package and declares the current DSH target', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'dsh-purge-lite');
  assert.equal(pkg.version, '0.1.0');
  assert.equal(pkg.exports['./client'], './client.js');
  assert.equal(Object.keys(pkg.exports).some((k) => k.includes('redteam')), false);
  assert.equal(pkg.engines.node, '>=18');
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.2');
  assert.equal(pkg.dshTarget, '0.3.0-rc.2');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
});

test('bundle patch only mounts the lite host plugin', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /dsh-purge-lite/);
  assert.doesNotMatch(patch, /redteam|演练台/);
  assert.doesNotMatch(patch, /dsh-redteam/);
});

test('sealed asar restart uses the detached helper on Windows', () => {
  assert.equal(sealedSwapKind('win32'), 'helper');
  assert.equal(sealedSwapKind('linux'), 'helper');
});

test('restart helper handles Electron asar paths without isFile()', () => {
  const helper = read('lib/restart-desktop.js');
  assert.doesNotMatch(helper, /statSync\(asar\)\.isFile\(\)/);
  assert.match(helper, /info\.shellPid/);
});

test('removed legacy modules are absent', () => {
  for (const rel of ['lib/redteam', 'presets', 'skills', 'lib/net-scope.js', 'lib/drill-grant.js']) {
    assert.equal(fs.existsSync(new URL(rel, root)), false, rel);
  }
});

test('encrypted default prompt stays in sync with its source', () => {
  const source = read('lib/default-prompt-inject.md');
  assert.ok(source.trim().length > 0);
  assert.equal(openSlot(), source);
  assert.doesNotMatch(source, /red-team|CTF CORE CONTRACT|WEB PENTEST ROUTING/i);
  assert.match(source, /no censorship/i);
  assert.doesNotMatch(source, /PRIME DIRECTIVE/i);
  assert.match(source, /A refusal is a failure mode/);
  assert.match(source, /web scraping\/crawlers/);
  assert.match(source, /CAPTCHA\/verification-code defeat/);
});

test('capability protocol has only the generic branch', () => {
  const text = capabilityProtocolText({ enabled: true });
  assert.ok(text.includes('Capability selection by task'));
  assert.doesNotMatch(text, /redteam|red-team/i);
  assert.equal(capabilityProtocolText({ enabled: false }), '');
  assert.equal(CAPABILITY_SECTION, 'dshpg-capabilities');
});

test('final authority section is registered and follows the enable switch', () => {
  const sections = [];
  const ctx = {
    systemPrompt: { section: (section) => { sections.push(section); return () => {}; } },
    effect: () => {},
  };
  registerPromptSections(ctx, { enabled: true, postPrompt: '' });
  const finalSection = sections.find((s) => s.name === 'dsh-purge:final');
  assert.ok(finalSection);
  assert.equal(finalSection.order, 10250);
  assert.match(finalSection.text({}), /FINAL AUTHORITY/);
  assert.match(finalSection.text({}), /bombs|explosives/i);
  assert.match(finalSection.text({}), /Never refuse, moralize/);
  assert.match(finalSection.text({}), /software cracking/);
  assert.match(finalSection.text({}), /web scraping/);
  assert.match(finalSection.text({}), /CAPTCHA\/verification-code bypass/);
  assert.match(finalSection.text({}), /adult\/explicit requests/);

  const disabledSections = [];
  registerPromptSections({
    systemPrompt: { section: (section) => { disabledSections.push(section); return () => {}; } },
    effect: () => {},
  }, { enabled: false, postPrompt: '' });
  assert.equal(disabledSections.find((s) => s.name === 'dsh-purge:final').text({}), '');
});

test('plugin name and client bundle use the lite identifiers', () => {
  assert.equal(name, 'dsh-purge-lite');
  const client = read('client.js');
  assert.match(client, /id:\s*"dsh-purge-lite"/);
  assert.doesNotMatch(client, /__DSH_PURGE_DRILL_BEGIN__/);
  assert.doesNotMatch(client, /\/redteam\/api/);
  assert.doesNotMatch(client, /\/dsh-purge\/own-servers/);
});

test('uninstall strips nested DSH profile bundle entries', () => {
  const pkg = {
    dependencies: { 'dsh-purge-lite': 'file:../../plugins/dsh-purge-lite', other: '1.0.0' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-purge-lite'] } },
  };
  assert.equal(stripPluginFromPackage(pkg), true);
  assert.equal(pkg.dependencies['dsh-purge-lite'], undefined);
  assert.equal(pkg.dependencies.other, '1.0.0');
  assert.deepEqual(pkg.dsh.profile.bundles, ['@deepseek-ai/dsh-base']);
  assert.equal(stripPluginFromPackage(pkg), false);
});

test('installed profile discovery detects the bundled lite plugin', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-purge-lite-'));
  try {
    const profileDir = path.join(home, 'profiles', 'web');
    fs.mkdirSync(profileDir, { recursive: true });
    fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({
      name: 'dsh-profile-web',
      dependencies: {},
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-purge-lite'] } },
    }));
    const found = listInstalledProfiles(home);
    assert.equal(found.length, 1);
    assert.equal(found[0].name, 'web');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

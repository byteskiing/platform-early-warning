import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, '../..');
const SRC_ROOT = path.join(FRONTEND_ROOT, 'src');
const DIST_ROOT = path.join(FRONTEND_ROOT, 'dist');
const SCENE_ROOT = path.join(SRC_ROOT, 'screens/coal-to-olefins/scene');
const COMPONENTS_ROOT = path.join(SRC_ROOT, 'screens/coal-to-olefins/components');
const COCKPIT_CSS_PATH = path.join(SRC_ROOT, 'screens/coal-to-olefins/styles/cockpit.css');

function listFilesRecursive(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function relPath(filePath: string): string {
  return path.relative(FRONTEND_ROOT, filePath).replace(/\\/g, '/');
}

function splitTopLevelSelectors(selectorText: string): string[] {
  const selectors: string[] = [];
  let current = '';
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i];
    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']' && bracketDepth > 0) bracketDepth--;

    if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      if (current.trim()) selectors.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) selectors.push(current.trim());
  return selectors;
}

function extractCssRuleSelectors(cssText: string): string[] {
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const foundSelectors: string[] = [];
  const atRuleStack: Array<{ isKeyframes: boolean }> = [];

  let buffer = '';
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '{') {
      const header = buffer.trim();
      buffer = '';
      if (header.startsWith('@')) {
        const isKeyframes = /^@(?:-webkit-|-moz-)?keyframes\b/i.test(header);
        atRuleStack.push({ isKeyframes });
      } else {
        const insideKeyframes = atRuleStack.some((item) => item.isKeyframes);
        if (!insideKeyframes && header.length > 0) {
          foundSelectors.push(...splitTopLevelSelectors(header));
        }
        atRuleStack.push({ isKeyframes: false });
      }
    } else if (ch === '}') {
      buffer = '';
      atRuleStack.pop();
    } else if (ch === ';') {
      const inAtRuleHeaderOrDecl = buffer.trim();
      if (inAtRuleHeaderOrDecl.startsWith('@')) {
        // e.g. @import ...;
        foundSelectors.push(inAtRuleHeaderOrDecl);
      }
      buffer = '';
    } else {
      buffer += ch;
    }
  }

  return foundSelectors;
}

describe('Early Warning static invariants', () => {
  const srcFiles = listFilesRecursive(SRC_ROOT);

  it('contains zero L1/L2/L3 identifiers or labels across frontend/src/', () => {
    const violations: string[] = [];
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\bL[123]\b/.test(line) || /\bL[123][A-Za-z0-9_]*/.test(line)) {
          violations.push(`${relPath(file)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('contains zero forbidden patterns (<iframe, postMessage, placeholder engine, cdn.jsdelivr.net, @shell-shared) in frontend/src/ and index.html', () => {
    const filesToCheck = [...srcFiles, path.join(FRONTEND_ROOT, 'index.html')];
    const violations: string[] = [];
    const forbiddenChecks: Array<{ name: string; pattern: RegExp }> = [
      { name: '<iframe', pattern: /<iframe\b/i },
      { name: 'postMessage', pattern: /\bpostMessage\b/ },
      { name: 'placeholder engine', pattern: /placeholder\s*(?:engine|data|provider|mode)/i },
      { name: 'cdn.jsdelivr.net', pattern: /cdn\.jsdelivr\.net/i },
      { name: '@shell-shared', pattern: /@shell-shared/ },
      { name: '@shared/', pattern: /['"]@shared\// },
      { name: '../shell/src', pattern: /\.\.\/shell\/src/ },
    ];

    for (const file of filesToCheck) {
      if (!fs.existsSync(file)) continue;
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        for (const check of forbiddenChecks) {
          if (check.pattern.test(line)) {
            violations.push(`${check.name} -> ${relPath(file)}:${idx + 1}: ${line.trim()}`);
          }
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('contains zero cdn.jsdelivr.net URLs in dist/ when build output exists', () => {
    if (!fs.existsSync(DIST_ROOT)) {
      return;
    }
    const distFiles = listFilesRecursive(DIST_ROOT).filter((file) =>
      /\.(js|mjs|cjs|css|html|json|map)$/i.test(file),
    );
    const violations: string[] = [];
    for (const file of distFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/cdn\.jsdelivr\.net/i.test(content)) {
        violations.push(relPath(file));
      }
    }
    expect(violations).toEqual([]);
  });

  it('enforces <= 450 lines per file under scene/', () => {
    const sceneFiles = listFilesRecursive(SCENE_ROOT);
    expect(sceneFiles.length).toBeGreaterThan(0);
    const oversized: string[] = [];
    for (const file of sceneFiles) {
      const lineCount = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      if (lineCount > 450) {
        oversized.push(`${relPath(file)} (${lineCount} lines)`);
      }
    }
    expect(oversized).toEqual([]);
  });

  it('enforces <= 350 lines per .tsx file under components/', () => {
    const componentFiles = listFilesRecursive(COMPONENTS_ROOT).filter((file) =>
      file.endsWith('.tsx'),
    );
    expect(componentFiles.length).toBeGreaterThan(0);
    const oversized: string[] = [];
    for (const file of componentFiles) {
      const lineCount = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      if (lineCount > 350) {
        oversized.push(`${relPath(file)} (${lineCount} lines)`);
      }
    }
    expect(oversized).toEqual([]);
  });

  it('scopes every CSS rule in cockpit.css strictly under .ew-cockpit-root with zero backdrop-filter or global leakage', () => {
    const cssText = fs.readFileSync(COCKPIT_CSS_PATH, 'utf8');
    expect(cssText).not.toMatch(/backdrop-filter/i);
    expect(cssText).not.toMatch(/@import\b/i);
    expect(cssText).not.toMatch(/@apply\b/i);

    const selectors = extractCssRuleSelectors(cssText);
    expect(selectors.length).toBeGreaterThan(0);

    const unscoped = selectors.filter(
      (sel) => !/^\.ew-cockpit-root(?=$|[\s.:[#>*+~])/.test(sel),
    );
    expect(unscoped).toEqual([]);

    const globalForbidden = selectors.filter((sel) =>
      /^(?:html|body|#root|:root|\*|::-webkit-scrollbar)\b/.test(sel),
    );
    expect(globalForbidden).toEqual([]);
  });
});

describe('Standalone repository boundary invariants', () => {
  const IMPORT_RE =
    /(?:from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"])/g;

  function resolveLocalModule(fromFile: string, spec: string): string | null {
    if (!spec.startsWith('.') && !spec.startsWith('@/')) return null;
    const base = spec.startsWith('@/')
      ? path.join(SRC_ROOT, spec.slice(2))
      : path.resolve(path.dirname(fromFile), spec);
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      path.join(base, 'index.ts'),
      path.join(base, 'index.tsx'),
    ];
    return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ?? null;
  }

  function collectStandaloneGraph(entry: string): string[] {
    const visited = new Set<string>();
    const queue = [entry];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      if (visited.has(current)) continue;
      visited.add(current);
      const content = fs.readFileSync(current, 'utf8');
      for (const match of content.matchAll(IMPORT_RE)) {
        const spec = match[1] ?? match[2] ?? match[3];
        if (!spec) continue;
        const resolved = resolveLocalModule(current, spec);
        if (resolved && !visited.has(resolved)) queue.push(resolved);
      }
    }
    return [...visited];
  }

  it('keeps the standalone bundle graph free of platform workspace dependencies', () => {
    const entry = path.join(SRC_ROOT, 'main.tsx');
    const graph = collectStandaloneGraph(entry);
    const offenders = graph
      .filter((file) => /@designer-common|@shell-shared|\.\.\/shell\/src/.test(fs.readFileSync(file, 'utf8')))
      .map(relPath);
    expect(offenders).toEqual([]);
    expect(graph.map(relPath)).toContain('src/StandaloneEarlyWarningModule.tsx');
    expect(graph.map(relPath)).not.toContain('src/EarlyWarningModule.tsx');
    expect(graph.map(relPath)).not.toContain('src/entry/EarlyWarningEntry.tsx');
  });

  it('routes the standalone shell to the cockpit module without the platform entry alias', () => {
    const appSource = fs.readFileSync(path.join(SRC_ROOT, 'App.tsx'), 'utf8');
    expect(appSource).toContain("from './StandaloneEarlyWarningModule'");
    expect(appSource).not.toContain('@/entry/EarlyWarningEntry');
    const standaloneConfig = fs.readFileSync(
      path.join(FRONTEND_ROOT, 'rsbuild.standalone.config.mjs'),
      'utf8',
    );
    expect(standaloneConfig).not.toContain('@/entry/EarlyWarningEntry');
  });
});

describe('Demo bundle boundary invariants', () => {
  const bridgePath = path.join(SRC_ROOT, 'providers', 'mockBridge.ts');

  it('keeps demo HTTP routes out of browsing components and the real provider', () => {
    const sourceFiles = [
      ...listFilesRecursive(path.join(SRC_ROOT, 'providers')),
      ...listFilesRecursive(path.join(SRC_ROOT, 'pages')),
      ...listFilesRecursive(path.join(SRC_ROOT, 'stores')),
      ...listFilesRecursive(path.join(SRC_ROOT, 'screens')).filter((file) => file.endsWith('.tsx') || file.endsWith('.ts')),
    ];
    const offenders = sourceFiles
      .filter((file) => relPath(file) !== relPath(bridgePath))
      .filter((file) => /\/api\/v1\/early-warning\/(warnings|agent|faults)/.test(fs.readFileSync(file, 'utf8')));
    expect(offenders.map(relPath)).toEqual([]);
  });

  it('keeps fixture sources exclusively in the mock server', () => {
    expect(fs.existsSync(path.resolve(FRONTEND_ROOT, '../mock/seedData.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(FRONTEND_ROOT, '../mock-server/seedData.mjs'))).toBe(true);
    expect(fs.readFileSync(bridgePath, 'utf8')).toContain('subscribeSignalROpc');
  });
});

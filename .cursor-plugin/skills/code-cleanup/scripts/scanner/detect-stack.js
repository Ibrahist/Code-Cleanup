import fs from 'node:fs';
import path from 'node:path';
import { checkBinaryInstalled } from './exec.js';
function readPackageJson(rootPath) {
    const pkgPath = path.join(rootPath, 'package.json');
    if (!fs.existsSync(pkgPath))
        return null;
    try {
        return JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    }
    catch {
        return null;
    }
}
function detectPackageManager(rootPath) {
    if (fs.existsSync(path.join(rootPath, 'pnpm-lock.yaml')) ||
        fs.existsSync(path.join(rootPath, 'pnpm-workspace.yaml'))) {
        return 'pnpm';
    }
    if (fs.existsSync(path.join(rootPath, 'yarn.lock')))
        return 'yarn';
    if (fs.existsSync(path.join(rootPath, 'bun.lock')) ||
        fs.existsSync(path.join(rootPath, 'bun.lockb'))) {
        return 'bun';
    }
    if (fs.existsSync(path.join(rootPath, 'package-lock.json')) ||
        fs.existsSync(path.join(rootPath, 'package.json'))) {
        return 'npm';
    }
    return 'unknown';
}
function hasAnyFileWithExtension(dir, extensions, depth = 0) {
    if (depth > 3)
        return false;
    let entries;
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    }
    catch {
        return false;
    }
    for (const entry of entries) {
        if (entry.name === 'node_modules' ||
            entry.name === '.git' ||
            entry.name === 'dist' ||
            entry.name === '.next') {
            continue;
        }
        if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
            return true;
        }
        if (entry.isDirectory() &&
            hasAnyFileWithExtension(path.join(dir, entry.name), extensions, depth + 1)) {
            return true;
        }
    }
    return false;
}
function hasPythonTestSuite(rootPath) {
    if (fs.existsSync(path.join(rootPath, 'pytest.ini')) ||
        fs.existsSync(path.join(rootPath, 'conftest.py'))) {
        return true;
    }
    for (const cfg of ['pyproject.toml', 'tox.ini', 'setup.cfg']) {
        const full = path.join(rootPath, cfg);
        if (fs.existsSync(full)) {
            try {
                if (/\bpytest\b/i.test(fs.readFileSync(full, 'utf8')))
                    return true;
            }
            catch {
                // ignore unreadable file
            }
        }
    }
    const hasPyTestFile = (dir, depth = 0) => {
        if (depth > 3)
            return false;
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return false;
        }
        for (const entry of entries) {
            if (entry.name === 'node_modules' ||
                entry.name === '.git' ||
                entry.name === '.venv' ||
                entry.name === 'venv' ||
                entry.name === '__pycache__') {
                continue;
            }
            if (entry.isFile() &&
                (/^test_.+\.py$/.test(entry.name) || /^.+_test\.py$/.test(entry.name))) {
                return true;
            }
            if (entry.isDirectory() && hasPyTestFile(path.join(dir, entry.name), depth + 1)) {
                return true;
            }
        }
        return false;
    };
    return hasPyTestFile(rootPath);
}
function buildPackageManagerScriptCommand(pm, script) {
    const runner = pm === 'unknown' ? 'npm' : pm;
    if (runner === 'yarn')
        return ['yarn', script];
    return [runner, 'run', script];
}
/**
 * Inspect a project directory to detect languages, package manager, frameworks,
 * available test/build commands, and installed analysis tools.
 */
export function detectStack(rootPathInput, options = {}) {
    const rootPath = path.resolve(rootPathInput);
    const pkg = readPackageJson(rootPath);
    const packageManager = detectPackageManager(rootPath);
    const isMonorepo = fs.existsSync(path.join(rootPath, 'pnpm-workspace.yaml')) || Boolean(pkg?.workspaces);
    const allDeps = {
        ...(pkg?.dependencies ?? {}),
        ...(pkg?.devDependencies ?? {}),
    };
    const hasTypeScript = fs.existsSync(path.join(rootPath, 'tsconfig.json')) ||
        'typescript' in allDeps ||
        hasAnyFileWithExtension(rootPath, ['.ts', '.tsx']);
    const hasJs = pkg !== null || hasAnyFileWithExtension(rootPath, ['.js', '.jsx', '.mjs', '.cjs']);
    const hasPython = fs.existsSync(path.join(rootPath, 'pyproject.toml')) ||
        fs.existsSync(path.join(rootPath, 'requirements.txt')) ||
        hasAnyFileWithExtension(rootPath, ['.py']);
    const hasGo = fs.existsSync(path.join(rootPath, 'go.mod'));
    const hasRust = fs.existsSync(path.join(rootPath, 'Cargo.toml'));
    const languages = [];
    if (hasJs)
        languages.push('javascript');
    if (hasTypeScript)
        languages.push('typescript');
    if (hasPython)
        languages.push('python');
    if (hasGo)
        languages.push('go');
    if (hasRust)
        languages.push('rust');
    const frameworks = [];
    if ('next' in allDeps)
        frameworks.push('nextjs');
    if ('react' in allDeps)
        frameworks.push('react');
    if ('express' in allDeps)
        frameworks.push('express');
    if ('@nestjs/core' in allDeps)
        frameworks.push('nestjs');
    if ('vite' in allDeps)
        frameworks.push('vite');
    const scripts = pkg?.scripts ?? {};
    const hasPyTests = hasPython && hasPythonTestSuite(rootPath);
    const hasTests = Boolean(scripts.test && !scripts.test.includes('no test specified')) ||
        hasPyTests ||
        hasGo ||
        hasRust;
    const hasBuild = Boolean(scripts.build);
    let testCommand = null;
    if (scripts.test && !scripts.test.includes('no test specified')) {
        testCommand = buildPackageManagerScriptCommand(packageManager, 'test');
    }
    else if (hasGo) {
        testCommand = ['go', 'test', './...'];
    }
    else if (hasRust) {
        testCommand = ['cargo', 'test'];
    }
    else if (hasPyTests) {
        testCommand = ['pytest'];
    }
    let buildCommand = null;
    if (scripts.build) {
        buildCommand = buildPackageManagerScriptCommand(packageManager, 'build');
    }
    else if (hasGo) {
        buildCommand = ['go', 'build', './...'];
    }
    else if (hasRust) {
        buildCommand = ['cargo', 'check'];
    }
    const tools = [];
    const binOpts = { allowLocalBinaries: options.allowLocalBinaries };
    const gitCheck = checkBinaryInstalled(rootPath, 'git', ['--version'], {
        allowLocalBinaries: false,
    });
    tools.push({ name: 'git', ...gitCheck });
    const jsBins = [
        { name: 'eslint', bin: 'eslint' },
        { name: 'prettier', bin: 'prettier' },
        { name: 'knip', bin: 'knip' },
        { name: 'depcheck', bin: 'depcheck' },
        { name: 'madge', bin: 'madge' },
        { name: 'tsc', bin: 'tsc' },
        { name: 'jscpd', bin: 'jscpd' },
    ];
    if (hasJs || hasTypeScript) {
        for (const item of jsBins) {
            const check = checkBinaryInstalled(rootPath, item.bin, ['--version'], binOpts);
            tools.push({ name: item.name, ...check });
        }
    }
    if (hasPython) {
        const ruffCheck = checkBinaryInstalled(rootPath, 'ruff', ['--version'], binOpts);
        tools.push({ name: 'ruff', ...ruffCheck });
    }
    if (hasGo) {
        const gofmtCheck = checkBinaryInstalled(rootPath, 'gofmt', ['-h'], binOpts);
        tools.push({
            name: 'gofmt',
            installed: !gofmtCheck.source.includes('missing'),
            source: gofmtCheck.source,
        });
        const golangciCheck = checkBinaryInstalled(rootPath, 'golangci-lint', ['--version'], binOpts);
        tools.push({ name: 'golangci-lint', ...golangciCheck });
    }
    if (hasRust) {
        const cargoCheck = checkBinaryInstalled(rootPath, 'cargo', ['--version'], binOpts);
        tools.push({ name: 'cargo-fmt', ...cargoCheck });
        tools.push({ name: 'cargo-clippy', ...cargoCheck });
    }
    return {
        rootPath,
        languages,
        packageManager,
        isMonorepo,
        frameworks,
        hasTypeScript,
        hasTests,
        hasBuild,
        testCommand,
        buildCommand,
        tools,
    };
}
//# sourceMappingURL=detect-stack.js.map
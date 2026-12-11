export type ModuleLoader = (importName: string) => string | null;

export function defaultNodeModuleLoader(importName: string): string | null {
    if (typeof process === 'undefined' || !process.versions?.node) {
        return null;
    }

    // Load Node modules dynamically so the core runtime stays browser-compatible
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');

    const candidates = [
        path.resolve(process.cwd(), importName),
        path.resolve(process.cwd(), 'tests', importName),
        path.resolve(__dirname, '../../tests', importName),
    ];

    const importPath = candidates.find(p => fs.existsSync(p));
    if (!importPath) {
        return null;
    }

    return fs.readFileSync(importPath, 'utf-8');
}

import { tokenize } from './_compiler/src/frontEnd/lexer';
import { parse } from './_compiler/src/frontEnd/parser';
import { ASTNode } from './_compiler/src/frontEnd/ast';
import { Token } from './_compiler/src/frontEnd/tokens';
import { SemanticAnalyzer } from './_compiler/src/runTime/semantic';
import { interpret, Context } from './_compiler/src/runTime/interpreter';
import { Environment } from './_compiler/src/runTime/environment';
import { ModuleLoader } from './_compiler/src/runTime/moduleLoader';

export interface WebRunOptions {
    virtualFiles?: Record<string, string>;
    maxSteps?: number;
}

export interface WebRunResult {
    output: string[];
    tokens: Token[];
    ast: ASTNode | null;
    error: string | null;
    timings: {
        lexMs: number;
        parseMs: number;
        semanticMs: number;
        execMs: number;
        totalMs: number;
    };
}

export function runBlackRose(code: string, options: WebRunOptions = {}): WebRunResult {
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const totalStart = now();

    const output: string[] = [];
    let tokens: Token[] = [];
    let ast: ASTNode | null = null;
    let error: string | null = null;

    let lexMs = 0;
    let parseMs = 0;
    let semanticMs = 0;
    let execMs = 0;

    const virtualFiles = options.virtualFiles || {};
    const moduleLoader: ModuleLoader = (importName: string) => {
        if (Object.prototype.hasOwnProperty.call(virtualFiles, importName)) {
            return virtualFiles[importName];
        }
        return null;
    };

    try {
        const lexStart = now();
        tokens = tokenize(code);
        lexMs = now() - lexStart;

        const parseStart = now();
        ast = parse(tokens);
        parseMs = now() - parseStart;

        const semanticStart = now();
        const analyzer = new SemanticAnalyzer(moduleLoader);
        analyzer.analyze(ast);
        semanticMs = now() - semanticStart;

        const execStart = now();
        const context: Context = {
            env: new Environment(),
            importedModules: new Set<string>(),
            onWrite: (line: string) => output.push(line),
            moduleLoader,
            maxSteps: options.maxSteps ?? 100000,
        };
        interpret(ast, context);
        execMs = now() - execStart;
    } catch (err) {
        error = err instanceof Error ? err.message : 'An unknown error occurred';
    }

    return {
        output,
        tokens,
        ast,
        error,
        timings: {
            lexMs,
            parseMs,
            semanticMs,
            execMs,
            totalMs: now() - totalStart,
        },
    };
}

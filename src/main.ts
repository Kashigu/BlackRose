import fs from 'fs';
import { tokenize } from './frontEnd/lexer'; 
import { parse } from './frontEnd/parser'; 
import { analyze, SemanticAnalyzer } from './runTime/semantic';
import { interpret, Context } from './runTime/interpreter';
import { Environment } from './runTime/environment';

// Function to read the .blk file
function readBLKFile(filePath: string): string | null {
    try {
        return fs.readFileSync(filePath, 'utf-8');
    } catch (error) {
        console.error(`Error reading file: ${filePath}`);
        return null;
    }
}

// Function to run the .blk file
export function runBLKFile(filePath: string): void {
    const code = readBLKFile(filePath);
    if (code) {
        try {
            const tokens = tokenize(code);
            const ast = parse(tokens);
            
            const analyzer = new SemanticAnalyzer();
            analyzer.analyze(ast);

            const context: Context = {
                env: new Environment(),
                importedModules: new Set<string>()
            };
            interpret(ast, context);
        } catch (error) {
            if (error instanceof Error) {
                console.error(error.message);
            } else {
                console.error("An unknown error occurred");
            }
        }
    }
}

import fs from 'fs';
import path from 'path';
import { ASTNode, ASTNodeType, ASTBlockNode } from "../frontEnd/ast";
import { tokenize } from '../frontEnd/lexer';
import { parse } from '../frontEnd/parser';
import { 
    ValidBinaryOperators, 
    ValidComparisonOperators, 
    ValidUnitaryOperators, 
    ValidLogicalOperators, 
    ValidUnaryOperators 
} from "../validOperators";

export class SemanticAnalyzer {
    private scopes: Set<string>[] = [new Set()];
    private pendingIfElse: ASTNode | null = null;
    private importedModules: Set<string> = new Set();

    public enterScope(): void {
        this.scopes.push(new Set());
    }

    public exitScope(): void {
        if (this.scopes.length > 1) {
            this.scopes.pop();
        }
    }

    public declare(name: string): void {
        const currentScope = this.scopes[this.scopes.length - 1];
        currentScope.add(name);
    }

    public isDeclared(name: string): boolean {
        for (let i = this.scopes.length - 1; i >= 0; i--) {
            if (this.scopes[i].has(name)) {
                return true;
            }
        }
        return false;
    }

    public getGlobalDeclaredVariables(): Set<string> {
        return this.scopes[0];
    }

    public analyze(node: ASTNode): void {
        if (!node) return;

        switch (node.type) {      
            case ASTNodeType.PROGRAM: {
                const prevPending = this.pendingIfElse;
                this.pendingIfElse = null;
                try {
                    if (node.children) {
                        for (const child of node.children) {
                            this.analyze(child);
                            if (
                                child.type !== ASTNodeType.IF &&
                                child.type !== ASTNodeType.IFELSE &&
                                child.type !== ASTNodeType.ELSE &&
                                child.type !== ASTNodeType.COMMENT
                            ) {
                                this.pendingIfElse = null;
                            }
                        }
                    }
                } finally {
                    this.pendingIfElse = prevPending;
                }
                break;
            }

            case ASTNodeType.ASSIGNMENT:
                if (!node.name) {
                    throw new Error("Assignment must have a variable name.");
                }
                if (!this.isDeclared(node.name)) {
                    throw new Error(`Variable ${node.name} is not declared.`);
                }
                this.analyze(node.value);
                break;

            case ASTNodeType.VARIABLEDECLARATION:
                if (!node.name) {
                    throw new Error("Variable declaration must have a variable name.");
                }
                this.declare(node.name);
                if (node.value) {
                    this.analyze(node.value);
                }
                break;
                
            case ASTNodeType.BINARYOPERATOR:
                this.analyze(node.left);
                if (node.left.type === ASTNodeType.STRING && node.value !== "+") {
                    throw new Error("Left operand cannot be a string for this operator.");
                }
                this.analyze(node.right);
                if (node.right.type === ASTNodeType.STRING && node.value !== "+") {
                    throw new Error("Right operand cannot be a string for this operator.");
                }
                if (!ValidBinaryOperators.includes(node.value)) {
                    throw new Error(`Unknown operator ${node.value}`);
                }
                break;

            case ASTNodeType.NUMBER:
            case ASTNodeType.STRING:
            case ASTNodeType.LITERAL:
            case ASTNodeType.COMMENT:
            case ASTNodeType.NULL:
            case ASTNodeType.TRUE:
            case ASTNodeType.FALSE:
            case ASTNodeType.BREAK:
            case ASTNodeType.CONTINUE:
                break;

            case ASTNodeType.WRITE:
                if (node.children) {
                    for (const child of node.children) {
                        this.analyze(child);
                    }
                }
                break;

            case ASTNodeType.FOR:
                this.enterScope();
                if (!node.initialization) {
                    throw new Error("FOR loop must have a variable.");
                }
                this.analyze(node.initialization);

                if (!node.condition) {
                    throw new Error("FOR loop must have a condition.");
                }
                this.analyze(node.condition);

                if (!node.increment) {
                    throw new Error("FOR loop must have an increment.");
                }
                this.analyze(node.increment);

                if (!node.body) {
                    throw new Error("FOR loop must have a body.");
                }
                this.analyze(node.body);
                this.exitScope();
                break;

            case ASTNodeType.COMPARISONOPERATOR:
                if (node.left.type === ASTNodeType.TRUE || node.left.type === ASTNodeType.LITERAL) {
                    this.analyze(node.left);
                } else if (node.left.type === ASTNodeType.FALSE) {
                    throw new Error("The comparison operator cannot be a false value");
                } else {
                    if (!ValidComparisonOperators.includes(node.value)) {
                        throw new Error(`Unknown comparison operator ${node.value}`);
                    }
                    this.analyze(node.left);
                    if (node.right !== null) {
                        this.analyze(node.right);
                    }
                }
                break;
                    
            case ASTNodeType.LOGICALOPERATOR:
                if (!ValidLogicalOperators.includes(node.value)) {
                    throw new Error(`Unknown logical operator ${node.value}`);
                }
                this.analyze(node.left);
                this.analyze(node.right);
                break;   

            case ASTNodeType.UNITARYOPERATOR:
                if (!ValidUnitaryOperators.includes(node.value)) {
                    throw new Error(`Unknown unitary operator ${node.value}`);
                }
                this.analyze(node.left);
                break;

            case ASTNodeType.BLOCK: {
                this.enterScope();
                const prevPending = this.pendingIfElse;
                this.pendingIfElse = null;
                try {
                    if (node.children) {
                        for (const child of node.children) {
                            this.analyze(child);
                            if (
                                child.type !== ASTNodeType.IF &&
                                child.type !== ASTNodeType.IFELSE &&
                                child.type !== ASTNodeType.ELSE &&
                                child.type !== ASTNodeType.COMMENT
                            ) {
                                this.pendingIfElse = null;
                            }
                        }
                    }
                } finally {
                    this.pendingIfElse = prevPending;
                    this.exitScope();
                }
                break;
            }

            case ASTNodeType.IF:
                if (!node.condition) {
                    throw new Error("IF statement must have a condition.");
                }
                this.analyze(node.condition);

                if (!node.body) {
                    throw new Error("IF statement must have a body.");
                }
                this.analyze(node.body);
                this.pendingIfElse = node;
                break;

            case ASTNodeType.ELSE:
                if (!this.pendingIfElse) {
                    throw new Error("ELSE must be preceded by an IF or IFELSE statement.");
                }
                if (!node.body) {
                    throw new Error("ELSE statement must have a body.");
                }
                this.analyze(node.body);
                this.pendingIfElse = null;
                break;

            case ASTNodeType.IFELSE:
                if (!node.condition) {
                    throw new Error("IF-ELSE statement must have a condition.");
                }
                this.analyze(node.condition);

                if (!node.body) {
                    throw new Error("IF-ELSE statement must have a body.");
                }
                this.analyze(node.body);
                this.pendingIfElse = node;
                break;

            case ASTNodeType.WHILE:
                if (!node.condition) {
                    throw new Error("WHILE loop must have a condition.");
                }
                this.analyze(node.condition);

                if (!node.body) {
                    throw new Error("WHILE loop must have a body.");
                }
                this.analyze(node.body);
                break;

            case ASTNodeType.SWITCH:
                if (!node.condition) {
                    throw new Error("SWITCH statement must have a condition.");
                }
                this.analyze(node.condition);

                if (node.cases) {
                    for (const child of node.cases) {
                        this.analyze(child);
                    }
                }
                if (node.default) {
                    this.analyze(node.default);
                }
                break;
            
            case ASTNodeType.CASE:
                if (!node.condition) {
                    throw new Error("CASE statement must have a condition.");
                }
                this.analyze(node.condition);

                if (!node.body) {
                    throw new Error("CASE statement must have a body.");
                }
                this.analyze(node.body);
                break;

            case ASTNodeType.DEFAULT:
                if (!node.body) {
                    throw new Error("DEFAULT statement must have a body.");
                }
                this.analyze(node.body);
                break;
                
            case ASTNodeType.DO:
                if (!node.condition) {
                    throw new Error("DO loop must have a condition.");
                }
                this.analyze(node.condition);

                if (!node.body) {
                    throw new Error("DO loop must have a body.");
                }
                this.analyze(node.body);
                break;

            case ASTNodeType.UNARYOPERATOR:
                if (!ValidUnaryOperators.includes(node.operator)) {
                    throw new Error(`Unknown unary operator ${node.operator}`);
                }
                this.analyze(node.operand);
                break;

            case ASTNodeType.FUNCTION:
                if (node.name) {
                    this.declare(node.name);
                }
                this.enterScope();
                if (node.parameters) {
                    for (const param of node.parameters) {
                        this.declare(param);
                    }
                }
                if (!node.body) {
                    throw new Error("FUNCTION must have a body.");
                }
                this.analyze(node.body);
                this.exitScope();
                break;
            
            case ASTNodeType.FUNCTIONCALL:
                if (node.arguments) {
                    for (const arg of node.arguments) {
                        this.analyze(arg);
                    }
                }
                break;

            case ASTNodeType.IMPORT:
                const importName = node.value;
                if (!this.importedModules.has(importName)) {
                    this.importedModules.add(importName);
                    const candidates = [
                        path.resolve(process.cwd(), importName),
                        path.resolve(process.cwd(), 'tests', importName),
                        path.resolve(__dirname, '../../tests', importName)
                    ];
                    const importPath = candidates.find(p => fs.existsSync(p));
                    if (importPath) {
                        try {
                            const code = fs.readFileSync(importPath, 'utf-8');
                            const tokens = tokenize(code);
                            const ast = parse(tokens);
                            this.analyze(ast);
                        } catch (err) {
                            // If import fails during semantic phase, let interpreter surface it
                        }
                    }
                }
                break;

            case ASTNodeType.RETURN:
                if (node.value) {
                    this.analyze(node.value);
                }
                break;    
                
            case ASTNodeType.ARRAY:
                if (node.children) {
                    for (const element of node.children) {
                        this.analyze(element);
                    }
                }
                break;

            case ASTNodeType.ARRAYCALL:
                if (!node.name) {
                    throw new Error("ArrayCall must have a name.");
                }
                if (!node.value) {
                    throw new Error("ArrayCall must have a value.");
                }
                if (node.value.type !== ASTNodeType.NUMBER && node.value.type !== ASTNodeType.LITERAL) {
                    throw new Error("Array index must be a number or literal.");
                }
                this.analyze(node.value);
                break;
                
            default:
                throw new Error(`Unknown node type ${(node as ASTNode).type} in semantic analysis.`);
        }
    }
}

let defaultAnalyzer = new SemanticAnalyzer();

export function analyze(node: ASTNode, analyzer?: SemanticAnalyzer): void {
    const targetAnalyzer = analyzer || new SemanticAnalyzer();
    targetAnalyzer.analyze(node);
    defaultAnalyzer = targetAnalyzer;
}

export function DeclaredVariables(): Set<string> {
    return defaultAnalyzer.getGlobalDeclaredVariables();
}
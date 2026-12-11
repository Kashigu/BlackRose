import { ValueTypes, Value, ReturnSignal, BreakSignal, ContinueSignal, NULL_VALUE } from "./values";
import { ASTNode, ASTNodeType, ASTBlockNode } from "../frontEnd/ast";
import { parse } from '../frontEnd/parser'; 
import { tokenize } from '../frontEnd/lexer';
import { analyze, SemanticAnalyzer } from "../runTime/semantic";
import { Environment } from "./environment";
import { ModuleLoader, defaultNodeModuleLoader } from "./moduleLoader";

export interface Context {
    env: Environment;
    importedModules: Set<string>;
    variables?: Record<string, Value>;
    onWrite?: (text: string) => void;
    moduleLoader?: ModuleLoader;
    maxSteps?: number;
    stepCount?: { count: number };
}

const BinaryOperators: Record<string, (left: Value, right: Value) => Value> = {
    "+": (left, right) => {
        const leftNum = Number(left.value);
        const rightNum = Number(right.value);
        const isLeftNumber = typeof left.value === "number" || (!Number.isNaN(leftNum) && left.type === ValueTypes.NUMBER);
        const isRightNumber = typeof right.value === "number" || (!Number.isNaN(rightNum) && right.type === ValueTypes.NUMBER);

        if (isLeftNumber && isRightNumber) {
            return {
                type: ValueTypes.NUMBER,
                value: leftNum + rightNum,
            };
        } else {
            return {
                type: ValueTypes.STRING,
                value: String(left.value ?? '') + String(right.value ?? ''),
            };
        }
    },
    "-": (left, right) => {
        if (isNaN(Number(left.value)) || isNaN(Number(right.value))) {
            throw new Error(`Invalid operands for '-': ${left.value} and ${right.value}`);
        }
        return {
            type: ValueTypes.NUMBER,
            value: Number(left.value) - Number(right.value),
        };
    },
    "*": (left, right) => {
        if (isNaN(Number(left.value)) || isNaN(Number(right.value))) {
            throw new Error(`Invalid operands for '*': ${left.value} and ${right.value}`);
        }
        return {
            type: ValueTypes.NUMBER,
            value: Number(left.value) * Number(right.value),
        };
    },
    "+=": (left, right) => {
        return {
            type: ValueTypes.NUMBER,
            value: Number(left.value) + Number(right.value),
        };
    },
    "/": (left, right) => {
        if (isNaN(Number(left.value)) || isNaN(Number(right.value))) {
            throw new Error(`Invalid operands for '/': ${left.value} and ${right.value}`);
        }
        if (Number(right.value) === 0) {
            throw new Error("Cannot divide by zero");
        }
        return {
            type: ValueTypes.NUMBER,
            value: Number(left.value) / Number(right.value),
        };
    },
};

const ComparisonOperators: Record<string, (left: Value, right: Value) => Value> = {
    "==": (left, right) => ({
        type: ValueTypes.BOOLEAN,
        value: left.value === right.value,
    }),
    "!=": (left, right) => ({
        type: ValueTypes.BOOLEAN,
        value: left.value !== right.value,
    }),
    "<": (left, right) => ({
        type: ValueTypes.BOOLEAN,
        value: left.value !== null && right.value !== null && (left.value as any) < (right.value as any),
    }),
    ">": (left, right) => ({
        type: ValueTypes.BOOLEAN,
        value: left.value !== null && right.value !== null && (left.value as any) > (right.value as any),
    }),
    "<=": (left, right) => ({
        type: ValueTypes.BOOLEAN,
        value: left.value !== null && right.value !== null && (left.value as any) <= (right.value as any),
    }),
    ">=": (left, right) => ({
        type: ValueTypes.BOOLEAN,
        value: left.value !== null && right.value !== null && (left.value as any) >= (right.value as any),
    }),
};

let hasExecuted = false;

function formatArray(arr: any[]): string { 
    return "[" + arr.map(item => 
        Array.isArray(item) ? formatArray(item) : String(item)
    ).join(", ") + "]";
}

// Helper to ensure context has an Environment
function getEnv(context: Context | { variables?: Record<string, Value>; importedModules?: Set<string> }): Environment {
    if (context && 'env' in context && context.env instanceof Environment) {
        return context.env;
    }
    if (!context) {
        return new Environment();
    }
    if (!('__env' in context)) {
        const env = new Environment();
        if ('variables' in context && context.variables) {
            for (const [k, v] of Object.entries(context.variables)) {
                env.define(k, v);
            }
        }
        (context as any).__env = env;
    }
    return (context as any).__env;
}

function tickStep(context: Context): void {
    if (context.maxSteps !== undefined) {
        if (!context.stepCount) {
            context.stepCount = { count: 0 };
        }
        context.stepCount.count++;
        if (context.stepCount.count > context.maxSteps) {
            throw new Error(`Execution limit exceeded (${context.maxSteps.toLocaleString()} steps). Possible infinite loop.`);
        }
    }
}

export function interpret(node: ASTNode, rawContext: any): Value {
    const env = getEnv(rawContext);
    const context: Context = (rawContext && rawContext.env === env)
        ? rawContext
        : {
            env,
            importedModules: (rawContext && rawContext.importedModules) || new Set<string>(),
            onWrite: rawContext?.onWrite,
            moduleLoader: rawContext?.moduleLoader,
            maxSteps: rawContext?.maxSteps,
            stepCount: rawContext?.stepCount,
        };

    switch (node.type) {
        case ASTNodeType.PROGRAM: {
            const prevHasExecuted = hasExecuted;
            hasExecuted = false;
            let lastResult: Value = NULL_VALUE;
            try {
                if (node.children) {
                    for (const child of node.children) {
                        lastResult = interpret(child, context);
                    }
                }
                return lastResult;
            } finally {
                hasExecuted = prevHasExecuted;
            }
        }

        case ASTNodeType.ASSIGNMENT: {
            const variableName = node.name;
            const value = interpret(node.value, context);
            env.assign(variableName, value);
            return value;
        }

        case ASTNodeType.VARIABLEDECLARATION: {
            const variableName = node.name;
            if (env.hasInCurrentScope(variableName)) {
                throw new Error(`Variable '${variableName}' is already declared.`);
            }
            const value = interpret(node.value, context);
            env.define(variableName, value);
            return value;
        }

        case ASTNodeType.NUMBER: {
            const num = parseFloat(node.value);
            return {
                type: ValueTypes.NUMBER,
                value: num,
            };
        }

        case ASTNodeType.STRING: {
            return {
                type: ValueTypes.STRING,
                value: node.value,
            };
        }

        case ASTNodeType.BINARYOPERATOR: {
            const left = interpret(node.left, context);
            const right = interpret(node.right, context);

            const operator = BinaryOperators[node.value];
            if (!operator) {
                throw new Error(`Unknown operator ${node.value}`);
            }
            return operator(left, right);
        }

        case ASTNodeType.COMMENT: {
            return { type: ValueTypes.STRING, value: node.value };
        }

        case ASTNodeType.LITERAL: {
            const val = env.lookup(node.value);
            if (val.type === ValueTypes.ARRAY) {
                return { type: ValueTypes.ARRAY, value: val.value };
            }
            return val;
        }

        case ASTNodeType.WRITE: {
            let output = "";
            if (node.children) {
                for (const child of node.children) {
                    const evaluatedChild = interpret(child, context);
                    if (evaluatedChild.type === ValueTypes.ARRAY) {
                        output += formatArray(evaluatedChild.value);
                    } else if (
                        evaluatedChild.type === ValueTypes.STRING || 
                        evaluatedChild.type === ValueTypes.NUMBER || 
                        evaluatedChild.type === ValueTypes.LITERAL || 
                        evaluatedChild.type === ValueTypes.ARRAYCALL ||
                        evaluatedChild.type === ValueTypes.BOOLEAN
                    ) {
                        output += String(evaluatedChild.value);
                    } else if (evaluatedChild.type === ValueTypes.NULL) {
                        output += "";
                    } else {
                        throw new Error("write or yap can only handle strings, numbers, or literals.");
                    }
                }
            }
            if (context.onWrite) {
                context.onWrite(output);
            } else {
                console.log(output);
            }
            return { type: ValueTypes.WRITE, value: null };
        }
        
        case ASTNodeType.WHILE: {
            let conditionResult = interpret(node.condition, context);
            while (conditionResult.value === true) {
                tickStep(context);
                try {
                    interpret(node.body, context);
                } catch (e) {
                    if (e instanceof BreakSignal) {
                        break;
                    }
                    if (e instanceof ContinueSignal) {
                        conditionResult = interpret(node.condition, context);
                        continue;
                    }
                    throw e;
                }
                conditionResult = interpret(node.condition, context);
            }
            return NULL_VALUE;
        }

        case ASTNodeType.FOR: {
            const loopEnv = new Environment(env);
            const loopContext: Context = { ...context, env: loopEnv };

            if (node.initialization) {
                interpret(node.initialization, loopContext);
            }

            while (interpret(node.condition, loopContext).value === true) {
                tickStep(context);
                try {
                    interpret(node.body, loopContext);
                } catch (e) {
                    if (e instanceof BreakSignal) {
                        break;
                    }
                    if (e instanceof ContinueSignal) {
                        if (node.increment) {
                            interpret(node.increment, loopContext);
                        }
                        continue;
                    }
                    throw e;
                }

                if (node.increment) {
                    interpret(node.increment, loopContext);
                }
            }

            return NULL_VALUE;
        }

        case ASTNodeType.COMPARISONOPERATOR: {
            const left = interpret(node.left, context);
            const right: Value = node.right ? interpret(node.right, context) : NULL_VALUE;

            const operator = ComparisonOperators[node.value];
            if (!operator) {
                throw new Error(`Unknown comparison operator ${node.value}`);
            }
            return operator(left, right);
        }

        case ASTNodeType.LOGICALOPERATOR: {
            const left = interpret(node.left, context);
            if (node.value === "&&") {
                if (!left.value) {
                    return { type: ValueTypes.BOOLEAN, value: false };
                }
                const right = interpret(node.right, context);
                return { type: ValueTypes.BOOLEAN, value: Boolean(right.value) };
            }
            if (node.value === "||") {
                if (left.value) {
                    return { type: ValueTypes.BOOLEAN, value: true };
                }
                const right = interpret(node.right, context);
                return { type: ValueTypes.BOOLEAN, value: Boolean(right.value) };
            }
            throw new Error(`Unknown logical operator ${node.value}`);
        }

        case ASTNodeType.UNITARYOPERATOR: {
            if (node.left.type !== ASTNodeType.LITERAL) {
                throw new Error(`Expected LITERAL node on the left, got ${node.left.type}`);
            }
            const variableName = node.left.value;
            const currentVal = env.lookup(variableName);

            if (typeof currentVal.value !== "number") {
                throw new Error(`Unitary operation '${node.value}' is not valid for non-numeric variable '${variableName}'.`);
            }

            let newVal = currentVal.value;
            if (node.value === "++") {
                newVal++;
            } else if (node.value === "--") {
                newVal--;
            } else {
                throw new Error(`Unknown unitary operator '${node.value}'`);
            }

            env.assign(variableName, { type: ValueTypes.NUMBER, value: newVal });
            return NULL_VALUE;
        }

        case ASTNodeType.BLOCK: {
            const blockEnv = new Environment(env);
            const blockContext: Context = { ...context, env: blockEnv };
            const prevHasExecuted = hasExecuted;
            hasExecuted = false;
            let lastResult: Value = NULL_VALUE;

            try {
                if (node.children) {
                    for (const child of node.children) {
                        lastResult = interpret(child, blockContext);
                    }
                }
                return lastResult;
            } finally {
                hasExecuted = prevHasExecuted;
            }
        }

        case ASTNodeType.BREAK: {
            throw new BreakSignal();
        }

        case ASTNodeType.CONTINUE: {
            throw new ContinueSignal();
        }

        case ASTNodeType.TRUE: {
            return { type: ValueTypes.BOOLEAN, value: true };
        }

        case ASTNodeType.FALSE: {
            return { type: ValueTypes.BOOLEAN, value: false };
        }

        case ASTNodeType.IF: {
            hasExecuted = false;
            const condition = interpret(node.condition, context);
            if (condition.value === true) {
                hasExecuted = true;
                return interpret(node.body, context);
            }
            return NULL_VALUE;
        }

        case ASTNodeType.IFELSE: {
            if (hasExecuted) {
                return NULL_VALUE;
            }
            const condition = interpret(node.condition, context);
            if (condition.value === true) {
                hasExecuted = true;
                return interpret(node.body, context);
            }
            return NULL_VALUE;
        }

        case ASTNodeType.ELSE: {
            if (hasExecuted) {
                hasExecuted = false;
                return NULL_VALUE;
            }
            hasExecuted = false;
            return interpret(node.body, context);
        }

        case ASTNodeType.SWITCH: {
            let conditionValue: any;
            if (node.condition.type === ASTNodeType.LITERAL) {
                const lookedUp = env.lookup(node.condition.value);
                conditionValue = lookedUp.value;
            } else {
                const evalCond = interpret(node.condition, context);
                conditionValue = evalCond.value;
            }

            let matchFound = false;
            for (const child of node.cases) {
                const caseConditionResult = interpret(child.condition, context);
                if ((caseConditionResult.value === conditionValue || caseConditionResult.value === true) && !matchFound) {
                    try {
                        interpret(child.body, context);
                    } catch (e) {
                        if (e instanceof BreakSignal) {
                            matchFound = true;
                            break;
                        }
                        throw e;
                    }
                    matchFound = true;
                    break;
                }
            }

            if (node.default && !matchFound) {
                return interpret(node.default.body, context);
            }

            return NULL_VALUE;
        }

        case ASTNodeType.DO: {
            let conditionResult: Value = { type: ValueTypes.BOOLEAN, value: true };
            do {
                tickStep(context);
                try {
                    interpret(node.body, context);
                } catch (e) {
                    if (e instanceof BreakSignal) {
                        break;
                    }
                    if (e instanceof ContinueSignal) {
                        conditionResult = interpret(node.condition, context);
                        continue;
                    }
                    throw e;
                }
                conditionResult = interpret(node.condition, context);
            } while (conditionResult.value === true);

            return NULL_VALUE;
        }

        case ASTNodeType.UNARYOPERATOR: {
            const val = interpret(node.operand, context);

            if (typeof val.value !== "boolean") {
                throw new Error(`Cannot negate non-boolean value '${val.value}'`);
            }

            return { type: ValueTypes.BOOLEAN, value: !val.value };
        }

        case ASTNodeType.FUNCTION: {
            env.define(node.name, {
                type: ValueTypes.FUNCTION,
                value: {
                    parameters: node.parameters,
                    body: node.body,
                    closureEnv: env,
                },
            });
            return NULL_VALUE;
        }

        case ASTNodeType.FUNCTIONCALL: {
            tickStep(context);
            const func = env.lookup(node.name);
            if (!func || func.type !== ValueTypes.FUNCTION) {
                throw new Error(`Function '${node.name}' is not defined.`);
            }

            if (node.arguments.length !== func.value.parameters.length) {
                throw new Error(`Function '${node.name}' expects ${func.value.parameters.length} arguments, got ${node.arguments.length}`);
            }

            // Create new lexical environment rooted at the function's closure scope
            const callEnv = new Environment(func.value.closureEnv || env);
            for (let i = 0; i < func.value.parameters.length; i++) {
                const argVal = interpret(node.arguments[i], context);
                callEnv.define(func.value.parameters[i], argVal);
            }

            const callContext: Context = { ...context, env: callEnv };
            try {
                interpret(func.value.body, callContext);
                return NULL_VALUE;
            } catch (e) {
                if (e instanceof ReturnSignal) {
                    return e.value;
                }
                throw e;
            }
        }

        case ASTNodeType.RETURN: {
            const value: Value = node.value ? interpret(node.value, context) : NULL_VALUE;
            throw new ReturnSignal(value);
        }

        case ASTNodeType.IMPORT: {
            const importName = node.value;

            if (context.importedModules.has(importName)) {
                return NULL_VALUE;
            }
            context.importedModules.add(importName);

            const loader = context.moduleLoader || defaultNodeModuleLoader;
            const code = loader(importName);
            if (code === null) {
                throw new Error(`Import not found: ${importName}`);
            }

            const tokens = tokenize(code);
            const ast = parse(tokens);

            analyze(ast, new SemanticAnalyzer(loader));
            interpret(ast, context);

            return NULL_VALUE;
        }

        case ASTNodeType.ARRAY: {
            const array = (node.children || []).map(child => interpret(child, context));
            const values = array.map(value => value.value);
            return { type: ValueTypes.ARRAY, value: values };
        }

        case ASTNodeType.ARRAYCALL: {
            const arrayName = node.name;
            let indexVal = interpret(node.value, context).value;

            if (!arrayName) {
                throw new Error("Array name is not defined");
            }

            const array = env.lookup(arrayName);
            const index = Number(indexVal);

            if (!Array.isArray(array.value) || index < 0 || index >= array.value.length) {
                throw new Error(`Index ${index} out of bounds for array '${arrayName}'`);
            }

            return {
                type: ValueTypes.ARRAYCALL,
                value: array.value[index],
            };
        }

        default:
            throw new Error(`Unknown node type ${(node as any).type} in interpreter`);
    }
}
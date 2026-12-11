export enum ValueTypes {
    STRING = 'String',
    LITERAL = 'Literal',
    NUMBER = 'Number',
    ARRAY = 'Array',
    ARRAYCALL = 'ArrayCall',
    NULL = 'Null',
    BOOLEAN = 'Boolean',
    BREAK = 'Break',
    CONTINUE = 'Continue',
    WRITE = 'Write',
    FUNCTION = 'Function',
}

export interface FunctionValueData {
    parameters: string[];
    body: any;
    closureEnv?: any;
}

export type Value = 
    | { type: ValueTypes.STRING; value: string }
    | { type: ValueTypes.LITERAL; value: string }
    | { type: ValueTypes.NUMBER; value: number }
    | { type: ValueTypes.BOOLEAN; value: boolean }
    | { type: ValueTypes.NULL; value: null }
    | { type: ValueTypes.WRITE; value: null }
    | { type: ValueTypes.CONTINUE; value: null }
    | { type: ValueTypes.BREAK; value: null }
    | { type: ValueTypes.ARRAY; value: any[] }
    | { type: ValueTypes.ARRAYCALL; value: any }
    | { type: ValueTypes.FUNCTION; value: FunctionValueData };

export const NULL_VALUE: Value = { type: ValueTypes.NULL, value: null };

/**
 * Control flow signals for instant stack unwinding
 */
export class ReturnSignal {
    constructor(public readonly value: Value) {}
}

export class BreakSignal {}
export class ContinueSignal {}
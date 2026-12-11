import { Value } from './values';

export class Environment {
    private values: Map<string, Value> = new Map();

    constructor(public readonly parent: Environment | null = null) {}

    /**
     * Define a new variable in the current scope.
     */
    public define(name: string, value: Value): void {
        this.values.set(name, value);
    }

    /**
     * Check if a variable exists in this scope or any ancestor scope.
     */
    public has(name: string): boolean {
        if (this.values.has(name)) {
            return true;
        }
        if (this.parent) {
            return this.parent.has(name);
        }
        return false;
    }

    /**
     * Check if a variable exists specifically in this local scope.
     */
    public hasInCurrentScope(name: string): boolean {
        return this.values.has(name);
    }

    /**
     * Look up a variable's value in this scope or ancestor scopes.
     */
    public lookup(name: string): Value {
        if (this.values.has(name)) {
            return this.values.get(name)!;
        }
        if (this.parent) {
            return this.parent.lookup(name);
        }
        throw new Error(`Variable '${name}' is not defined.`);
    }

    /**
     * Assign a new value to an existing variable in the closest scope where it is defined.
     */
    public assign(name: string, value: Value): void {
        if (this.values.has(name)) {
            this.values.set(name, value);
            return;
        }
        if (this.parent) {
            this.parent.assign(name, value);
            return;
        }
        throw new Error(`Variable '${name}' is not declared.`);
    }

    /**
     * Return all variables defined in this specific scope.
     */
    public getLocalVariables(): Record<string, Value> {
        const obj: Record<string, Value> = {};
        for (const [key, val] of this.values.entries()) {
            obj[key] = val;
        }
        return obj;
    }
}

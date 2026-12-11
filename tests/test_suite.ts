import { tokenize } from '../src/frontEnd/lexer';
import { parse } from '../src/frontEnd/parser';
import { analyze, SemanticAnalyzer } from '../src/runTime/semantic';
import { interpret, Context } from '../src/runTime/interpreter';
import { Environment } from '../src/runTime/environment';
import { ValueTypes } from '../src/runTime/values';

function runCode(code: string, captureOutput = true): { output: string[], env: Environment } {
    const outputs: string[] = [];
    const origLog = console.log;
    if (captureOutput) {
        console.log = (...args: any[]) => {
            outputs.push(args.map(a => String(a)).join(' '));
        };
    }

    const env = new Environment();
    const context: Context = {
        env,
        importedModules: new Set<string>()
    };

    try {
        const tokens = tokenize(code);
        const ast = parse(tokens);
        const analyzer = new SemanticAnalyzer();
        analyzer.analyze(ast);
        interpret(ast, context);
    } finally {
        if (captureOutput) {
            console.log = origLog;
        }
    }

    return { output: outputs, env };
}

function assert(condition: boolean, message: string) {
    if (!condition) {
        console.error(`❌ FAILED: ${message}`);
        process.exit(1);
    } else {
        console.log(`✅ PASSED: ${message}`);
    }
}

console.log("=== Running BlackRose Test Suite ===\n");

// 1. Basic Arithmetic & Variables
{
    const res = runCode(`
        create X = 10
        create Y = 20
        create Sum = X + Y
        write (Sum)
    `);
    assert(res.output[0] === "30", "Arithmetic: 10 + 20 = 30");
    assert(res.env.lookup("Sum").value === 30, "Environment has Sum = 30");
}

// 2. String Escapes & Concatenation
{
    const res = runCode(`
        create greeting = "Hello,\\nWorld!"
        create name = "Alice"
        create msg = "Welcome, " + name
        write (msg)
    `);
    assert(res.output[0] === "Welcome, Alice", "String concatenation");
    assert(res.env.lookup("greeting").value === "Hello,\nWorld!", "String escape \\n handled");
}

// 3. Lexical Scoping & Shadowing
{
    const res = runCode(`
        create A = 100
        {
            create A = 200
            write (A)
        }
        write (A)
    `);
    assert(res.output[0] === "200", "Inner block shadows outer variable");
    assert(res.output[1] === "100", "Outer variable restored after block exit");
}

// 4. Functions & Returns
{
    const res = runCode(`
        cook Multiply(A, B) {
            spit A * B
        }
        create result = Multiply(6, 7)
        write (result)
    `);
    assert(res.output[0] === "42", "Function call and spit return value");
}

// 5. Functions with Early Return inside nested If
{
    const res = runCode(`
        cook CheckValue(Val) {
            bet (Val < 0) {
                spit "negative"
            }
            spit "positive"
        }
        create r1 = CheckValue(-5)
        create r2 = CheckValue(5)
        write (r1)
        write (r2)
    `);
    assert(res.output[0] === "negative", "Early return inside if");
    assert(res.output[1] === "positive", "Fallthrough return");
}

// 6. For Loops & Break
{
    const res = runCode(`
        create total = 0
        stroke (create I = 0; I < 10; I++) {
            bet (I == 5) {
                bruh
            }
            total += I
        }
        write (total)
    `);
    assert(res.output[0] === "10", "For loop with early bruh (break)");
}

// 7. Arrays
{
    const res = runCode(`
        create list = [10, 20, 30]
        create first = list[0]
        create second = list[1]
        write (first)
        write (second)
    `);
    assert(res.output[0] === "10", "Array indexing index 0");
    assert(res.output[1] === "20", "Array indexing index 1");
}

// 8. While Loops (edge)
{
    const res = runCode(`
        create counter = 3
        edge (counter > 0) {
            counter--
        }
        write (counter)
    `);
    assert(res.output[0] === "0", "While loop edge execution");
}

// 9. Nested bet / betagain / badcall Chains
{
    const res = runCode(`
        create A = 1
        create B = 2
        bet (A == 1) {
            bet (B == 99) {
                write ("inner-if")
            } badcall {
                write ("inner-else")
            }
        } betagain (A == 2) {
            write ("outer-elseif")
        } badcall {
            write ("outer-else")
        }
    `);
    assert(res.output.length === 1 && res.output[0] === "inner-else", "Nested bet/badcall does not corrupt outer betagain/badcall");
}

// 10. Non-Mutating Unary Negation (!)
{
    const res = runCode(`
        create flag = L
        bet (!flag) {
            write ("negated")
        }
        write (flag)
        flag = !flag
        write (flag)
    `);
    assert(res.output[0] === "negated", "Unary ! works in condition");
    assert(res.output[1] === "false", "Unary ! does not mutate original variable");
    assert(res.output[2] === "true", "Explicit reassignment flag = !flag updates variable");
}

// 11. Comparison Precedence with Arithmetic & Logical Operators
{
    const res = runCode(`
        create X = 4
        create Y = 10
        bet (X + 2 < Y - 1 && Y / 2 == 5) {
            write ("precedence-ok")
        } badcall {
            write ("precedence-fail")
        }
    `);
    assert(res.output[0] === "precedence-ok", "Arithmetic binds tighter than comparisons, which bind tighter than &&");
}

// 12. Invalid Syntax / Number Format Rejection
{
    let invalidNumRejected = false;
    try {
        runCode(`create x = 1.2.3`);
    } catch {
        invalidNumRejected = true;
    }
    assert(invalidNumRejected, "Malformed number 1.2.3 rejected by lexer");

    let missingCommaRejected = false;
    try {
        runCode(`
            cook F(A, B) { spit A + B }
            create r = F(1 2)
        `);
    } catch {
        missingCommaRejected = true;
    }
    assert(missingCommaRejected, "Missing comma in function call rejected by parser");
}

// 13. Performance Benchmark (Testing O(1) Scope Allocations)
{
    console.log("\n--- Running Loop Benchmark (50,000 iterations) ---");
    const start = Date.now();
    const res = runCode(`
        create counter = 0
        stroke (create I = 0; I < 50000; I++) {
            counter += 1
        }
    `, false);
    const elapsed = Date.now() - start;
    console.log(`⏱️ 50,000 iterations completed in: ${elapsed}ms`);
    assert(res.env.lookup("counter").value === 50000, "Benchmark loop count verified");
}

console.log("\n🎉 ALL TESTS PASSED SUCCESSFULLY!");

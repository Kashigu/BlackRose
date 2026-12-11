import fs from 'fs';
import path from 'path';
import vm from 'vm';
import http from 'http';
import { spawn } from 'child_process';

const ROOT_DIR = path.resolve(__dirname, '..');
const BUNDLE_PATH = path.join(ROOT_DIR, 'web', 'blackrose.bundle.js');
const APP_PATH = path.join(ROOT_DIR, 'web', 'app.js');
const HTML_PATH = path.join(ROOT_DIR, 'web', 'index.html');
const CSS_PATH = path.join(ROOT_DIR, 'web', 'styles.css');

function assert(condition: boolean, message: string) {
    if (!condition) {
        console.error(`❌ FAILED: ${message}`);
        process.exit(1);
    } else {
        console.log(`✅ PASSED: ${message}`);
    }
}

// Create an isolated browser-like VM (no Node process/fs/require)
function createBrowserBundleRuntime() {
    const bundleCode = fs.readFileSync(BUNDLE_PATH, 'utf-8');
    const sandbox: any = {
        window: {},
        console,
        performance: { now: () => performance.now() },
        Object,
        Array,
        Set,
        Map,
        Error,
        String,
        Number,
        Boolean,
        RegExp,
        Math,
        JSON,
        parseFloat,
        isNaN,
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(bundleCode, sandbox);
    return sandbox.window.BlackRose;
}

function runWebCode(blackroseApi: any, code: string, virtualFiles: Record<string, string> = {}, maxSteps = 100000) {
    return blackroseApi.runBlackRose(code, { virtualFiles, maxSteps });
}

// Lightweight DOM mock to test web/app.js interactions end-to-end
function createMockDomSandbox(blackroseApi: any) {
    class MockClassList {
        private classes: Set<string>;
        constructor(initial: string[] = []) {
            this.classes = new Set(initial);
        }
        add(...names: string[]) { names.forEach(n => this.classes.add(n)); }
        remove(...names: string[]) { names.forEach(n => this.classes.delete(n)); }
        toggle(name: string, force?: boolean) {
            if (force === undefined) {
                if (this.classes.has(name)) this.classes.delete(name);
                else this.classes.add(name);
            } else if (force) {
                this.classes.add(name);
            } else {
                this.classes.delete(name);
            }
        }
        contains(name: string) { return this.classes.has(name); }
    }

    class MockElement {
        id = '';
        value = '';
        private _innerHTML = '';
        textContent = '';
        scrollTop = 0;
        scrollLeft = 0;
        selectionStart = 0;
        selectionEnd = 0;
        style: Record<string, string> = {};
        dataset: Record<string, string> = {};
        attributes: Record<string, string> = {};
        children: MockElement[] = [];
        classList: MockClassList;
        listeners: Record<string, Function[]> = {};

        get innerHTML() {
            return this._innerHTML;
        }
        set innerHTML(val: string) {
            this._innerHTML = val;
            if (val === '') {
                this.children = [];
            }
        }

        constructor(tag = 'div', classes: string[] = [], id = '', dataset: Record<string, string> = {}) {
            this.classList = new MockClassList(classes);
            this.id = id;
            this.dataset = dataset;
        }

        addEventListener(type: string, fn: Function) {
            if (!this.listeners[type]) this.listeners[type] = [];
            this.listeners[type].push(fn);
        }

        dispatchEvent(type: string, eventObj: any = {}) {
            const event = { target: this, preventDefault: () => {}, ...eventObj };
            for (const fn of this.listeners[type] || []) {
                fn(event);
            }
        }

        setAttribute(k: string, v: string) { this.attributes[k] = v; }
        append(...nodes: MockElement[]) { this.children.push(...nodes); }
        appendChild(node: MockElement) { this.children.push(node); return node; }
        remove() {}
        querySelector(_sel: string) { return new MockElement('p'); }
    }

    const elementsById: Record<string, MockElement> = {
        'code-input': new MockElement('textarea', ['code-layer', 'code-input'], 'code-input'),
        'highlight-content': new MockElement('code', [], 'highlight-content'),
        'code-highlight': new MockElement('pre', ['code-layer', 'code-highlight'], 'code-highlight'),
        'line-gutter': new MockElement('div', ['line-gutter'], 'line-gutter'),
        'cursor-pos': new MockElement('span', [], 'cursor-pos'),
        'preset-select': new MockElement('select', [], 'preset-select'),
        'btn-run': new MockElement('button', [], 'btn-run'),
        'btn-reset': new MockElement('button', [], 'btn-reset'),
        'btn-clear': new MockElement('button', [], 'btn-clear'),
        'btn-download-blk': new MockElement('button', [], 'btn-download-blk'),
        'btn-modal-download': new MockElement('button', [], 'btn-modal-download'),
        'btn-reference': new MockElement('button', [], 'btn-reference'),
        'btn-cli': new MockElement('button', [], 'btn-cli'),
        'btn-copy-ast': new MockElement('button', [], 'btn-copy-ast'),
        'output-empty': new MockElement('div', ['empty-state'], 'output-empty'),
        'output-lines': new MockElement('div', ['output-lines'], 'output-lines'),
        'error-box': new MockElement('div', ['error-box', 'hidden'], 'error-box'),
        'error-message': new MockElement('pre', [], 'error-message'),
        'tokens-tbody': new MockElement('tbody', [], 'tokens-tbody'),
        'ast-viewer': new MockElement('pre', ['ast-viewer'], 'ast-viewer'),
        'badge-output': new MockElement('span', ['count-badge'], 'badge-output'),
        'badge-tokens': new MockElement('span', ['count-badge'], 'badge-tokens'),
        'run-status': new MockElement('span', ['status-pill'], 'run-status'),
        'time-lex': new MockElement('strong', [], 'time-lex'),
        'time-parse': new MockElement('strong', [], 'time-parse'),
        'time-semantic': new MockElement('strong', [], 'time-semantic'),
        'time-exec': new MockElement('strong', [], 'time-exec'),
        'time-total': new MockElement('strong', [], 'time-total'),
        'panel-output': new MockElement('div', ['inspector-panel', 'active'], 'panel-output'),
        'panel-tokens': new MockElement('div', ['inspector-panel'], 'panel-tokens'),
        'panel-ast': new MockElement('div', ['inspector-panel'], 'panel-ast'),
        'modal-reference': new MockElement('div', ['modal-backdrop', 'hidden'], 'modal-reference'),
        'modal-cli': new MockElement('div', ['modal-backdrop', 'hidden'], 'modal-cli'),
    };
    elementsById['preset-select'].value = 'welcome';

    const fileTabs = [
        new MockElement('button', ['file-tab', 'active'], '', { file: 'main.blk' }),
        new MockElement('button', ['file-tab'], '', { file: 'utils.blk' }),
    ];
    const inspectorTabs = [
        new MockElement('button', ['inspector-tab', 'active'], '', { panel: 'output' }),
        new MockElement('button', ['inspector-tab'], '', { panel: 'tokens' }),
        new MockElement('button', ['inspector-tab'], '', { panel: 'ast' }),
    ];
    const inspectorPanels = [
        elementsById['panel-output'],
        elementsById['panel-tokens'],
        elementsById['panel-ast'],
    ];
    const closeButtons = [
        new MockElement('button', ['modal-close'], '', { close: 'modal-reference' }),
        new MockElement('button', ['modal-close'], '', { close: 'modal-cli' }),
    ];
    const modalBackdrops = [
        elementsById['modal-reference'],
        elementsById['modal-cli'],
    ];

    const docListeners: Record<string, Function[]> = {};
    const mockDocument: any = {
        getElementById: (id: string) => elementsById[id] || new MockElement('div', [], id),
        querySelectorAll: (selector: string) => {
            if (selector === '.file-tab') return fileTabs;
            if (selector === '.inspector-tab') return inspectorTabs;
            if (selector === '.inspector-panel') return inspectorPanels;
            if (selector === '[data-close]') return closeButtons;
            if (selector === '.modal-backdrop') return modalBackdrops;
            return [];
        },
        createElement: (tag: string) => new MockElement(tag),
        body: new MockElement('body'),
        addEventListener: (type: string, fn: Function) => {
            if (!docListeners[type]) docListeners[type] = [];
            docListeners[type].push(fn);
        },
    };

    const appCode = fs.readFileSync(APP_PATH, 'utf-8');
    const sandbox: any = {
        window: { BlackRose: blackroseApi },
        document: mockDocument,
        navigator: { clipboard: { writeText: async () => {} } },
        Blob: class { constructor(public parts: any[]) {} },
        URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} },
        console,
        setTimeout,
    };
    vm.runInNewContext(appCode, sandbox);

    return { elementsById, fileTabs, inspectorTabs, closeButtons };
}

function httpGet(url: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
    return new Promise((resolve, reject) => {
        http.get(url, (res) => {
            let body = '';
            res.on('data', chunk => { body += chunk; });
            res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body }));
        }).on('error', reject);
    });
}

async function runAll() {
    console.log("=== Running BlackRose Web Test Suite ===\n");

    // Verify required web files exist
    assert(fs.existsSync(BUNDLE_PATH), "web/blackrose.bundle.js exists");
    assert(fs.existsSync(APP_PATH), "web/app.js exists");
    assert(fs.existsSync(HTML_PATH), "web/index.html exists");
    assert(fs.existsSync(CSS_PATH), "web/styles.css exists");

    const BlackRose = createBrowserBundleRuntime();
    assert(typeof BlackRose?.runBlackRose === 'function', "Browser bundle exports window.BlackRose.runBlackRose");

    // --- Part 1: Mirror all tests from tests/test_suite.ts in browser bundle VM ---

    // 1. Basic Arithmetic & Variables
    {
        const res = runWebCode(BlackRose, `
            create X = 10
            create Y = 20
            create Sum = X + Y
            write (Sum)
        `);
        assert(res.error === null && res.output[0] === "30", "[Web Bundle] Arithmetic: 10 + 20 = 30");
    }

    // 2. String Escapes & Concatenation
    {
        const res = runWebCode(BlackRose, `
            create greeting = "Hello,\\nWorld!"
            create name = "Alice"
            create msg = "Welcome, " + name
            write (msg)
            write (greeting)
        `);
        assert(res.error === null && res.output[0] === "Welcome, Alice", "[Web Bundle] String concatenation");
        assert(res.output[1] === "Hello,\nWorld!", "[Web Bundle] String escape \\n handled");
    }

    // 3. Lexical Scoping & Shadowing
    {
        const res = runWebCode(BlackRose, `
            create A = 100
            {
                create A = 200
                write (A)
            }
            write (A)
        `);
        assert(res.error === null && res.output[0] === "200" && res.output[1] === "100", "[Web Bundle] Lexical scoping & shadowing");
    }

    // 4. Functions & Early Return
    {
        const res = runWebCode(BlackRose, `
            cook Multiply(A, B) {
                spit A * B
            }
            cook CheckValue(Val) {
                bet (Val < 0) {
                    spit "negative"
                }
                spit "positive"
            }
            create r0 = Multiply(6, 7)
            create r1 = CheckValue(-5)
            create r2 = CheckValue(5)
            write (r0)
            write (r1)
            write (r2)
        `);
        assert(res.error === null && res.output[0] === "42", "[Web Bundle] Function call and spit return");
        assert(res.output[1] === "negative" && res.output[2] === "positive", "[Web Bundle] Early return inside bet");
    }

    // 5. For Loops, While Loops, Do-While & Break
    {
        const res = runWebCode(BlackRose, `
            create total = 0
            stroke (create I = 0; I < 10; I++) {
                bet (I == 5) {
                    bruh
                }
                total += I
            }
            write (total)

            create counter = 3
            edge (counter > 0) {
                counter--
            }
            write (counter)
        `);
        assert(res.error === null && res.output[0] === "10", "[Web Bundle] For loop with early bruh (break)");
        assert(res.output[1] === "0", "[Web Bundle] While loop edge execution");
    }

    // 6. Arrays & Indexing
    {
        const res = runWebCode(BlackRose, `
            create list = [10, 20, 30]
            create first = list[0]
            create second = list[1]
            write (first)
            write (second)
        `);
        assert(res.error === null && res.output[0] === "10" && res.output[1] === "20", "[Web Bundle] Array indexing");
    }

    // 7. Nested bet / betagain / badcall Chains
    {
        const res = runWebCode(BlackRose, `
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
        assert(res.error === null && res.output.length === 1 && res.output[0] === "inner-else", "[Web Bundle] Nested bet/badcall chain");
    }

    // 8. Non-Mutating Unary Negation (!) & Operator Precedence
    {
        const res = runWebCode(BlackRose, `
            create flag = L
            bet (!flag) {
                write ("negated")
            }
            write (flag)
            flag = !flag
            write (flag)

            create X = 4
            create Y = 10
            bet (X + 2 < Y - 1 && Y / 2 == 5) {
                write ("precedence-ok")
            }
        `);
        assert(res.error === null && res.output[0] === "negated" && res.output[1] === "false" && res.output[2] === "true", "[Web Bundle] Non-mutating unary !");
        assert(res.output[3] === "precedence-ok", "[Web Bundle] Comparison/arithmetic/logical precedence");
    }

    // 9. Error Reporting & Infinite Loop Guard
    {
        const badNum = runWebCode(BlackRose, `create x = 1.2.3`);
        assert(badNum.error !== null, "[Web Bundle] Malformed number 1.2.3 returns clean error");

        const badCall = runWebCode(BlackRose, `cook F(A, B) { spit A + B }\ncreate r = F(1 2)`);
        assert(badCall.error !== null, "[Web Bundle] Missing comma in function call returns clean error");

        const infLoop = runWebCode(BlackRose, `edge (W) { create a = 1 }`, {}, 500);
        assert(infLoop.error !== null && infLoop.error.includes('Execution limit exceeded'), "[Web Bundle] Infinite loop protection triggers cleanly");
    }

    // 10. Virtual File Imports (grab)
    {
        const res = runWebCode(
            BlackRose,
            `grab "utils.blk"\ncreate ans = Add(3, 4)\nwrite (ans)`,
            { 'utils.blk': `cook Add(A, B) {\n spit A + B\n}` }
        );
        assert(res.error === null && res.output[0] === "7", "[Web Bundle] Virtual file grab import works in browser");
    }

    // 11. Performance Benchmark inside Browser Bundle (50,000 iterations)
    {
        const res = runWebCode(BlackRose, `
            create counter = 0
            stroke (create I = 0; I < 50000; I++) {
                counter += 1
            }
            write (counter)
        `);
        assert(res.error === null && res.output[0] === "50000", `[Web Bundle] 50,000 loop iterations passed in ${res.timings.execMs.toFixed(1)}ms`);
    }

    // --- Part 2: Test web/app.js DOM UI & Examples End-to-End ---
    const { elementsById, fileTabs, inspectorTabs, closeButtons } = createMockDomSandbox(BlackRose);

    assert(elementsById['run-status'].textContent === 'Success', "[Web UI] Initial load runs welcome preset with Success");
    assert(elementsById['output-lines'].children.length === 4, "[Web UI] Initial welcome preset renders 4 output lines");
    assert(Number(elementsById['badge-tokens'].textContent) > 0, "[Web UI] Tokens badge populated");
    assert(elementsById['ast-viewer'].textContent.includes('"Program"'), "[Web UI] AST viewer populated");

    const expectedPresets: Record<string, string[]> = {
        functions: ['1! = 1', '2! = 2', '3! = 6', '4! = 24', '5! = 120', '6! = 720'],
        conditionals: ['Audio is active', 'Grade: A (Crimson Bloom)'],
        switch: ['Crimson rose mode active'],
        arrays: ['Full array: [Obsidian, Crimson, Blush, 99, true]', 'Rose #0: Obsidian', 'Rose #1: Crimson', 'Rose #2: Blush'],
        imports: ['Hello from utils.blk, Developer', 'Returned from utils: 42', 'Imported RoseCount = 7'],
        welcome: ['Welcome to BlackRose!', 'Petal #1', 'Petal #2 -> in full bloom', 'Petal #3'],
    };

    for (const [presetKey, expectedLines] of Object.entries(expectedPresets)) {
        elementsById['preset-select'].value = presetKey;
        elementsById['preset-select'].dispatchEvent('change');
        const renderedLines = elementsById['output-lines'].children.map(row => row.children[1].textContent);
        const matches = JSON.stringify(renderedLines) === JSON.stringify(expectedLines);
        assert(
            elementsById['run-status'].textContent === 'Success' && matches,
            `[Web UI] Example dropdown '${presetKey}' updates code & produces exact output`
        );
    }

    // Test editing utils.blk tab + switching back to main.blk + running
    elementsById['preset-select'].value = 'imports';
    elementsById['preset-select'].dispatchEvent('change');
    fileTabs[1].dispatchEvent('click'); // switch to utils.blk
    assert(fileTabs[1].classList.contains('active'), "[Web UI] Switching to utils.blk tab activates tab");
    elementsById['code-input'].value = `cook Greet(Name) {\n yap ("Edited " Name)\n spit 99\n}\ncreate RoseCount = 12`;
    elementsById['code-input'].dispatchEvent('input');
    fileTabs[0].dispatchEvent('click'); // switch back to main.blk
    elementsById['btn-run'].dispatchEvent('click');
    const editedOut = elementsById['output-lines'].children.map(row => row.children[1].textContent);
    assert(
        editedOut[0] === 'Edited Developer' && editedOut[1] === 'Returned from utils: 99' && editedOut[2] === 'Imported RoseCount = 12',
        "[Web UI] Editing utils.blk tab reflects live in main.blk grab import"
    );

    // Test Reset, Clear, Inspector Tabs, and Modals
    elementsById['btn-reset'].dispatchEvent('click');
    const resetOut = elementsById['output-lines'].children.map(row => row.children[1].textContent);
    assert(resetOut[2] === 'Imported RoseCount = 7', "[Web UI] Reset button restores preset utils.blk and main.blk");

    inspectorTabs[1].dispatchEvent('click'); // Tokens
    assert(elementsById['panel-tokens'].classList.contains('active'), "[Web UI] Clicking Tokens tab activates Tokens panel");
    inspectorTabs[2].dispatchEvent('click'); // AST
    assert(elementsById['panel-ast'].classList.contains('active'), "[Web UI] Clicking AST tab activates AST panel");

    elementsById['btn-clear'].dispatchEvent('click');
    assert(elementsById['run-status'].textContent === 'Ready' && elementsById['output-lines'].children.length === 0, "[Web UI] Clear button resets status and output");

    elementsById['btn-reference'].dispatchEvent('click');
    assert(!elementsById['modal-reference'].classList.contains('hidden'), "[Web UI] Syntax Guide modal opens");
    closeButtons[0].dispatchEvent('click');
    assert(elementsById['modal-reference'].classList.contains('hidden'), "[Web UI] Syntax Guide modal closes");

    elementsById['btn-cli'].dispatchEvent('click');
    assert(!elementsById['modal-cli'].classList.contains('hidden'), "[Web UI] Get CLI modal opens");
    closeButtons[1].dispatchEvent('click');
    assert(elementsById['modal-cli'].classList.contains('hidden'), "[Web UI] Get CLI modal closes");

    const html = fs.readFileSync(HTML_PATH, 'utf-8');
    assert(
        html.includes('https://github.com/Kashigu/BlackRose') &&
        html.includes('git clone https://github.com/Kashigu/BlackRose.git') &&
        html.includes('Set-ExecutionPolicy RemoteSigned -Scope CurrentUser'),
        "[Web HTML] Get CLI modal links to Kashigu/BlackRose repo and includes full install instructions"
    );

    // --- Part 3: Verify Caret Alignment CSS Rules ---
    const css = fs.readFileSync(CSS_PATH, 'utf-8');
    assert(css.includes('.code-highlight code') && css.includes('font-variant-ligatures: none'), "[Web CSS] Highlight overlay locks font inheritance and disables ligatures");
    assert(!/\.tok-(keyword|io|bool)\s*\{[^}]*font-weight\s*:\s*600/.test(css), "[Web CSS] Token classes do not alter font-weight (prevents caret drift)");

    // --- Part 4: Verify web/server.js HTTP Serving ---
    const testPort = 34567;
    const serverProc = spawn('node', [path.join(ROOT_DIR, 'web', 'server.js')], {
        env: { ...process.env, PORT: String(testPort) },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Server startup timed out')), 5000);
        serverProc.stdout.on('data', (chunk) => {
            if (String(chunk).includes(String(testPort))) {
                clearTimeout(timer);
                resolve();
            }
        });
        serverProc.stderr.on('data', (chunk) => {
            clearTimeout(timer);
            reject(new Error(String(chunk)));
        });
    });

    try {
        const indexRes = await httpGet(`http://127.0.0.1:${testPort}/`);
        assert(indexRes.status === 200 && indexRes.headers['content-type']?.includes('text/html') === true, "[Web Server] GET / returns 200 text/html");

        const cssRes = await httpGet(`http://127.0.0.1:${testPort}/styles.css`);
        assert(cssRes.status === 200 && cssRes.headers['content-type']?.includes('text/css') === true, "[Web Server] GET /styles.css returns 200 text/css");

        const appRes = await httpGet(`http://127.0.0.1:${testPort}/app.js`);
        assert(appRes.status === 200 && appRes.headers['content-type']?.includes('application/javascript') === true, "[Web Server] GET /app.js returns 200 application/javascript");

        const bundleRes = await httpGet(`http://127.0.0.1:${testPort}/blackrose.bundle.js`);
        assert(bundleRes.status === 200 && bundleRes.body.includes('window.BlackRose'), "[Web Server] GET /blackrose.bundle.js returns 200 valid bundle");

        const traversalRes = await httpGet(`http://127.0.0.1:${testPort}/../package.json`);
        assert(traversalRes.status === 403 || traversalRes.status === 404, "[Web Server] Path traversal outside web/ is blocked");
    } finally {
        serverProc.kill();
    }

    console.log("\n🎉 ALL WEB TESTS PASSED SUCCESSFULLY!");
}

runAll().catch(err => {
    console.error(err);
    process.exit(1);
});

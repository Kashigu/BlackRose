(() => {
    const DEFAULT_UTILS = `// utils.blk — imported by main.blk via "grab"
cook Greet(Name) {
    yap ("Hello from utils.blk, " Name)
    spit 42
}

create RoseCount = 7
`;

    const PRESETS = {
        welcome: {
            main: `// Welcome to BlackRose!
create name = "BlackRose"
create count = 3

yap ("Welcome to " name "!")

stroke (create I = 1; I <= count; I++) {
    bet (I == 2) {
        write ("Petal #" I " -> in full bloom")
    } badcall {
        yap ("Petal #" I)
    }
}
`,
            utils: DEFAULT_UTILS,
        },
        functions: {
            main: `// Recursive factorial using cook & spit
cook Factorial(N) {
    bet (N <= 1) {
        spit 1
    }
    create sub = Factorial(N - 1)
    spit N * sub
}

stroke (create I = 1; I <= 6; I++) {
    create fact = Factorial(I)
    yap (I "! = " fact)
}
`,
            utils: DEFAULT_UTILS,
        },
        conditionals: {
            main: `// Conditional branching (bet / betagain / badcall) & !
create score = 88
create isMuted = L

bet (!isMuted) {
    yap ("Audio is active")
}

bet (score >= 90) {
    yap ("Grade: S (Rose Crown)")
} betagain (score >= 80 && score < 90) {
    yap ("Grade: A (Crimson Bloom)")
} badcall {
    yap ("Grade: B")
}
`,
            utils: DEFAULT_UTILS,
        },
        switch: {
            main: `// Switch statement (chat / if / well)
create mood = "velvet"

chat (mood) {
    if "obsidian":
        yap ("Dark mode engaged")
        bruh
    if "velvet":
        yap ("Crimson rose mode active")
        bruh
    well:
        yap ("Classic BlackRose")
}
`,
            utils: DEFAULT_UTILS,
        },
        arrays: {
            main: `// Mixed-type arrays & indexing
create petals = ["Obsidian", "Crimson", "Blush", 99, W]
yap ("Full array: " petals)

stroke (create I = 0; I < 3; I++) {
    write ("Rose #" I ": " petals[I])
}
`,
            utils: DEFAULT_UTILS,
        },
        imports: {
            main: `// Multi-file import using virtual utils.blk tab!
grab "utils.blk"

create answer = Greet("Developer")
yap ("Returned from utils: " answer)
yap ("Imported RoseCount = " RoseCount)
`,
            utils: DEFAULT_UTILS,
        },
    };

    const files = {
        'main.blk': PRESETS.welcome.main,
        'utils.blk': PRESETS.welcome.utils,
    };
    let activeFile = 'main.blk';
    let currentPresetKey = 'welcome';
    let lastAst = null;

    // DOM refs
    const codeInput = document.getElementById('code-input');
    const highlightContent = document.getElementById('highlight-content');
    const codeHighlight = document.getElementById('code-highlight');
    const lineGutter = document.getElementById('line-gutter');
    const cursorPos = document.getElementById('cursor-pos');

    const presetSelect = document.getElementById('preset-select');
    const btnRun = document.getElementById('btn-run');
    const btnReset = document.getElementById('btn-reset');
    const btnClear = document.getElementById('btn-clear');
    const btnDownloadBlk = document.getElementById('btn-download-blk');
    const btnModalDownload = document.getElementById('btn-modal-download');
    const btnReference = document.getElementById('btn-reference');
    const btnCli = document.getElementById('btn-cli');
    const btnCopyAst = document.getElementById('btn-copy-ast');

    const outputEmpty = document.getElementById('output-empty');
    const outputLines = document.getElementById('output-lines');
    const errorBox = document.getElementById('error-box');
    const errorMessage = document.getElementById('error-message');
    const tokensTbody = document.getElementById('tokens-tbody');
    const astViewer = document.getElementById('ast-viewer');

    const badgeOutput = document.getElementById('badge-output');
    const badgeTokens = document.getElementById('badge-tokens');
    const runStatus = document.getElementById('run-status');

    const timeLex = document.getElementById('time-lex');
    const timeParse = document.getElementById('time-parse');
    const timeSemantic = document.getElementById('time-semantic');
    const timeExec = document.getElementById('time-exec');
    const timeTotal = document.getElementById('time-total');

    function escapeHtml(str) {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    // Single-pass syntax highlighter for BlackRose
    const HIGHLIGHT_RE = /(\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(create|stroke|betagain|bet|badcall|edge|bruh|grind|if|well|slay|cook|spit|chat|grab|null)\b|\b(write|yap)\b|\b(W|L)\b|\b(\d+(?:\.\d+)?)\b|(==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|[+\-*/=<>!])|([{}()[\]:;,])/g;

    function highlightCode(source) {
        let html = '';
        let lastIndex = 0;
        HIGHLIGHT_RE.lastIndex = 0;

        let match;
        while ((match = HIGHLIGHT_RE.exec(source)) !== null) {
            if (match.index > lastIndex) {
                html += escapeHtml(source.slice(lastIndex, match.index));
            }
            const text = escapeHtml(match[0]);
            let cls = '';
            if (match[1]) cls = 'tok-comment';
            else if (match[2]) cls = 'tok-string';
            else if (match[3]) cls = 'tok-keyword';
            else if (match[4]) cls = 'tok-io';
            else if (match[5]) cls = 'tok-bool';
            else if (match[6]) cls = 'tok-number';
            else if (match[7]) cls = 'tok-operator';
            else if (match[8]) cls = 'tok-brace';

            html += `<span class="${cls}">${text}</span>`;
            lastIndex = HIGHLIGHT_RE.lastIndex;
        }

        if (lastIndex < source.length) {
            html += escapeHtml(source.slice(lastIndex));
        }

        if (source.endsWith('\n')) {
            html += ' ';
        }
        return html;
    }

    function updateEditorView() {
        const val = codeInput.value;
        files[activeFile] = val;
        highlightContent.innerHTML = highlightCode(val);

        const lineCount = val.split('\n').length;
        const lines = [];
        for (let i = 1; i <= lineCount; i++) {
            lines.push(i);
        }
        lineGutter.textContent = lines.join('\n');
        syncScroll();
        updateCursorPosition();
    }

    function syncScroll() {
        codeHighlight.scrollTop = codeInput.scrollTop;
        codeHighlight.scrollLeft = codeInput.scrollLeft;
        lineGutter.scrollTop = codeInput.scrollTop;
    }

    function updateCursorPosition() {
        const pos = codeInput.selectionStart || 0;
        const before = codeInput.value.slice(0, pos);
        const lines = before.split('\n');
        const ln = lines.length;
        const col = lines[lines.length - 1].length + 1;
        cursorPos.textContent = `Ln ${ln}, Col ${col}`;
    }

    function renderFileTabs() {
        document.querySelectorAll('.file-tab').forEach(tab => {
            const isActive = tab.dataset.file === activeFile;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', String(isActive));
        });
    }

    function switchFile(fileName) {
        if (activeFile !== fileName) {
            files[activeFile] = codeInput.value;
            activeFile = fileName;
        }
        codeInput.value = files[activeFile];
        renderFileTabs();
        updateEditorView();
    }

    function formatMs(ms) {
        return `${ms.toFixed(2)} ms`;
    }

    function renderRunResult(res) {
        timeLex.textContent = formatMs(res.timings.lexMs);
        timeParse.textContent = formatMs(res.timings.parseMs);
        timeSemantic.textContent = formatMs(res.timings.semanticMs);
        timeExec.textContent = formatMs(res.timings.execMs);
        timeTotal.textContent = formatMs(res.timings.totalMs);

        // Render Output lines
        outputLines.innerHTML = '';
        if (res.output.length === 0 && !res.error) {
            outputEmpty.style.display = 'flex';
            outputEmpty.querySelector('p').innerHTML = 'Program completed with no <code>write</code> or <code>yap</code> output.';
        } else {
            outputEmpty.style.display = 'none';
            for (const line of res.output) {
                const row = document.createElement('div');
                row.className = 'output-line';
                const prompt = document.createElement('span');
                prompt.className = 'output-prompt';
                prompt.textContent = '›';
                const text = document.createElement('span');
                text.textContent = line;
                row.append(prompt, text);
                outputLines.appendChild(row);
            }
        }
        badgeOutput.textContent = String(res.output.length);

        // Error state
        if (res.error) {
            errorBox.classList.remove('hidden');
            errorMessage.textContent = res.error;
            runStatus.textContent = 'Error';
            runStatus.className = 'status-pill status-pill--err';
        } else {
            errorBox.classList.add('hidden');
            errorMessage.textContent = '';
            runStatus.textContent = 'Success';
            runStatus.className = 'status-pill status-pill--ok';
        }

        // Render Tokens
        tokensTbody.innerHTML = '';
        badgeTokens.textContent = String(res.tokens.length);
        res.tokens.forEach((tok, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${idx + 1}</td>
                <td><span class="token-type-pill">${escapeHtml(String(tok.type))}</span></td>
                <td>${tok.value !== undefined ? escapeHtml(String(tok.value)) : '<span style="color:#6e5863">—</span>'}</td>
                <td>${tok.line ?? '?'}:${tok.column ?? '?'}</td>
            `;
            tokensTbody.appendChild(tr);
        });

        // Render AST
        lastAst = res.ast;
        astViewer.textContent = res.ast ? JSON.stringify(res.ast, null, 2) : '// AST unavailable due to lexer/parser error';
    }

    function executeProgram() {
        files[activeFile] = codeInput.value;
        if (!window.BlackRose || typeof window.BlackRose.runBlackRose !== 'function') {
            errorBox.classList.remove('hidden');
            errorMessage.textContent = 'BlackRose browser bundle failed to load.';
            return;
        }
        const res = window.BlackRose.runBlackRose(files['main.blk'], {
            virtualFiles: { 'utils.blk': files['utils.blk'] },
            maxSteps: 100000,
        });
        renderRunResult(res);
    }

    function clearOutput() {
        outputLines.innerHTML = '';
        errorBox.classList.add('hidden');
        errorMessage.textContent = '';
        outputEmpty.style.display = 'flex';
        outputEmpty.querySelector('p').innerHTML = 'Hit <strong>Run Code</strong> or press <kbd>Ctrl + Enter</kbd> to run your BlackRose program in the browser.';
        badgeOutput.textContent = '0';
        badgeTokens.textContent = '0';
        tokensTbody.innerHTML = '';
        astViewer.textContent = '';
        runStatus.textContent = 'Ready';
        runStatus.className = 'status-pill status-pill--idle';
        [timeLex, timeParse, timeSemantic, timeExec, timeTotal].forEach(el => { el.textContent = '—'; });
    }

    function downloadActiveFile() {
        files[activeFile] = codeInput.value;
        const blob = new Blob([files[activeFile]], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = activeFile;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function openModal(id) {
        document.getElementById(id).classList.remove('hidden');
    }

    function closeModal(id) {
        document.getElementById(id).classList.add('hidden');
    }

    // Event Wiring
    codeInput.addEventListener('input', updateEditorView);
    codeInput.addEventListener('scroll', syncScroll);
    codeInput.addEventListener('click', updateCursorPosition);
    codeInput.addEventListener('keyup', updateCursorPosition);

    codeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            const start = codeInput.selectionStart;
            const end = codeInput.selectionEnd;
            codeInput.value = codeInput.value.slice(0, start) + '    ' + codeInput.value.slice(end);
            codeInput.selectionStart = codeInput.selectionEnd = start + 4;
            updateEditorView();
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            executeProgram();
        }
    });

    document.querySelectorAll('.file-tab').forEach(tab => {
        tab.addEventListener('click', () => switchFile(tab.dataset.file));
    });

    document.querySelectorAll('.inspector-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const target = tab.dataset.panel;
            document.querySelectorAll('.inspector-tab').forEach(t => {
                const active = t === tab;
                t.classList.toggle('active', active);
                t.setAttribute('aria-selected', String(active));
            });
            document.querySelectorAll('.inspector-panel').forEach(panel => {
                panel.classList.toggle('active', panel.id === `panel-${target}`);
            });
        });
    });

    presetSelect.addEventListener('change', () => {
        currentPresetKey = presetSelect.value;
        const preset = PRESETS[currentPresetKey];
        files['main.blk'] = preset.main;
        files['utils.blk'] = preset.utils;
        activeFile = 'main.blk';
        codeInput.value = files['main.blk'];
        renderFileTabs();
        updateEditorView();
        executeProgram();
    });

    btnRun.addEventListener('click', executeProgram);
    btnClear.addEventListener('click', clearOutput);
    btnReset.addEventListener('click', () => {
        const preset = PRESETS[currentPresetKey];
        files['main.blk'] = preset.main;
        files['utils.blk'] = preset.utils;
        codeInput.value = files[activeFile];
        updateEditorView();
        executeProgram();
    });

    btnDownloadBlk.addEventListener('click', downloadActiveFile);
    btnModalDownload.addEventListener('click', downloadActiveFile);
    btnReference.addEventListener('click', () => openModal('modal-reference'));
    btnCli.addEventListener('click', () => openModal('modal-cli'));

    btnCopyAst.addEventListener('click', async () => {
        if (!lastAst) return;
        try {
            await navigator.clipboard.writeText(JSON.stringify(lastAst, null, 2));
            btnCopyAst.textContent = 'Copied!';
            setTimeout(() => { btnCopyAst.textContent = 'Copy JSON'; }, 1400);
        } catch {
            // Clipboard fallback ignored
        }
    });

    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) {
                closeModal(backdrop.id);
            }
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeModal('modal-reference');
            closeModal('modal-cli');
        }
    });

    // Initialize default editor + run once on load
    codeInput.value = files['main.blk'];
    updateEditorView();
    executeProgram();
})();

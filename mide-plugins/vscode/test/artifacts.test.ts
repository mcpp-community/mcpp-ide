import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { contributedCommandIds } from "../src/commands/ids";

interface PackageManifest {
  version?: string;
  displayName?: string;
  description?: string;
  icon?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  repository?: { url?: string };
  homepage?: string;
  bugs?: { url?: string };
  engines?: { vscode?: string };
  extensionDependencies?: string[];
  activationEvents?: string[];
  capabilities?: { untrustedWorkspaces?: { supported?: string; description?: string; restrictedConfigurations?: string[] } };
  contributes?: {
    commands?: Array<{ command: string; title?: string; category?: string; icon?: string }>;
    menus?: { "editor/title"?: Array<{ command: string; group?: string; when?: string }>; "editor/context"?: Array<{ command: string; group?: string; when?: string }> };
    configuration?: { title?: string; properties?: Record<string, unknown> };
    configurationDefaults?: Record<string, unknown>;
    languages?: Array<{ id: string; aliases?: string[]; filenames?: string[]; configuration?: string }>;
    viewsContainers?: { activitybar?: Array<{ id: string; title?: string; icon?: string }> };
    views?: Record<
      string,
      Array<{
        id: string;
        name?: string;
        description?: string;
        when?: string;
        type?: string;
        visibility?: string;
        initialSize?: number;
      }>
    >;
    viewsWelcome?: Array<{ view: string; contents: string; when?: string }>;
    colors?: Array<{ id: string; description?: string }>;
    keybindings?: Array<{ command: string; key?: string; mac?: string; when?: string }>;
    grammars?: Array<{ language?: string; scopeName: string; injectTo?: string[]; path: string }>;
  };
}

const root = path.resolve(process.cwd());

test("declares mcpp-language-server as the C++ modules language service", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  // The version lives in three places; they must agree or a release tag is a lie.
  const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8")) as {
    version?: string;
    packages?: Record<string, { version?: string }>;
  };
  assert.match(manifest.version ?? "", /^\d+\.\d+\.\d+$/);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages?.[""]?.version, manifest.version);
  // User-visible strings live in the nls bundle; the manifest only names them.
  assert.equal(manifest.description, "%description%");
  assert.equal(manifest.displayName, "%displayName%");
  assert.equal(manifest.engines?.vscode, "^1.91.0");
  assert.deepEqual(manifest.extensionDependencies, ["sunrisepeak.mcpp-language-server"]);
  assert.ok(!manifest.extensionDependencies?.includes("llvm-vs-code-extensions.vscode-clangd"));
  // Since VS Code 1.74 every contributes.commands entry implies its own
  // onCommand activation, so only the file- and folder-based triggers remain.
  assert.deepEqual(manifest.activationEvents, [
    "workspaceContains:mcpp.toml",
    "onLanguage:mcpp-toml",
    // The `mcpp` launch configurations (1.1.0): resolved, and offered with no launch.json.
    "onDebugResolve:mcpp",
    "onDebugDynamicConfigurations:mcpp",
  ]);
  assert.equal(manifest.capabilities?.untrustedWorkspaces?.supported, "limited");
  assert.equal(manifest.capabilities?.untrustedWorkspaces?.description, "%untrustedWorkspaces.description%");
  // The `limited` promise says "no mcpp command runs" in an untrusted
  // workspace; a resource-scoped `mcpp.path` can only be kept out of the
  // workspace's reach by naming it here (external review P0, 2026-10-03).
  assert.deepEqual(manifest.capabilities?.untrustedWorkspaces?.restrictedConfigurations, [
    "mcpp.path",
    "mcpp.clangd.path",
  ]);
  // Same set, not necessarily the same order: the manifest's order is the
  // palette's presentation order, which `ids.ts` has no business dictating.
  assert.deepEqual(
    (manifest.contributes?.commands?.map((command) => command.command) ?? []).slice().sort(),
    contributedCommandIds().slice().sort(),
  );
  assert.deepEqual(
    manifest.contributes?.viewsContainers?.activitybar?.map((container) => container.id),
    ["mcpp"],
  );
  assert.deepEqual(
    manifest.contributes?.views?.mcpp?.map((view) => view.id),
    ["mcpp.project", "mcpp.library", "mcpp.cache"],
  );
  assert.deepEqual(
    manifest.contributes?.colors?.map((color) => color.id),
    ["mcpp.cacheOkForeground", "mcpp.cacheStaleForeground"],
  );
  assert.ok(manifest.contributes?.configuration?.properties?.["mcpp.path"]);
  assert.ok(manifest.contributes?.configuration?.properties?.["mcpp.tomlCompletion"]);
  assert.equal(manifest.contributes?.configuration?.title, "%mcpp.configuration.title%");
  for (const command of manifest.contributes?.commands ?? []) {
    assert.match(command.title ?? "", /^%command\.[^%]+\.title%$/, `command ${command.command} title must be an nls key`);
    assert.equal(command.category, "%category%");
  }
  // The language client connects the backend (mcpp.toml, build.mcpp); it is bundled into dist/vendor,
  // so the package carries no node_modules and the manifest names no runtime dependency.
  assert.equal(manifest.dependencies?.["vscode-languageclient"], undefined);
  assert.equal(manifest.devDependencies?.["vscode-languageclient"], "9.0.1");
  assert.match(manifest.scripts?.compile ?? "", /node tools\/bundle-languageclient\.mjs/);
  assert.deepEqual(manifest.contributes?.configurationDefaults?.["files.associations"], {
    "*.ccm": "cpp",
    "*.cppm": "cpp",
    "*.ixx": "cpp",
    "*.mpp": "cpp",
  });
});

test("一键向导只执行普通 build 并在之后刷新 C++ 模块语言服务", () => {
  const controller = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const source = readFileSync(path.join(root, "src/extension.ts"), "utf8");
  // Slice up to a marker that exists for its own sake, not as a test hook: the
  // wizard is the last function before `activate`.
  const start = source.indexOf("async function autoConfigureModulesWizard");
  const end = source.indexOf("export async function activate(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const wizard = source.slice(start, end);
  for (const expected of [
    "buildModuleSetupPlan",
    "moduleSetupConfirmation",
    "executeModuleSetup",
    'runProjectTask("build", { notify: false })',
    "refreshLanguageServerAfterBuild",
  ]) {
    assert.ok(wizard.includes(expected), `wizard missing ${expected}`);
  }
  assert.match(wizard, /modal:\s*true/);
  assert.doesNotMatch(wizard, /CLI_COMMANDS\.(installToolchain|selectDefaultToolchain)/);
  assert.doesNotMatch(wizard, /readToolchainInventory|runAutomaticModuleSetup|ensureClangd|loadProjectContext/);
  assert.doesNotMatch(controller, /runAutomaticModuleSetup|executeAutomaticModuleSetupCommand/);
});

test("the promised keybindings are contributed and scoped to a project", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  const bindings = manifest.contributes?.keybindings ?? [];
  // The set, not the order: the keys differ, so the order decides nothing (spec/commands.json
  // lists the commands by group).
  assert.deepEqual(
    bindings.map((binding) => binding.command).sort(),
    ["mcpp.build", "mcpp.cleanProjectArtifacts", "mcpp.run", "mcpp.showMenu", "mcpp.test"],
  );
  for (const binding of bindings) {
    assert.match(binding.key ?? "", /^ctrl\+alt\+[a-z]$/);
    assert.match(binding.mac ?? "", /^cmd\+alt\+[a-z]$/);
    assert.equal(binding.when, "mcpp.inProject");
  }
});

test("each view is gated by its own visibility setting", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  // The master switch comes first, in negated form: with `mcpp.views.enabled` off
  // every view is hidden and VS Code drops the container from the activity bar.
  assert.deepEqual(manifest.contributes?.views?.mcpp?.map((view) => view.when), [
    "!mcpp.sidebarHidden && mcpp.views.project",
    "!mcpp.sidebarHidden && mcpp.views.library",
    "!mcpp.sidebarHidden && mcpp.views.cache",
  ]);
  assert.deepEqual(manifest.contributes?.views?.mcpp?.map((view) => view.type), [
    undefined,
    "webview",
    "webview",
  ]);
  // The cache view starts folded, so the sidebar opens on the library list; the
  // two above it start open. `visibility` is the only way a view can say this —
  // VS Code keeps whatever the user does to the header afterwards.
  assert.deepEqual(manifest.contributes?.views?.mcpp?.map((view) => view.visibility), [
    undefined,
    undefined,
    "collapsed",
  ]);
  // `initialSize` becomes the view's split-view `weight`, and VS Code hands out
  // the container height in proportion to it — defaulting every view to 20
  // (`computeInitialSizes()`: `dimension.height * (weight || 20) / total`). Twice
  // the default is what makes the library take the bottom two thirds and leaves
  // the tree above it its third, which is the layout the sidebar is for.
  assert.deepEqual(manifest.contributes?.views?.mcpp?.map((view) => view.initialSize), [
    undefined,
    40,
    undefined,
  ]);
});

test("every webview view registers the provider that fills it", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  const webviews = (manifest.contributes?.views?.mcpp ?? []).filter((view) => view.type === "webview");
  assert.ok(webviews.length > 0, "this gate is pointless without a webview view");
  for (const view of webviews) {
    // The view id is declared once, in the module that owns the view (other
    // modules re-export the constant), and that module must also call
    // `registerWebviewViewProvider`. Without it VS Code never asks the view for
    // a document and every `refresh()` silently does nothing — which is exactly
    // the bug this test exists for: the library view declared its id, exported a
    // provider, wired its listeners, and never registered.
    const declaration = new RegExp(`export const \\w*_VIEW_ID = "${view.id}"`);
    const owners = sourceFiles().filter(([, text]) => declaration.test(text));
    assert.equal(owners.length, 1, `${view.id} must have exactly one declaring module, found ${owners.length}`);
    assert.ok(
      owners[0][1].includes("registerWebviewViewProvider("),
      `${owners[0][0]} declares ${view.id} but never calls registerWebviewViewProvider`,
    );
  }
});

test("the library view cannot reload itself in a loop", () => {
  const view = readFileSync(path.join(root, "src/library", "libraryView.ts"), "utf8");
  const html = readFileSync(path.join(root, "src/library", "libraryHtml.ts"), "utf8");
  // Assigning `webview.html` reloads the document. The library document used to
  // announce its own load with a `ready` message and the host answered it with a
  // repaint, so the view reloaded itself forever: flicker, rows that could not be
  // clicked, a pegged CPU. Both halves of that handshake are gone.
  assert.doesNotMatch(html, /post\(\{\s*type:\s*"ready"\s*\}\)/, "the document must not announce its own load");
  assert.doesNotMatch(view, /case "ready"/, "the host must not answer a load with a re-render");
  assert.doesNotMatch(html, /\| \{ type: "ready" \}/);
  // Two guards keep it shut: the render-only-on-change comparison, and a nonce
  // that is per *view* — a nonce per render would make every render a different
  // document, so the comparison could never say "unchanged". Both now live in
  // the shared WebviewDocument kit, so the gate holds the host to the kit
  // instead of to one implementation of it. Comments are stripped first: the
  // prose explains the rule with the very assignment it forbids.
  const viewCode = view.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.match(viewCode, /new WebviewDocument\(/, "the host must hold its document through the kit");
  assert.doesNotMatch(viewCode, /randomNonce\(\)/, "the host must not mint its own nonce");
  assert.doesNotMatch(viewCode, /webview\.html\s*=/, "the host must assign html only through the kit");
  // A freshly resolved view is a new, empty webview: the last document says
  // nothing about it, so it must be forgotten when the old view goes away.
  assert.match(view, /\.invalidate\(\);/);
});

test("every webview host holds its document through the kit", () => {
  // The nonce and the html assignment are the two halves of the reload-loop
  // accident (see the library gate above); since the kit extraction they are
  // owned once. Every host — library, cache, settings panel, detail page —
  // must go through `WebviewDocument`, and a nonce may be minted nowhere but
  // the kit.
  const hosts = [
    "src/library/libraryView.ts",
    "src/cache/cachePanel.ts",
    "src/config/panel.ts",
    "src/library/detailPanel.ts",
  ];
  for (const host of hosts) {
    const text = readFileSync(path.join(root, host), "utf8");
    // Comments are stripped: the prose explains the rules with the very code
    // it forbids.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.match(code, /new WebviewDocument\(/, `${host} must hold its document through the kit`);
    assert.doesNotMatch(code, /\.html\s*=/, `${host} must assign html only through the kit`);
  }
  const offenders: string[] = [];
  for (const [file, text] of sourceFiles()) {
    if (file === path.join("src", "webview", "document.ts")) {
      continue;
    }
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    if (/randomBytes/.test(code)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], "a webview nonce is minted outside src/webview/document.ts");
});

test("the one language client is the backend's, and it serves no C++ source", () => {
  // C++ is C++ Modules' (mcppls): a second client over C++ sources would answer every request
  // twice. The backend's client (src/ide/session.ts) reads mcpp.toml and build.mcpp alone.
  const offenders: string[] = [];
  for (const [file, text] of sourceFiles()) {
    if (file === path.join("src", "ide", "session.ts")) {
      continue;
    }
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    if (/vscode-languageclient|vendor\/languageclient/.test(code)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], "a language client is driven outside the session");
  const session = readFileSync(path.join(root, "src", "ide", "session.ts"), "utf8");
  const selector = /export const DOCUMENT_SELECTOR = \[([\s\S]*?)\];/.exec(session)?.[1] ?? "";
  assert.match(selector, /language: "mcpp-toml"/);
  for (const entry of selector.split("\n").filter((line) => line.includes('language: "cpp"'))) {
    assert.match(entry, /pattern: "\*\*\/build\.mcpp"/, `a C++ selector beyond build.mcpp: ${entry.trim()}`);
  }
});

test("the committed snapshots record a clone-independent commit", () => {
  // `git rev-parse --short` shortens to the shortest unique prefix *for that
  // clone*, so the same mcpp produced a 7-character hash in a fresh CI checkout
  // and 8 in a developer's — and the drift gate went red on an unchanged API.
  for (const file of ["../../spec/buildscript-api.json", "../../spec/toml-schema.json"]) {
    const snapshot = JSON.parse(readFileSync(path.join(root, file), "utf8")) as {
      sourceVersion?: string;
      sourceCommit?: string;
    };
    assert.match(snapshot.sourceVersion ?? "", /^\d{4}\.\d+\.\d+/, `${file}: no mcpp version`);
    assert.match(
      snapshot.sourceCommit ?? "",
      /^[0-9a-f]{40}$/,
      `${file}: the provenance hash must be full length, not an abbreviation`,
    );
  }
});

test("opening a link always produces an answer", () => {
  // The comment above `openExternal` quotes the old call, so comments are
  // stripped before the check — the point is the code, not the prose.
  const panel = readFileSync(path.join(root, "src", "library", "detailPanel.ts"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  // `void vscode.env.openExternal(…)` drops the boolean it resolves to, so a host
  // that cannot open a browser answered a click with nothing at all. The call is
  // awaited, both outcomes are posted to the page, and a failure leaves the URL
  // somewhere the reader can use it.
  assert.doesNotMatch(panel, /void vscode\.env\.openExternal/);
  assert.match(panel, /opened = await vscode\.env\.openExternal\(/);
  assert.match(panel, /type: "linkResult"/);
  assert.match(panel, /opened \? t\("Opened in your browser\."/);
  assert.match(panel, /vscode\.env\.clipboard\.writeText\(message\.url\)/);
  assert.match(panel, /copied \? t\("Could not open the browser\. Link copied to clipboard\."/);
  const html = readFileSync(path.join(root, "src", "library", "detailHtml.ts"), "utf8");
  assert.match(html, /detail-link-result/);
});

/** `src/**\/*.ts`, relative path and text, for the source-level gates. */
function sourceFiles(directory = path.join(root, "src")): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (entry.name.endsWith(".ts")) {
      out.push([path.relative(root, full), readFileSync(full, "utf8")]);
    }
  }
  return out;
}

test("shows editor title buttons only inside mcpp projects", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  // Both conditions matter: a project must be open, and the user must not have
  // turned the buttons off with `mcpp.task.editorTitleButtons`. 0.9.0's Run and Test as they were,
  // then Build and Debug (design 2026-10-30 part 2 §6.1).
  assert.deepEqual(manifest.contributes?.menus?.["editor/title"], [
    { command: "mcpp.editor.build", group: "navigation@0", when: "mcpp.inProject && mcpp.editorTitleButtons" },
    { command: "mcpp.run", group: "navigation@1", when: "mcpp.inProject && mcpp.editorTitleButtons" },
    { command: "mcpp.debug", group: "navigation@3", when: "mcpp.inProject && mcpp.editorTitleButtons" },
    { command: "mcpp.test", group: "navigation@2", when: "mcpp.inProject && mcpp.editorTitleButtons" },
  ]);
  // Run, Debug, Build and Test in the editor's context menu.
  assert.deepEqual((manifest.contributes?.menus?.["editor/context"] ?? []).map((entry) => entry.command),
                   ["mcpp.build", "mcpp.run", "mcpp.debug", "mcpp.test"]);

  const commands = manifest.contributes?.commands ?? [];
  assert.equal(commands.find((command) => command.command === "mcpp.run")?.icon, "$(play)");
  assert.equal(commands.find((command) => command.command === "mcpp.test")?.icon, "$(beaker)");
  assert.equal(commands.find((command) => command.command === "mcpp.editor.build")?.icon, "$(tools)");
  assert.ok(!commands.some((command) => command.command === "mcpp.inProject"));
  // D16: while the active editor is a target's entry, the editor title's Run menu runs and debugs it,
  // and the lenses above `main` carry the same icons.
  const menus = manifest.contributes?.menus as Record<string, Array<{ command: string; group?: string; when?: string }>> | undefined;
  assert.deepEqual(menus?.["editor/title/run"], [
    { command: "mcpp.runThisFile", group: "mcpp@1", when: "mcpp.activeEntry == program || mcpp.activeEntry == test" },
    { command: "mcpp.debugThisFile", group: "mcpp@2", when: "mcpp.activeEntryDebug" },
  ]);
  assert.equal(commands.find((command) => command.command === "mcpp.runThisFile")?.icon, "$(play)");
  assert.equal(commands.find((command) => command.command === "mcpp.debugThisFile")?.icon, "$(debug-alt)");
  const lens = readFileSync(path.join(root, "src", "ide", "codeLens.ts"), "utf8");
  assert.match(lens, /const run = `\$\(play\) \$\{t\("Run"\)\}`/);
  assert.match(lens, /const debug = `\$\(debug-alt\) \$\{t\("Debug"\)\}`/);
});

test("build.mcpp is a cpp document, not a language of its own", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  const associations = manifest.contributes?.configurationDefaults?.["files.associations"] as
    | Record<string, string>
    | undefined;
  // 0.6.0 claimed `build.mcpp` as `mcpp-build`. A filename match beats an
  // extension match in VS Code, so that hid the file from C++ Modules (which
  // selects `cpp`), and the build program got a text check instead of a compiler.
  const languages = manifest.contributes?.languages ?? [];
  assert.equal(languages.find((item) => item.id === "mcpp-build"), undefined);
  assert.deepEqual(languages.find((item) => item.id === "cpp"), { id: "cpp", filenames: ["build.mcpp"] });
  assert.equal(manifest.contributes?.grammars?.find((item) => item.language === "mcpp-build"), undefined);
  assert.equal(associations?.["build.mcpp"], undefined);
  assert.equal(associations?.["*.mcpp"], undefined);
  assert.ok(!existsSync(path.join(root, "syntaxes/mcpp-build.tmLanguage.json")));
  assert.ok(!existsSync(path.join(root, "syntaxes/mcpp-build-language-configuration.json")));
});

test("restoring other C++ services is offered only on a row that says it can be", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
    contributes?: { menus?: Record<string, Array<{ command: string; when?: string }>> };
  };
  const entries = manifest.contributes?.menus?.["view/item/context"] ?? [];
  const restore = entries.find((entry) => entry.command === "mcpp.languageServer.restoreConflicts");
  assert.ok(restore?.when?.includes("view == mcpp.project"));
  const pattern = /viewItem =~ \/(.*)\/$/.exec(restore?.when ?? "");
  assert.ok(pattern, "the menu matches the row's contextValue");
  const matches = new RegExp(pattern[1]);
  assert.ok(matches.test("mcppOtherCppFeaturesRestorable"));
  assert.ok(!matches.test("mcppOtherCppFeatures"));
});

test("ships TOML highlighting and its pairs for the exact mcpp.toml filename", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  const language = manifest.contributes?.languages?.find((item) => item.id === "mcpp-toml");
  assert.deepEqual(language, {
    id: "mcpp-toml",
    aliases: ["mcpp TOML", "mcpp.toml"],
    filenames: ["mcpp.toml"],
    configuration: "./syntaxes/mcpp-toml.language-configuration.json",
  });

  const grammar = manifest.contributes?.grammars?.find((item) => item.language === "mcpp-toml");
  assert.deepEqual(grammar, {
    language: "mcpp-toml",
    scopeName: "source.toml.mcpp",
    path: "./syntaxes/mcpp-toml.tmLanguage.json",
  });

  const grammarText = readFileSync(path.join(root, "syntaxes/mcpp-toml.tmLanguage.json"), "utf8");
  const grammarDocument = JSON.parse(grammarText) as {
    repository?: Record<string, { match?: string }>;
  };
  for (const key of ["comment", "table", "key", "string", "datetime", "number", "boolean", "punctuation"]) {
    assert.ok(grammarDocument.repository?.[key], `missing TOML grammar rule: ${key}`);
  }

  const tablePattern = new RegExp(grammarDocument.repository?.table.match ?? "");
  assert.match("[package]", tablePattern);
  assert.match("[[target.generated]]", tablePattern);

  const keyPattern = new RegExp(grammarDocument.repository?.key.match ?? "");
  assert.match('standard = "c++23"', keyPattern);
  assert.match('"quoted.key" = true', keyPattern);

  for (const scope of [
    "comment.line.number-sign.toml",
    "entity.name.section.toml",
    "variable.other.key.toml",
    "string.quoted.double.toml",
    "constant.numeric.toml",
    "constant.language.boolean.toml",
  ]) {
    assert.match(grammarText, new RegExp(scope.replaceAll(".", "\\.")));
  }
});

test("ships an injection grammar with module-specific scopes", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  const grammar = manifest.contributes?.grammars?.find((item) => item.scopeName === "source.cpp.mcpp-modules");
  assert.deepEqual(grammar, {
    scopeName: "source.cpp.mcpp-modules",
    injectTo: ["source.cpp"],
    path: "./syntaxes/mcpp-modules.tmLanguage.json",
  });

  const grammarText = readFileSync(path.join(root, "syntaxes/mcpp-modules.tmLanguage.json"), "utf8");
  const grammarDocument = JSON.parse(grammarText) as {
    injectionSelector?: string;
    repository?: Record<string, unknown>;
  };
  assert.equal(grammarDocument.injectionSelector, "L:source.cpp");
  for (const key of ["module-declaration", "import-declaration", "module-name"]) {
    assert.ok(grammarDocument.repository?.[key], `missing grammar rule: ${key}`);
  }
  const importRule = grammarDocument.repository?.["import-declaration"] as { match?: string };
  assert.ok(importRule.match?.includes("(?:\\.[A-Za-z_][A-Za-z0-9_]*)*"));
  assert.ok(importRule.match?.includes("(?:\\s*;)?"));
  assert.ok(!importRule.match?.includes("(?=;)"));

  const javascriptPattern = (importRule.match ?? "").replace(/^\(\?x\)/, "");
  const importPattern = new RegExp(javascriptPattern);
  assert.match("import xxx", importPattern);
  assert.match("export import foo.bar;", importPattern);

  const importRuleWithCaptures = importRule as {
    captures?: Record<string, { name?: string }>;
  };
  assert.equal(importRuleWithCaptures.captures?.["2"]?.name, "keyword.control.import.cpp");
  assert.match("import mcpp;", importPattern);
});

test("设置全局默认后先释放工具链锁再提供立即构建", () => {
  const source = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const start = source.indexOf("private async selectDefaultToolchainFromInventory");
  const end = source.indexOf("private async pickInstallSpec", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const method = source.slice(start, end);
  const unlock = method.indexOf("this.operations.finishGlobal(token)");
  const immediateBuild = method.indexOf("const buildChoice");
  assert.ok(unlock >= 0 && unlock < immediateBuild);
});

test("项目任务结束后先释放项目锁再刷新 C++ 模块语言服务", () => {
  const source = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const start = source.indexOf("public async runProjectTask");
  const end = source.indexOf("public async showToolchains", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const method = source.slice(start, end);
  const unlock = method.indexOf("this.operations.finishProject(project.root, token)");
  const refresh = method.indexOf("this.options.afterProjectTask(project, kind, completion)");
  assert.ok(unlock >= 0 && unlock < refresh);
});

test("安装流程把系统工具链和 target 兼容 spec 交给 mcpp 解析", () => {
  const source = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const start = source.indexOf("public async installToolchain");
  const end = source.indexOf("public async selectDefaultToolchain", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const method = source.slice(start, end);
  assert.doesNotMatch(
    method,
    /if \(isMsvcToolchainSpec\(spec\) \|\| toolchainSpecTargetHint\(spec\) !== undefined\)/,
  );
  assert.match(method, /toolchainInstallKind\(spec\)/);
});

test("泛化 triple 工具链由 mcpp 最终校验", () => {
  const source = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const start = source.indexOf("public async installToolchain");
  const end = source.indexOf("public async selectDefaultToolchain", start);
  const method = source.slice(start, end);

  assert.match(method, /may carry target semantics.*mcpp validates it in the end/s);
});

test("新建工程先校验目标路径再确认创建，成功后只打开不构建", () => {
  const source = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const start = source.indexOf("public async newProject");
  const end = source.indexOf("private guarded", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  // 控制流本身由 test/newProject.test.ts 对 runNewProjectFlow 的行为级测试覆盖；
  // 这里只验证控制器把 UI/进程依赖注入流程函数。
  const method = source.slice(start, end);
  assert.match(method, /validateNewProjectName/);
  assert.match(method, /runNewProjectFlow/);
  const flow = method.indexOf("runNewProjectFlow");
  const exists = method.indexOf("existsSync", flow);
  const confirm = method.indexOf("showWarningMessage", flow);
  const create = method.indexOf("runMcppCommand", flow);
  const open = method.indexOf('executeCommand("vscode.openFolder"', flow);
  assert.ok(exists >= 0 && exists < confirm);
  assert.ok(confirm >= 0 && confirm < create);
  assert.ok(create >= 0 && create < open);
});

test("新建工程契约是创建并打开，不自动构建", () => {
  const controller = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  const extension = readFileSync(path.join(root, "src/extension.ts"), "utf8");
  assert.doesNotMatch(controller, /globalState|PENDING_NEW_PROJECT/);
  assert.doesNotMatch(extension, /PENDING_NEW_PROJECT/);
});

test("声明 GitHub 仓库和扩展图标", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  assert.equal(manifest.icon, "media/logo.png");
  // From 1.0.0 the extension lives in mcpp-ide (mide-plugins/vscode), with the same identity.
  assert.equal(manifest.repository?.url, "https://github.com/mcpp-community/mcpp-ide.git");
  assert.equal(manifest.homepage, "https://github.com/mcpp-community/mcpp-ide/tree/main/mide-plugins/vscode#readme");
  assert.equal(manifest.bugs?.url, "https://github.com/mcpp-community/mcpp-ide/issues");

  const icon = readFileSync(path.join(root, manifest.icon));
  assert.deepEqual([...icon.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});

test("the activity bar gets the stencil, not the marketplace badge", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  const container = manifest.contributes?.viewsContainers?.activitybar?.[0];
  // VS Code masks a container icon with the theme's foreground colour
  // (`mask: url(icon)` at 24 px), so what is painted is the icon's *alpha
  // channel*. The official badge is an opaque rounded square with the wordmark
  // on it: as a stencil that is a solid block, which is what shipped. The
  // marketplace icon keeps the real logo; the activity bar gets its derived
  // stencil, and `npm run check:icon` proves the derivation is current.
  assert.equal(manifest.icon, "media/logo.png");
  assert.equal(container?.icon, "media/activity-bar.png");
  const stencil = readFileSync(path.join(root, "media", "activity-bar.png"));
  assert.deepEqual([...stencil.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  // Read from IHDR: 8-bit RGBA, and wider than tall, because the wordmark is.
  assert.equal(stencil.readUInt32BE(16), 96);
  assert.equal(stencil.readUInt32BE(20), 56);
});

test("the READMEs state the responsibility split, the boundary and the limits", () => {
  // The English README is the Marketplace listing; the Chinese one is its mirror.
  const readme = readFileSync(path.join(root, "README.md"), "utf8");
  const chinese = readFileSync(path.join(root, "README.zh-CN.md"), "utf8");

  for (const text of [readme, chinese]) {
    assert.match(text, /sunrisepeak\.mcpp-language-server/);
    assert.match(text, /darwin-x64/);
    assert.match(text, /mcpp\.path/);
  }
  assert.match(readme, /README\.zh-CN\.md/);
  assert.match(chinese, /README\.md/);

  // The claims that must not creep back in: this extension is not a language
  // client, does not read clangd settings, and does not claim LLVM-only support.
  for (const text of [readme, chinese]) {
    assert.doesNotMatch(text, /starts? (a|its own) (second )?LSP client/i);
    assert.doesNotMatch(text, /reads your `clangd\./);
  }
  assert.doesNotMatch(readme, /only LLVM/i);
});

test("嵌套工程提示不猜测它一定是 mcpp 工作区成员", () => {
  const source = readFileSync(path.join(root, "src/cli/controller.ts"), "utf8");
  assert.doesNotMatch(source, /isWorkspaceMember/);
  assert.doesNotMatch(source, /当前是工作区成员/);
});

test("the rename offer is only marked answered after the user answered it", () => {
  const source = readFileSync(path.join(root, "src/extension.ts"), "utf8");
  const body = /async function offerSettingRenames[\s\S]*?\n\}/.exec(source)?.[0] ?? "";
  assert.ok(body.length > 0, "offerSettingRenames must exist");
  assert.ok(
    body.indexOf("showInformationMessage") < body.indexOf('workspaceState.update("mcpp.renamesOffered", true)'),
    "the marker is written before the prompt again: a dismissed popup would strand the user's renamed settings forever (external review P2-9)",
  );
});

// The workflows are the repository's (mcpp-ide): the extension is mide-plugins/vscode of it.
const workflows = path.join(root, "..", "..", ".github", "workflows");

test("a release publishes the VSIX CI built, with its checksum", () => {
  const workflow = readFileSync(path.join(workflows, "release.yml"), "utf8");
  // A series release (vX.Y.0) and each editor plugin's patch tag (D15); vscode-vX.Y.Z publishes the VSIX alone.
  // The backend has no patch tag: the packages carry it, so a change of it is a series release.
  assert.match(workflow, /push:\s*\n\s+tags: \['v\*', 'vscode-v\*', 'clion-v\*', 'nvim-v\*'\]/);
  assert.doesNotMatch(workflow, /backend-v\*/);
  assert.match(workflow, /release-plan\.sh "\$GITHUB_REF_NAME"/);
  assert.match(workflow, /contents: write/);
  // The release publishes what CI on the commit built and tested, not a second build.
  assert.match(workflow, /uses: \.\/\.github\/workflows\/ci\.yml/);
  assert.match(workflow, /artifacts\/mcpp-vscode-vsix\/\*\.vsix/);
  assert.match(workflow, /sha256sum/);
  assert.match(workflow, /gh release create/);
});

test("the package job guards the published artefact against local leakage", () => {
  const workflow = readFileSync(path.join(workflows, "ci.yml"), "utf8");
  assert.match(workflow, /The VSIX stays small and free of local state/);
  const forbidden = /for forbidden in ([^;\n]+)/.exec(workflow)?.[1].trim().split(/\s+/) ?? [];
  for (const directory of [".dev-profile/", ".agents/", ".agnets/", "test/", "tools/", "src/", "node_modules/"]) {
    assert.ok(forbidden.includes(directory), `${directory} must be excluded from the VSIX`);
  }
  assert.match(workflow, /unzip -t/);
  // The backend the package carries: the bundle and every system's runner.
  assert.match(workflow, /extension\/backend\/mcpp-ide\.okb/);
  for (const system of ["linux-x86_64", "linux-aarch64", "macos-aarch64", "windows-x86_64"]) {
    assert.match(workflow, new RegExp(`extension/backend/okrun/${system}/okrun`));
  }
});

test("a release verifies separate Open VSX and JetBrains uploads", () => {
  const workflow = readFileSync(path.join(workflows, "release.yml"), "utf8");
  assert.doesNotMatch(workflow, /npx vsce publish/);
  // The registries are reusable workflows, each run alone for a release that exists.
  assert.match(workflow, /openvsx:\s*\n\s+needs: \[plan, release\]\s*\n\s+if: contains\(needs\.plan\.outputs\.components, 'vscode'\)/);
  assert.match(workflow, /uses: \.\/\.github\/workflows\/publish-openvsx\.yml/);
  assert.match(workflow, /jetbrains:\s*\n\s+needs: \[plan, release\]\s*\n\s+if: contains\(needs\.plan\.outputs\.components, 'clion'\)/);
  assert.match(workflow, /uses: \.\/\.github\/workflows\/publish-jetbrains\.yml/);
  // The registry tokens are secrets of the release environment, which the publishing jobs name; the caller
  // passes none (docs/branch-protection.md).
  assert.doesNotMatch(workflow, /secrets\.(JETBRAINS|OPENVSX)_TOKEN/);
  const openvsx = readFileSync(path.join(workflows, "publish-openvsx.yml"), "utf8");
  assert.match(openvsx, /npx ovsx publish "\$GITHUB_WORKSPACE\/\$vsix" --pat "\$OPENVSX_TOKEN"/);
  assert.doesNotMatch(openvsx, /npx vsce publish/);
  assert.match(openvsx, /environment: release/);
  // Open VSX is a required destination: a missing token fails the release.
  assert.match(openvsx, /OPENVSX_TOKEN: \$\{\{ secrets\.OPENVSX_TOKEN \}\}/);
  assert.match(openvsx, /if \[ -z "\$\{OPENVSX_TOKEN:-\}" \]; then[\s\S]*?exit 1/);
  assert.match(openvsx, /gh release download "\$TAG" -p 'mcpp-vscode-\*\.vsix' -p SHA256SUMS/);
  assert.match(openvsx, /sha256sum -c --ignore-missing SHA256SUMS/);
  assert.match(openvsx, /workflow_dispatch:[\s\S]*?workflow_call:/);
  const jetbrains = readFileSync(path.join(workflows, "publish-jetbrains.yml"), "utf8");
  assert.match(jetbrains, /environment: release/);
  assert.match(jetbrains, /JETBRAINS_TOKEN: \$\{\{ secrets\.JETBRAINS_TOKEN \}\}/);
  assert.match(jetbrains, /gh release download "\$TAG" -p "mcpp-clion-\$VERSION\.zip" -p SHA256SUMS/);
  assert.match(jetbrains, /sha256sum -c --ignore-missing SHA256SUMS/);
  assert.match(jetbrains, /--xml-id io\.github\.mcpp-community\.mcpp-clion/);
  assert.match(jetbrains, /--output published\/jetbrains-receipt\.json/);
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as PackageManifest;
  assert.ok(manifest.devDependencies?.ovsx, "ovsx must be a devDependency the release resolves offline");
});

test("a release from the web names the component, waits for the owner and creates the tag", () => {
  const workflow = readFileSync(path.join(workflows, "release-from-web.yml"), "utf8");
  assert.match(workflow, /options: \[series, vscode, clion, nvim\]/);
  assert.match(workflow, /release-plan\.sh "\$COMPONENT"/);
  assert.match(workflow, /github\.ref != 'refs\/heads\/main'/);
  // The tag is created by the owner's token, a secret of the release environment the job names.
  assert.match(workflow, /tag:[\s\S]*?environment: release/);
  assert.match(workflow, /RELEASE_TAG_TOKEN: \$\{\{ secrets\.RELEASE_TAG_TOKEN \}\}/);
  // release.yml starts from a tag only: a dispatch of it would take a branch name for a tag.
  assert.doesNotMatch(readFileSync(path.join(workflows, "release.yml"), "utf8"), /workflow_dispatch/);
});

test("the ci gate passes only the jobs that succeeded or were skipped", () => {
  const workflow = readFileSync(path.join(workflows, "ci.yml"), "utf8");
  // A job no runner took is `abandoned`, a word a list of bad results does not name (#24).
  assert.match(workflow, /all\(\.\[\]; \. == "success" or \. == "skipped"\)/);
  assert.match(workflow, /merge_group:/);
});

test("CI runs the gates, the package checks, the drift check and every e2e variant", () => {
  const workflow = readFileSync(path.join(workflows, "ci.yml"), "utf8");
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /push:\s*\n\s+branches: \[main\]/);
  assert.match(workflow, /concurrency:[\s\S]*cancel-in-progress: true/);
  assert.match(workflow, /node-version: \$\{\{ env.NODE_VERSION \}\}/);
  assert.match(workflow, /NODE_VERSION: 22/);
  // The unit gates, the Extension Host e2e and the isolated install all run on Linux, macOS and
  // Windows, where the spawn and path handling actually differ.
  const osMatrixes = workflow.match(/os: \[ubuntu-latest, macos-15, windows-latest\]/g) ?? [];
  assert.equal(osMatrixes.length, 3, "gates, the Extension Host e2e and the isolated install must run on three systems");
  for (const job of ["vscode-gates:", "vscode-drift:", "vscode:", "vscode-e2e:", "vscode-isolated-install:", "vscode-graph-browser:"]) {
    assert.match(workflow, new RegExp(`^  ${job}`, "m"), job);
  }
  assert.match(workflow, /npm ci/);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run test:parity/);
  assert.match(workflow, /npm run package/);
  assert.match(workflow, /xvfb-run -a npm run test:e2e:one/);
  // The manifest is spec/'s; the snapshots of mcpp are the backend's (spec/), read by its rules layer.
  assert.match(workflow, /mcpp-ide-dev -- gen vscode\n/);
  // The declared degraded mode runs in the Extension Host too (part 2 §8, F15).
  assert.match(workflow, /MCPP_E2E_NO_BACKEND: "1"/);
  assert.match(workflow, /npm run test:graphs-ui/);
  assert.match(workflow, /sunrisepeak.mcpp-language-server/);
  assert.match(workflow, /tools\/ci-vscode-cli\.mjs/);
  assert.doesNotMatch(workflow, /^\s+code --/m);
});

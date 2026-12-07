// KornolQuest repository checks. No dependencies, plain Node.js 18+.
// Run from the repository root: node tests/verify.mjs
// Exits non-zero and prints every failure it finds.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const failures = [];
const fail = msg => failures.push(msg);

// 1. update.json must list the sha256 of every desktop plugin file, and match.
const pluginDir = join(root, "kornolquest");
const manifestPath = join(pluginDir, "update.json");
if (!existsSync(manifestPath)) {
    fail("kornolquest/update.json is missing");
} else {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const listed = new Map(manifest.files.map(f => [f.path, f.sha256]));
    const walk = dir => readdirSync(dir).flatMap(name => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? walk(p) : [relative(pluginDir, p).split("\\").join("/")];
    });
    const onDisk = walk(pluginDir).filter(p => p !== "update.json" && p !== "gen_update_manifest.mjs");
    for (const path of onDisk) {
        if (!listed.has(path)) fail(`update.json does not list ${path} (regenerate it: node kornolquest/gen_update_manifest.mjs)`);
    }
    for (const [path, sha] of listed) {
        const file = join(pluginDir, path);
        if (!existsSync(file)) { fail(`update.json lists ${path} but the file is missing`); continue; }
        const actual = createHash("sha256").update(readFileSync(file)).digest("hex");
        if (actual !== sha) fail(`sha256 mismatch for kornolquest/${path} (regenerate update.json)`);
    }
    // 2. The version constant and the manifest version must agree.
    const versionTs = readFileSync(join(pluginDir, "utils", "version.ts"), "utf8");
    const m = versionTs.match(/KORNOLQUEST_VERSION\s*=\s*"([0-9]+\.[0-9]+\.[0-9]+)"/);
    if (!m) fail("could not find KORNOLQUEST_VERSION in kornolquest/utils/version.ts");
    else if (m[1] !== manifest.version) fail(`version mismatch: version.ts says ${m[1]}, update.json says ${manifest.version}`);
    else console.log(`desktop version consistent: ${manifest.version}, ${listed.size} files hashed`);
}

// 3. Mobile manifest and package versions must agree.
const mob = join(root, "kornolquest-mobile");
const mobManifest = JSON.parse(readFileSync(join(mob, "manifest.json"), "utf8"));
const mobPackage = JSON.parse(readFileSync(join(mob, "package.json"), "utf8"));
if (mobManifest.version !== mobPackage.version) fail(`mobile version mismatch: manifest ${mobManifest.version}, package ${mobPackage.version}`);
else console.log(`mobile version consistent: ${mobManifest.version}`);

// 4. No em dash or en dash in user facing docs.
for (const doc of ["README.md", "CONTRIBUTING.md", "AGENTS.md", "CHANGELOG.md"]) {
    const text = readFileSync(join(root, doc), "utf8");
    if (text.includes("—") || text.includes("–")) fail(`${doc} contains an em dash or en dash`);
}

if (failures.length) {
    console.error("\nFAILED:");
    for (const f of failures) console.error(`- ${f}`);
    process.exit(1);
}
console.log("All repository checks passed.");

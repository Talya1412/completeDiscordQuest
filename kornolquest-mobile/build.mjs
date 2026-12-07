/*
 * Questify Mobile build script.
 *
 * Adapted from the official Vendetta plugin template build.mjs
 * (github.com/vendetta-mod/plugin-template, master, build.mjs):
 * rollup + swc + esbuild, IIFE output, "@vendetta/*" imports are mapped to
 * the client-provided globals at runtime, and the built manifest gets a
 * sha256 "hash" of the bundle plus "main" rewritten to "index.js", which is
 * the format every Vendetta-lineage client (Vendetta, Bunny, Kettu, Revenge)
 * expects when a plugin is installed from a URL.
 */
import { readFile, writeFile, mkdir } from "fs/promises";
import { extname } from "path";
import { createHash } from "crypto";

import { rollup } from "rollup";
import esbuild from "rollup-plugin-esbuild";
import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import swc from "@swc/core";

const extensions = [".js", ".jsx", ".mjs", ".ts", ".tsx", ".cts", ".mts"];

/** @type import("rollup").InputPluginOption */
const plugins = [
    nodeResolve(),
    commonjs(),
    {
        name: "swc",
        async transform(code, id) {
            const ext = extname(id);
            if (!extensions.includes(ext)) return null;

            const ts = ext.includes("ts");
            const tsx = ts ? ext.endsWith("x") : undefined;
            const jsx = !ts ? ext.endsWith("x") : undefined;

            const result = await swc.transform(code, {
                filename: id,
                jsc: {
                    externalHelpers: true,
                    parser: {
                        syntax: ts ? "typescript" : "ecmascript",
                        tsx,
                        jsx,
                    },
                },
                env: {
                    targets: "defaults",
                    include: [
                        "transform-classes",
                        "transform-arrow-functions",
                    ],
                },
            });
            return result.code;
        },
    },
    esbuild({ minify: true }),
];

const manifest = JSON.parse(await readFile("./manifest.json", "utf8"));
await mkdir("./dist", { recursive: true });
const outPath = "./dist/index.js";

try {
    const bundle = await rollup({
        input: `./${manifest.main}`,
        onwarn: () => {},
        plugins,
    });

    await bundle.write({
        file: outPath,
        globals(id) {
            if (id.startsWith("@vendetta")) return id.substring(1).replace(/\//g, ".");
            const map = {
                react: "window.React",
            };

            return map[id] || null;
        },
        format: "iife",
        compact: true,
        exports: "named",
    });
    await bundle.close();

    const toHash = await readFile(outPath);
    manifest.hash = createHash("sha256").update(toHash).digest("hex");
    manifest.main = "index.js";
    await writeFile("./dist/manifest.json", JSON.stringify(manifest));

    console.log(`Successfully built ${manifest.name}!`);
} catch (e) {
    console.error("Failed to build plugin...", e);
    process.exit(1);
}

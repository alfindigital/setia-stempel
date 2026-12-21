import { existsSync, mkdirSync, writeFileSync } from "node:fs";
if (!existsSync("dist")) mkdirSync("dist");
if (!existsSync("dist/index.html")) writeFileSync("dist/index.html", "<!doctype html><title>SETIA</title>");

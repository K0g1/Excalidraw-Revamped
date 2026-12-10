/*
 * Compatibility entry point for the intentionally hermetic browser test.
 * The superseded host-document drop fixture tested an unsafe route which is no
 * longer present. The new Chromium harness drives the actual private importer
 * by native drag input, with early and late host capture/bubble listeners.
 * It mocks browser extension messaging and does not prove installed MV3.
 * The real worker/temporary on-disk writes are exercised by pdf-file-drop.test.cjs.
 */
"use strict";
const path=require("node:path"),cp=require("node:child_process");
const test=path.join(__dirname,"pdf-board-browser.py");
const exe=process.env.CHROME||process.env.REV_CHROMIUM||"/usr/bin/chromium";
const p=cp.spawnSync(process.env.PYTHON||"python3",["-u",test,"--browser",exe],{stdio:"inherit"});
if(p.error){console.error(p.error);process.exitCode=1;}else process.exitCode=p.status??1;

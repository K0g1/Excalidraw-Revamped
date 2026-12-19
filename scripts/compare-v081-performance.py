#!/usr/bin/env python3
"""Summarize completed same-runner installed v081-perf ABBA receipts, without
turning noisy headless timings into a renderer/perceptual performance claim."""
import argparse
import json
from pathlib import Path
from statistics import median


def summarize(folder):
    runs={k:[json.loads((folder/f"{k}-{n}"/"workflow.json").read_text()) for n in (1,2)] for k in ("baseline","candidate")}
    all_runs=[r for ls in runs.values() for r in ls]
    for k,ls in runs.items():
        for r in ls:
            if r.get("complete") is not True or not r.get("mode","").startswith("installed") or r["version"]!=r["installedVersion"]:
                raise ValueError(f"{k}: test incomplete or not installed")
        if len({r["sha256"] for r in ls})!=1:raise ValueError(f"{k}: different artifacts")
    original,candidate=(runs[k][0] for k in ("baseline","candidate"))
    if original["version"]!="0.8.0" or candidate["version"]!="0.8.1":raise ValueError("unexpected versions")
    if len({(r["browser"],r.get("headless", True)) for r in all_runs})!=1 or any(r["workload"]!=original["workload"] for r in all_runs):
        raise ValueError("cannot compare different browser versions, display modes or workloads")
    report={"versions":{"baseline":original["sha256"],"candidate":candidate["sha256"]},
            "browser":original["browser"],"headless":original.get("headless",True),"note":"Two fresh profiles per build on the same runner (ABBA). Values are per-run medians for repeated batches, then median across runs. Deltas describe these samples, not a significance test. PSS is process-group memory; V8/DOM are primary-target; intervals are rAF timing on this test runner. GPU process CPU is not hardware GPU utilization.",
            "resource":{},"timings":{}}
    def compare(fn):
        a={k:[fn(r) for r in ls] for k,ls in runs.items()}
        if any(v is None for ls in a.values() for v in ls):return None
        b,c=[median(a[k]) for k in ("baseline","candidate")]
        return {**{k:[round(x,3) for x in ls] for k,ls in a.items()},
                "baselineMedian":round(b,3),"candidateMedian":round(c,3),
                "delta":round(c-b,3),"changePct":round((c/b-1)*100,1) if b else None}
    def resource(name,fn):
        v=compare(fn)
        if v is not None:report["resource"][name]=v
    for item in ("documents","nodes","jsEventListeners"):
        resource(item+"PostGc",lambda r:r["post_gc"]["batch2"]["dom"][item])
        resource(item+"GrowthFromFirstToSecondBatch",lambda r:r["post_gc"]["batch2"]["dom"][item]-r["post_gc"]["batch1"]["dom"][item])
    resource("v8UsedPostGcMiB",lambda r:r["post_gc"]["batch2"]["heap"]["usedSize"]/1048576)
    resource("v8UsedGrowthBatch1To2MiB",lambda r:(r["post_gc"]["batch2"]["heap"]["usedSize"]-r["post_gc"]["batch1"]["heap"]["usedSize"])/1048576)
    def pss(r):
        groups=r["post_gc"]["batch2"]["processes"]
        if groups and all(g.get("pss_kib") is not None and g.get("pssProcessCount")==g["n"] for g in groups.values()):
            return sum(g["pss_kib"] for g in groups.values())/1024
    resource("wholeTestBrowserPssMiB",pss)
    for f in ("median","p95","p99","over25ms","over50point5ms"):
        resource("panIntervals_"+f,lambda r:r["pan_frame_ms"][f])
    for label,ops in [("tabs",["tabPairs1","tabPairs2"]),("settings",["settingsCycles1","settingsCycles2"]),
                      ("zen",["zenCycles1","zenCycles2"]),("pan",["pan"]),("idle",["idle2s"])]:
        metrics={}
        def add(name,fn):
            def per_run(r):
                vals=[fn(r["operations"][n]) for n in ops]
                if all(v is not None for v in vals):return median(vals)
            m=compare(per_run)
            if m is not None:metrics[name]=m
        add("elapsed_s",lambda o:o["elapsed_s"])
        for f in ("TaskDuration","ScriptDuration","LayoutDuration","LayoutCount","RecalcStyleCount"):
            add(f,lambda o:o["renderer_cdp_delta"].get(f))
        add("longTaskCount",lambda o:len(o["long_tasks_ms"]))
        add("longTaskMaxMs",lambda o:max(o["long_tasks_ms"],default=0))
        for t in ("browser","renderer","GPU"):
            add(t+"ProcessCpuSeconds",lambda o:o["process_cpu_delta_s"].get(t))
        report["timings"][label]=metrics
    return report


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("folder",type=Path)
    print(json.dumps(summarize(p.parse_args().folder),indent=2))

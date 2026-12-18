"""国の位置から歩ける道路の総延長を、平地仮定と現行設定で比較する。"""
from pathlib import Path
from importlib.util import module_from_spec, spec_from_file_location
import argparse, csv, gc, json, math, statistics, time


parser = argparse.ArgumentParser()
parser.add_argument("map", type=Path)
parser.add_argument("out", type=Path)
args = parser.parse_args()
out=args.out.resolve()
out.mkdir(parents=True, exist_ok=False)
root = args.map.resolve()
spec = spec_from_file_location("walk", root/"scripts/bake-walking.py")
w = module_from_spec(spec)
spec.loader.exec_module(w)
start = time.monotonic()
budget = 1000.0


def measure(g, snap, adj, inc):
    """reproduce-akiyoshidai.py と同じ道路区間の切り方で、経緯度の丸め前に合算。"""
    si, t, _, gap = snap
    d, reached = w._dijkstra(g, snap, budget, adj)
    pairs = {si}
    for k in reached:
        pairs.update(inc[k])
    lengths = []
    for i in sorted(pairs):
        e = g["edges"][i]
        le = w._l_eff(e)
        if le <= 0:
            continue
        pieces = w.clip_edge(d[e[w.A]], d[e[w.B]], le, e[w.FWD], e[w.BWD],
                             budget, snap=(t, gap) if i == si else None)
        lengths.extend((hi-lo)*e[w.LEN] for lo, hi, _, _ in pieces)
    return math.fsum(lengths)


def progress(label):
    print(round(time.monotonic()-start, 1), label, flush=True)


def run(label, g, snaps, inc):
    adj = w.build_adjacency(g)
    totals = {}
    for i, (sid, snap) in enumerate(snaps.items()):
        if i % 500 == 0:
            progress(f"{label} {i}/{len(snaps)}")
        totals[sid] = measure(g, snap, adj, inc)
    return totals


progress("start")
g, stops, _, _ = w.prepare_graph(root)
origins = {s["id"]: s for s in stops["features"]}
assert len(origins) == len(stops["features"]) == 3946
boundary = {p.stem for p in (root/"src/data/boundary-walk").glob("*.json")}
assert len(boundary) == 20 and boundary <= origins.keys()
grid = w.GridIndex(g)
snaps = {k: w.nearest_edge(g, *s["geometry"]["coordinates"], 30.0, grid) for k, s in origins.items()}
del grid
snaps = {k: v for k, v in snaps.items() if v is not None}
assert not (snaps.keys() & boundary)
progress(f"connected {len(snaps)}, boundary {len(boundary)}")
inc = w.build_incidence(g)
assert all(e[w.GRADE] == 0 for e in g["edges"])
flat = run("flat", g, snaps, inc)
gc.collect()
w.apply_grades(g, w.ElevationTable(root/"raw_data/elevations.json", g))
standard = run("standard", g, snaps, inc)
sid = "131.30604_34.23444"
assert (round(flat[sid], 2), round(standard[sid], 2)) == (12817.08, 8585.92)
assert all(0 <= standard[k] <= x + 1e-6 for k, x in flat.items())
rates = {k: 100 * (1 - standard[k]/x) for k, x in flat.items() if x > 0}
progress(f"eligible {len(rates)}")
with (out/"stops.csv").open("x", encoding="utf-8-sig", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["国の位置ID", "バス停名", "区分", "平地仮定の道の総延長m", "勾配反映後の道の総延長m", "減少率％"])
    for k, s in origins.items():
        data = [k, s["properties"]["name"]]
        if k in rates:
            writer.writerow(data + ["比較対象", f"{flat[k]:.2f}", f"{standard[k]:.2f}", f"{rates[k]:.6f}"])
        else:
            category = "別管理の補完道路" if k in boundary else "道に未接続" if k not in snaps else "平地仮定で0m"
            writer.writerow(data + [category, "", "", ""])
v = list(rates.values())
q = statistics.quantiles(v, n=100, method="inclusive")
summary = dict(total=len(origins), compared=len(v), separate=len(boundary),
               disconnected=len(origins)-len(snaps)-len(boundary), zero=len(snaps)-len(v),
               min=min(v), max=max(v), mean=statistics.mean(v), median=statistics.median(v),
               percentiles={p: q[p-1] for p in (10, 25, 50, 75, 90, 95)},
               ge={p: sum(x>=p for x in v) for p in (5,10,15,20,25,30,40,50)},
               unchanged=sum(abs(x)<1e-8 for x in v), akiyoshidai=rates[sid],
               akiyoshidai_or_higher=sum(x >= rates[sid] for x in v))
print(summary, flush=True)
with (out/"summary.json").open("x", encoding="utf-8") as f:
    json.dump(summary, f, ensure_ascii=False, indent=2)

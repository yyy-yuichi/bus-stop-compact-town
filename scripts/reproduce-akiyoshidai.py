"""秋吉台の比較を再現。地図の計算式・設定・配信データは書き換えない。"""
from pathlib import Path
from importlib.util import spec_from_file_location, module_from_spec
import argparse, json, math, sys
root=Path(__file__).resolve().parents[1]
spec=spec_from_file_location("walk",root/"scripts/bake-walking.py")
w=module_from_spec(spec)
spec.loader.exec_module(w)
parser=argparse.ArgumentParser()
parser.add_argument("output",type=Path,help="比較結果の保存先（新規フォルダー）")
parser.add_argument("--inventory", action="store_true",help="県内の国の資料の標準徒歩圏も検算用に出力")
a=parser.parse_args()
a.output.mkdir(parents=True,exist_ok=False)
def write(path,obj):
    with path.open("x",encoding="utf8") as f:
        json.dump(obj,f,separators=(",",":"),ensure_ascii=False)
def bake(s,adj,limit=1000.0):
    return w.bake_stop(g,s["id"],s["properties"]["name"],s["geometry"]["coordinates"],limit,grid,adjacency=adj,incidence=inc)
def describe(s,adj,tag,limit):
    # 経緯度を丸める前の区間長を集計する。歩行範囲の判定には既存関数をそのまま使う。
    feature=bake(s,adj,limit)
    snap=w.nearest_edge(g,*s["geometry"]["coordinates"],30.0,grid)
    si,t,pt,gap=snap
    d,reached=w._dijkstra(g,snap,limit,adj)
    pairs={si}
    for k in reached: pairs.update(inc[k])
    lengths=[]
    for i in sorted(pairs):
        e=g["edges"][i]
        if w._l_eff(e)<=0: continue
        pieces=w.clip_edge(d[e[w.A]],d[e[w.B]],w._l_eff(e),e[w.FWD],e[w.BWD],limit,
                           snap=(t,gap) if i==si else None)
        lengths.extend((hi-lo)*e[w.LEN] for lo,hi,_,_ in pieces)
    assert len(lengths)==len(feature["seg"])
    write(a.output/(tag+".json"),feature)
    return {"count":len(lengths),"m":round(math.fsum(lengths),2),
            "m_after_rounding":round(math.fsum(w.meters(x[:2],x[2:4]) for x in feature["seg"]),2),"budget_m":limit}
g,stops,_,_=w.prepare_graph(root)
allstops=stops["features"]
s=next(f for f in allstops if f["id"]=="131.30604_34.23444")
assert "秋吉台" in s["properties"]["names"]
grid=w.GridIndex(g)
inc=w.build_incidence(g)
assert all(e[w.GRADE]==0 for e in g["edges"])
summary={"id":s["id"],"flat":describe(s,w.build_adjacency(g),"flat",1000)}
w.apply_grades(g,w.ElevationTable(root/"raw_data/elevations.json",g))
adj=w.build_adjacency(g)
summary["standard"]=describe(s,adj,"standard",1000)
summary["threeKmh"]=describe(s,adj,"threeKmh",750)
write(a.output/"summary.json",summary)
print(summary,flush=True)
if a.inventory:
    directory=a.output/"roads"
    directory.mkdir()
    made=0
    for row in allstops:
        fc=bake(row,adj)
        if fc is not None:
            write(directory/w.stop_filename(row["id"]),fc)
            made+=1
    print("standard roads",made)

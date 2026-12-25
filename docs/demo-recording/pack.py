"""Turns the screencast frames into one 30 fps video per page (S, R, P, C, X), keeping real timing.
Writes out/videos/<tag>.mp4 and out/videos/index.json with each video's start time (unix seconds)."""
import json, os, subprocess, collections
OUT = os.environ.get("OUT", "out")
os.makedirs(f"{OUT}/videos", exist_ok=True)
by = collections.defaultdict(list)
for f in os.listdir(f"{OUT}/frames"):
    tag, t, _ = f[:-4].split("_")
    by[tag].append((float(t), f))
index = {}
for tag, fr in by.items():
    fr.sort()
    lst = f"{OUT}/videos/{tag}.txt"
    with open(lst, "w") as h:
        for i, (t, f) in enumerate(fr):
            d = (fr[i + 1][0] - t) if i + 1 < len(fr) else 1.0
            h.write(f"file '../frames/{f}'\nduration {max(d, 0.001):.4f}\n")
        h.write(f"file '../frames/{fr[-1][1]}'\n")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", f"{OUT}/videos/{tag}.mp4"], check=True)
    index[tag] = {"start": fr[0][0], "end": fr[-1][0], "frames": len(fr)}
json.dump(index, open(f"{OUT}/videos/index.json", "w"), indent=1)
print(index)

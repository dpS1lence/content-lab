"""The Video Lab's vision tools for Windows and Linux (and Macs without Xcode's tools).
On a Mac the Swift versions next to this file (Apple Vision) are used instead; the output is the same.

Run through uv, which brings the Python and the packages (scripts/lib/analyze.ts does this):
  face   <video> <hopMs> <models-dir>   MediaPipe Face Landmarker. Prints
         {"hopMs":200,"samples":[[x,y,w,h,eyeRatio] | null, ...]}: the largest face, normalized, origin
         top-left; eyeRatio = mean eye height/width (open ≈ 0.25+, closed < 0.1), like face.swift.
  cutout <in.png> <out.png>             rembg (isnet-general-use): background made transparent, cropped to
         the subject with a 4 % margin each side, like cutout.swift.
  people <frames-dir> <masks-dir>       rembg (u2net_human_seg): a grayscale mask per PNG frame, white =
         people, like people.swift.
Models download once on first use (MediaPipe's ~4 MB into <models-dir>, rembg's ~170 MB into ~/.u2net).
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request


def face(video, hop_ms, models):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    model = os.path.join(models, "face_landmarker.task")
    if not os.path.exists(model):
        os.makedirs(models, exist_ok=True)
        url = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
        urllib.request.urlretrieve(url, model + ".part")
        os.replace(model + ".part", model)
    hop = int(hop_ms)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video], capture_output=True, text=True, check=True).stdout.strip() or 0)
    n = int(dur * 1000 / hop) + 1
    tmp = tempfile.mkdtemp(prefix="labs-face-")
    try:
        # One upright frame per hop (ffmpeg applies the phone's rotation), at most 720 px on the long side.
        subprocess.run(
            ["ffmpeg", "-v", "error", "-i", video, "-an", "-vf", f"fps=1000/{hop},scale='if(gt(iw,ih),720,-2)':'if(gt(iw,ih),-2,720)'", "-q:v", "3", os.path.join(tmp, "%06d.jpg")],
            check=True,
        )
        opts = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model), num_faces=4, running_mode=vision.RunningMode.IMAGE)
        samples = []
        with vision.FaceLandmarker.create_from_options(opts) as lm:
            frames = sorted(f for f in os.listdir(tmp) if f.endswith(".jpg"))
            for name in frames[:n]:
                image = mp.Image.create_from_file(os.path.join(tmp, name))
                res = lm.detect(image)
                best = None
                for pts in res.face_landmarks or []:
                    xs = [p.x for p in pts]
                    ys = [p.y for p in pts]
                    x0, x1, y0, y1 = max(0.0, min(xs)), min(1.0, max(xs)), max(0.0, min(ys)), min(1.0, max(ys))
                    area = (x1 - x0) * (y1 - y0)
                    if best is None or area > best[0]:
                        best = (area, x0, y0, x1 - x0, y1 - y0, pts)
                if not best:
                    samples.append(None)
                    continue
                _, x, y, w, h, pts = best
                # Square in pixels, like Apple Vision's face box (the mesh alone is narrower: no ears).
                side = max(w * image.width, h * image.height)
                cx, cy = x + w / 2, y + h / 2
                w, h = side / image.width, side / image.height
                x, y = cx - w / 2, cy - h / 2

                def ratio(top, bottom, a, b):
                    width = abs(pts[a].x - pts[b].x)
                    return abs(pts[top].y - pts[bottom].y) / width if width > 0 else None

                rs = [r for r in (ratio(159, 145, 33, 133), ratio(386, 374, 362, 263)) if r is not None]
                eye = sum(rs) / len(rs) if rs else -1
                samples.append([round(x, 4), round(y, 4), round(w, 4), round(h, 4), round(eye, 3)])
        # ffmpeg may stop one frame short of the last hop: repeat the last frame rather than lose the face.
        if samples and len(samples) == n - 1:
            samples.append(samples[-1])
        samples += [None] * (n - len(samples))
        print(json.dumps({"hopMs": hop, "samples": samples}, separators=(",", ":")))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def cutout(src, out):
    from PIL import Image
    from rembg import new_session, remove

    img = remove(Image.open(src).convert("RGBA"), session=new_session("isnet-general-use"))
    alpha = img.getchannel("A").point(lambda v: 255 if v > 24 else 0)
    box = alpha.getbbox()
    if not box:
        print("no subject found", file=sys.stderr)
        sys.exit(3)
    x0, y0, x1, y1 = box
    side = max(x1 - x0, y1 - y0) * 1.08
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    l, t = int(round(cx - side / 2)), int(round(cy - side / 2))
    s = int(round(side))
    canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    canvas.paste(img.crop((max(0, l), max(0, t), min(img.width, l + s), min(img.height, t + s))), (max(0, -l), max(0, -t)))
    canvas.save(out)


def people(src_dir, out_dir):
    from PIL import Image
    from rembg import new_session, remove

    os.makedirs(out_dir, exist_ok=True)
    session = new_session("u2net_human_seg")
    files = sorted(f for f in os.listdir(src_dir) if f.endswith(".png"))
    done = 0
    for name in files:
        try:
            img = Image.open(os.path.join(src_dir, name)).convert("RGB")
            remove(img, session=session, only_mask=True).convert("L").resize(img.size).save(os.path.join(out_dir, name))
            done += 1
        except Exception as e:  # one bad frame shouldn't stop the rest
            print(f"{name}: {e}", file=sys.stderr)
    print(f"{done}/{len(files)} masks")


if __name__ == "__main__":
    cmd, *rest = sys.argv[1:] or [""]
    if cmd == "face" and len(rest) >= 3:
        face(*rest[:3])
    elif cmd == "cutout" and len(rest) >= 2:
        cutout(*rest[:2])
    elif cmd == "people" and len(rest) >= 2:
        people(*rest[:2])
    else:
        print(__doc__, file=sys.stderr)
        sys.exit(2)

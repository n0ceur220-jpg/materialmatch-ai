"""Turn downloaded Lottie animations into Bricky's animations for the website.

Usage (from the project folder):
    .venv\\Scripts\\python tools\\prepare_cat_animations.py dance  "C:\\...\\maracas cat.json"
    .venv\\Scripts\\python tools\\prepare_cat_animations.py sleep  "C:\\...\\Sleeping Cat Breathing Loop.json"
    .venv\\Scripts\\python tools\\prepare_cat_animations.py loader "C:\\...\\Cat  loader.json"

Writes static/anim/cat-<kind>.json. For each file it:
1. Bakes simple After Effects expressions. The site uses the small "lottie_light"
   player, which can't run expressions; in the maracas file they only make one
   maracas layer copy another, so the copied values are written in directly.
2. Removes parts nothing uses (unused precomps).
3. Recolours it (COLOURS below - delete an entry to keep that original colour).
4. Rounds numbers to 3 decimals and drops data only expressions need (smaller file).
"""
import copy
import json
import re
import sys
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "static" / "anim"

# original colour -> new colour, per animation. Empty = keep the original colours.
# Everything is mapped to Bricky's greys (fur #8e9299, belly #a9adb3, pink #e9a3ad)
# and the site's yellow (#f5c518), keeping each file's light/shadow steps.
COLOURS = {
    "dance": {
        # cream fur (lit side -> shadow side)
        "#e5dec1": "#979ba2", "#e6dec1": "#979ba2", "#dfd9c1": "#8e9299",
        "#dbd5ba": "#898d94", "#d5c192": "#898d94", "#cec9b3": "#7c8087", "#ceba8e": "#7c8087",
        # brown lines: nails/leg outlines/maracas handles, then eyes and mouth
        "#918364": "#5c6067", "#70654f": "#4a4e55", "#70654d": "#2f3237",
        "#eab7ce": "#e9a3ad",                      # inside of the mouth
        # blue music notes and maracas -> yellow
        "#4d91ee": "#f5c518", "#4485c6": "#d6a511", "#4da9ee": "#ffd23f", "#4dc7ee": "#ffe07a",
        "#5d98ea": "#f7c92a", "#5d99ea": "#f7c92a", "#cce3ff": "#fff2c2", "#b3c8dd": "#eadba4",
    },
    "sleep": {
        "#fcf2ed": "#aeb1b7",                      # white belly -> light grey
        "#d1c7c2": "#92969d",                      # belly shading
        "#8c7361": "#868a91",                      # brown patches and tail -> Bricky grey
        "#544f4d": "#6c7077",                      # dark head patch and ear
        "#dba682": "#e9a3ad", "#db8a66": "#d9848f",  # orange paw pads / inner ear -> pink
    },
    "loader": {
        "#e8e7e1": "#b4b7bd",                      # fur -> light grey (dark outlines stay)
        "#f4f4f4": "#c2c5ca",
    },
}

# After Effects property names in expressions -> keys in the Lottie JSON
PROP = {"position": "p", "anchorPoint": "a", "scale": "s", "rotation": "r", "opacity": "o",
        "skew": "sk", "skewAxis": "sa", "path": "ks"}
EXPR = re.compile(
    r"^var \$bm_rt;\s*\$bm_rt = comp\('[^']+'\)\.layer\('([^']+)'\)"
    r"((?:\.content\('[^']+'\))*)\.(transform\.)?(\w+);?\s*$", re.S)


def by_name(items, name):
    for item in items:
        if item.get("nm") == name:
            return item
    raise KeyError(f"no item named {name!r}")


def linked_value(layer, contents, is_transform, prop):
    """The property an expression points at, e.g. layer('X').content('Group 1').transform.position."""
    if not contents:
        return layer["ks"][PROP[prop]]
    items, node = layer["shapes"], None
    for name in contents:
        node = by_name(items, name)
        items = node.get("it", [])
    if is_transform:  # a group's transform is the "tr" item inside it
        node = next(item for item in node["it"] if item.get("ty") == "tr")
    return node[PROP[prop]]


def bake_expressions(data):
    layers = {layer["nm"]: layer for layer in data["layers"]}
    count = 0

    def walk(node):
        nonlocal count
        if isinstance(node, dict):
            for key, value in list(node.items()):
                if isinstance(value, dict) and isinstance(value.get("x"), str):
                    match = EXPR.match(value["x"].strip())
                    if not match:
                        sys.exit(f"Unsupported expression, can't bake it:\n{value['x']}")
                    layer_name, chain, is_transform, prop = match.groups()
                    contents = re.findall(r"content\('([^']+)'\)", chain)
                    baked = copy.deepcopy(linked_value(layers[layer_name], contents, bool(is_transform), prop))
                    baked.pop("x", None)
                    node[key] = baked
                    count += 1
                else:
                    walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)
    return count


def drop_unused_assets(data):
    used = set()

    def collect(layers):
        for layer in layers:
            if "refId" in layer:
                used.add(layer["refId"])
    collect(data["layers"])
    for asset in data.get("assets", []):  # precomps inside used precomps
        if asset.get("id") in used and "layers" in asset:
            collect(asset["layers"])
    before = len(data.get("assets", []))
    data["assets"] = [a for a in data.get("assets", []) if a.get("id") in used]
    return before - len(data["assets"])


def to_rgb(hex_colour):
    h = hex_colour.lstrip("#")
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def recolour(data, colours):
    """Swap fill/stroke colours listed in `colours` (matched to the nearest 1/255),
    including colours that change over time (keyframes)."""
    table = {tuple(round(c * 255) for c in to_rgb(old)): to_rgb(new) for old, new in colours.items()}
    count = 0

    def swap(rgba):
        nonlocal count
        new = table.get(tuple(round(c * 255) for c in rgba[:3]))
        if not new:
            return rgba
        count += 1
        return new + list(rgba[3:])

    def walk(node):
        if isinstance(node, dict):
            colour = node.get("c") if node.get("ty") in ("fl", "st") else None
            if isinstance(colour, dict) and colour.get("a") == 0:
                colour["k"] = swap(colour["k"])
            elif isinstance(colour, dict) and colour.get("a") == 1:
                for keyframe in colour["k"]:
                    for key in ("s", "e"):
                        if key in keyframe:
                            keyframe[key] = swap(keyframe[key])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)
    return count


def slim(node):
    """Round numbers to 3 decimals; drop "mn"/"ix" (only used by expressions)."""
    if isinstance(node, float):
        r = round(node, 3)
        return int(r) if r == int(r) else r
    if isinstance(node, list):
        return [slim(v) for v in node]
    if isinstance(node, dict):
        return {k: slim(v) for k, v in node.items() if k not in ("mn", "ix")}
    return node


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in COLOURS:
        sys.exit(__doc__)
    kind, source = sys.argv[1], sys.argv[2]
    with open(source, encoding="utf-8") as f:
        data = json.load(f)
    baked = bake_expressions(data)
    dropped = drop_unused_assets(data)
    recoloured = recolour(data, COLOURS[kind])
    data = slim(data)
    OUT_DIR.mkdir(exist_ok=True)
    out = OUT_DIR / f"cat-{kind}.json"
    out.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"{kind}: baked {baked} expressions, dropped {dropped} unused precomps, "
          f"recoloured {recoloured} fills/strokes -> {out.name} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

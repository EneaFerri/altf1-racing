"""Builds the car and writes it for the Mac app (README.md). Run with Blender:

Blender -b --factory-startup --python 01_tools/carModel/build.py
"""

import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import body  # noqa: E402
import driver  # noqa: E402
import sculpt  # noqa: E402

OUT = os.path.join(HERE, "..", "..", "04_macos", "AltF1", "Render", "Car", "car.mesh")

if __name__ == "__main__":
    for made in list(bpy.data.objects):
        bpy.data.objects.remove(made, do_unlink=True)
    start = time.time()
    parts = {**body.car(), **driver.helmet()}
    size = sculpt.write(OUT, parts)
    for name, part in sorted(parts.items()):
        print(f"{name:20} {len(part.points):6} points {len(part.indices):6} triangles")
    print(f"{2 * sum(len(p.indices) for p in parts.values())} triangles for the whole car, {size / 1e6:.2f} MB, {time.time() - start:.0f} s")

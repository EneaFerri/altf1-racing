# The car's model (Blender)

Builds the Mac's 2026 car after the Ferrari SF-26 ([macos.md](../../01_docs/macos.md#car)) and writes
`04_macos/AltF1/Render/Car/car.mesh`, which `CarModel.swift` reads. Needs Blender 5.3 or later, nothing else;
about ten seconds; run from the repo root:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python 01_tools/carModel/build.py
```

| File          | Role                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------ |
| `body.py`     | Every part of the bodywork, its right half, with the measured numbers                            |
| `driver.py`   | The driver's helmet                                                                              |
| `shapes.py`   | The basic shapes as plain arrays: lofts, sweeps, aerofoils, panels                               |
| `sculpt.py`   | What Blender does: solids joined with fillets and cut (signed distances), thinned, lit; the file |
| `build.py`    | Builds the parts, writes the file                                                                |
| `SF-26.blend` | The finished car to look at in Blender (paint, marks, wheels, lights); the game does not read it |

## Where the numbers come from

Metres in the car's own axes: right +X, up +Y, back +Z, the axles at z = −1.65 and 1.75. Teams publish no 3D
model, so the shapes are measured on six launch photos (side, front, rear, above, two quarters): the six cameras
and the car's points seen in several of them were solved together, scaled on the 3.4 m wheelbase. A point seen in two photos
is good to about a centimetre; what none shows (under the floor, inside the sidepods) is estimated. The photos are
Ferrari's and are not in the repo.

## The file

`CAR1`, then the number of parts (uint32). For each: the lengths of its name, points and triangles (uint32), the
name (`<piece>.<finish>`, as `CarBody` names them), the points (int16, 1/8000 m), their normals (int16, 1/32767), the
triangles' corners (uint16). Little-endian.

# Putting the real robot on the site

The site shows a stand-in robot until a file called `apotheosis.glb` is placed in this folder and switched on.

## 1. Name the parts in Onshape

In the Apotheosis assembly, group the robot into top-level sub-assemblies (or parts) named exactly:

| Name | What goes in it |
|---|---|
| `drive` | The four Swyft Drive modules |
| `chassis` | Frame, deck, tilt hinge |
| `turret` | Turret bearing and plate |
| `shooter` | Flywheel, hood, shooter plates, motor |
| `vision` | Limelight and its mount |
| `intake` | Intake rollers and side plates |
| `electronics` | Control Hub, Expansion Hub, wiring board |
| `battery` | Battery and its holder |

The name only has to start with the word, so `turret v3` also works. Anything not named this way still shows up, it just doesn't move when the robot explodes.

## 2. Export

Right-click the assembly tab, Export, format **GLTF**, and download it as a `.glb` file. Hide fasteners first if you can; they add a lot of size for no visual gain.

## 3. Shrink it

Keep the file under about 5 MB so phones load it quickly:

```
npx @gltf-transform/cli optimize apotheosis-raw.glb apotheosis.glb --compress quantize --texture-compress webp
```

## 4. Switch it on

Save the result here as `assets/models/apotheosis.glb`, then in `assets/js/robot3d.js` change

```
export const MODEL_URL = null;
```

to

```
export const MODEL_URL = "assets/models/apotheosis.glb";
```

Reload the site. If the file is missing or broken, the site falls back to the stand-in model on its own.

## 5. Tune the explode

The directions each part flies in are in the `OFFSETS` list near the top of `robot3d.js` (x = sideways, y = up, z = towards the front). Adjust them until nothing overlaps.

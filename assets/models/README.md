# Updating the robot model

`apotheosis.glb` (computers) and `apotheosis-phone.glb` (phones) come from the "Iteration 3 Copy 1" assembly in the Bot_CAD (3&4) Onshape document.

## When the CAD changes

1. In Onshape, right-click the assembly tab and choose Export.
2. Format **GLTF**, tick **Export models oriented Y axis up**, tick **Compress**, Resolution **Coarse** (or Custom: distance tolerance 0.0004 m, angular tolerance 12 degrees). Download.
3. The file Onshape gives you may end in `.glb` but is really a text `.gltf`. Rename it to `export.gltf` and put it in this repo's root folder (don't commit it, it's huge).
4. Once, install the tools: `npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions draco3dgltf meshoptimizer`
5. Run: `node tools/process-model.mjs export.gltf assets/models/apotheosis.glb assets/models/apotheosis-phone.glb`
6. Delete `export.gltf` and `node_modules`, then commit the two new `.glb` files.

## How parts are grouped

The script sorts every part into drive, chassis, turret, shooter, vision, intake, electronics or battery, using the part name (Limelight, Control Hub, 6inchBearing, Tread...) and its position (anything above the turret bearing is shooter, the front section is intake, and so on). The rules are in the `classify` function in `tools/process-model.mjs`. If you rename or move things in CAD and a part lands in the wrong group, adjust that function.

How far each group flies apart is set by `OFFSETS` near the top of `assets/js/robot3d.js` (x = sideways, y = up, z = towards the intake).

The outer aluminium plates (left, right, back, top) and the two small turret gears are cut out of the chassis when the page loads, not in the file. Their positions are in `PLATES` and `PINIONS` in `robot3d.js`, in inches from the middle of the robot. If those parts move in CAD, update the numbers there.

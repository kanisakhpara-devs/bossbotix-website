# Feature ideas (overnight brainstorm, 13 Dec 2026)

Ranked by how much they'd add to the site for the effort. ✅ = built tonight in this folder.

## Built
1. ✅ **Photo booth** (`photo-booth/`): pose Apotheosis, pick an angle, explode amount, alliance colour and background, then take a high-resolution, path-traced photo and download it as a PNG. Wallpapers, Instagram posts, judging slides and sponsor decks without opening Onshape or KeyShot.
2. ✅ **Drive Apotheosis** (`drive/`): a small game. Drive the robot around a DECODE-style field with the keyboard or touch. The turret aims itself at the goal, like the real one, and you press space to shoot. Score as many as you can in 2:30. Outreach material: "this is what our robot does".
3. ✅ **X-ray and blueprint views** (`views/`): see the robot as a technical blueprint (edges on blue), as an X-ray (see-through shells that reveal the drivetrain and wiring), or as a clay model. Great for explaining how it works.
4. ✅ **Season timeline** (`timeline/`): every event and match from FTCScout on one scrolling timeline, with OPR over the season drawn as a line and wins and losses marked. Always up to date, no editing needed.
5. ✅ **Robot in your room** (`ar/`): point a phone at the floor and place the real Apotheosis at real size (15 × 12 in) using AR. Android uses Scene Viewer, iPhone uses Quick Look (the USDZ file is made on the fly).
6. ✅ **Sponsor package builder** (`sponsor-builder/`): companies tick what they want (logo on robot, shirt, banner, naming a team we mentor...) and see the tier and price update live, then send a pre-filled email.
7. ✅ **Competition mode banner** (`event-banner/`): a strip across the top of every page saying "We're competing at the Mumbai qualifier right now", with a live countdown to the next event before it starts. Turned on by a date range, so nobody has to remember to remove it.
8. ✅ **Secret: Konami code** (`easter-egg/`): type ↑↑↓↓←→←→BA on any page and Apotheosis does a victory spin with the flywheel at full speed and confetti in team colours.

## Not built (worth considering)
9. Install as an app (PWA): works offline and has an icon on the phone home screen.
10. Part inspector: click any part of the 3D robot to see its real name, supplier (goBILDA / REV / custom) and what it does. Needs part names kept through the model pipeline.
11. CAD iteration slider: scrub from Iteration 1 to Iteration 3 and watch the design change. Needs exports of the older iterations.
12. Outreach map: India map with every team BossBotix has mentored.
13. Live stream embed during competitions (needs dropping the cross-origin isolation header, or a link out).
14. Team member pages with each person's favourite part of the robot highlighted.
15. Sponsor logo wall where logos drop in with physics.
16. "Ask the robot" chat for visitors' questions (needs an AI API key and costs money per question).
17. Night-mode site theme that follows the visitor's system setting.
18. Match video library with timestamps linked to the robot's actions.
19. Printable "robot trading card" for outreach events, generated from the photo booth.
20. Performance overlay for the team (frame rate, graphics level, path tracer samples) behind a secret key.

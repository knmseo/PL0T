pl0t 1 | Fly a small ship
step s1 | Draw the ship
new a1 src/ship.js | holds the ship | every screen uses it
fn a2 src/ship.js#buildPyramid() > Mesh | makes a rhombus-base pyramid | the ship shape you specified
fn a3 src/ship.js#glow(mesh) | adds glowing edges |
step s2 | Move it
fn a4 src/keys.js#onKey(e) | | the player steers with keys
edit a5 src/game.js#loop() | moves the ship each frame | movement has to be smooth
test a6 npm test | checks the lanes | a wrong lane is hard to see
pass a3.mesh > a5.mesh
wire a6 > a4

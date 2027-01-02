/* Run by osascript, not by Node. Prints the number of the biggest window of these programs. */
/* global ObjC, $ */
ObjC.import('CoreGraphics');

// eslint-disable-next-line no-unused-vars -- osascript calls it
function run(ids) {
  const onScreen = 1;
  const noDesktop = 16;
  const all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(onScreen | noDesktop, 0)));
  const size = (x) => x.kCGWindowBounds.Width * x.kCGWindowBounds.Height;
  const mine = all.filter((x) => ids.includes(String(x.kCGWindowOwnerPID)) && x.kCGWindowLayer === 0);
  mine.sort((a, b) => size(b) - size(a));
  return mine.length ? String(mine[0].kCGWindowNumber) : '';
}

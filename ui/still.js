// Did somebody really take the mouse? A pointer that trembles, or that drifts because a stick rests a little off the middle, must not count.
// hidden: the pointer is out of sight, so it takes a real move to bring it back. pad: the controller was used a moment ago
export function createMoved(now = () => performance.now()) {
  let x = null, y = 0, at = 0, last = null; // last: where the pointer was a moment ago. A jump from there is a hand on the mouse
  return (e, { hidden = false, pad = false } = {}) => {
    const t = now(), jump = !!last && Math.hypot(e.screenX - last[0], e.screenY - last[1]) >= 40; last = [e.screenX, e.screenY]; if (jump || x === null || t - at > 500) { x = e.screenX; y = e.screenY; at = t; return jump; }
    if (Math.hypot(e.screenX - x, e.screenY - y) < (pad ? 40 : hidden ? 16 : 4)) return false; x = e.screenX; y = e.screenY; at = t; return true;
  };
}

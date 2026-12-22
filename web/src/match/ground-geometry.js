// Turns a shot's angle and distance into a line on the drawing of the ground.
// Units are metres, the middle of the pitch is (0, 0), and y grows downwards.

export const BOUNDARY = 70;
export const BATTER = { x: 0, y: 9 }; // the batter stands at the lower end

// Where a line from the batter in this direction meets the boundary rope.
function distanceToRope(dx, dy) {
  const along = BATTER.x * dx + BATTER.y * dy;
  return -along + Math.sqrt(along ** 2 - (BATTER.x ** 2 + BATTER.y ** 2 - BOUNDARY ** 2));
}

export function shotLine({ angle, distance }) {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians); // 0 degrees points up the screen, past the bowler
  const dy = -Math.cos(radians);

  // The batter is not in the exact middle, so "70 metres" is scaled to land on
  // the rope in every direction. Sixes are squeezed to stay inside the drawing.
  const share = distance / BOUNDARY;
  const drawn = share <= 1 ? share : 1 + (share - 1) * 0.3;
  const length = distanceToRope(dx, dy) * drawn;
  return { x: BATTER.x + dx * length, y: BATTER.y + dy * length, length };
}

const round = (number) => Math.round(number * 10) / 10;

// A ball along the ground is a straight line. One in the air is drawn as a
// curve, bulging away from the straight line that its shadow follows.
export function shotPath(shot, isInTheAir) {
  const end = shotLine(shot);
  const start = `M${BATTER.x} ${BATTER.y}`;
  const finish = `${round(end.x)} ${round(end.y)}`;
  if (!isInTheAir) return `${start}L${finish}`;
  const side = end.x >= BATTER.x ? 1 : -1;
  const bulge = end.length * 0.28;
  const nx = (-(end.y - BATTER.y) / end.length) * bulge * -side;
  const ny = ((end.x - BATTER.x) / end.length) * bulge * -side;
  const controlX = (BATTER.x + end.x) / 2 + nx * -1;
  const controlY = (BATTER.y + end.y) / 2 + ny * -1;
  return `${start}Q${round(controlX)} ${round(controlY)} ${finish}`;
}

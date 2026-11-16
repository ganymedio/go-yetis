import { getDistanceMeters, type Coordinates } from "../geo/distance";

/** Typical rear-camera horizontal view. Browsers do not report the lens angle. */
export const CAMERA_HORIZONTAL_FOV_DEG = 68;

export interface YetiProjection {
  visible: boolean;
  centerX: number;
  headY: number;
  footY: number;
  distanceM: number;
  relativeBearingDeg: number;
}

export function bearingDegrees(from: Coordinates, to: Coordinates): number {
  const phi1 = (from.lat * Math.PI) / 180;
  const phi2 = (to.lat * Math.PI) / 180;
  const dLambda = ((to.lon - from.lon) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function wrapDegrees(degrees: number): number {
  return (((degrees + 180) % 360) + 360) % 360 - 180;
}

/**
 * Place a Yeti that stands at `spawn` into the camera frame.
 * `headingDeg` is the compass direction the camera is facing, clockwise from north.
 * `pitchDeg` is degrees above the horizon: 0 looks level, negative looks at the ground.
 */
export function projectYeti(input: {
  player: Coordinates;
  spawn: Coordinates;
  headingDeg: number;
  pitchDeg: number;
  viewWidth: number;
  viewHeight: number;
  horizontalFovDeg?: number;
  cameraHeightM?: number;
  yetiHeightM?: number;
}): YetiProjection {
  const distanceM = Math.max(1, getDistanceMeters(input.player, input.spawn));
  const relativeBearingDeg = wrapDegrees(bearingDegrees(input.player, input.spawn) - input.headingDeg);
  const horizontalFov = input.horizontalFovDeg ?? CAMERA_HORIZONTAL_FOV_DEG;
  const verticalFov = horizontalFov * (input.viewHeight / input.viewWidth);
  const cameraHeight = input.cameraHeightM ?? 1.5;
  const yetiHeight = input.yetiHeightM ?? 1.8;

  const groundElevation = (Math.atan2(-cameraHeight, distanceM) * 180) / Math.PI;
  const headElevation = (Math.atan2(yetiHeight - cameraHeight, distanceM) * 180) / Math.PI;
  const toScreenY = (elevation: number) =>
    input.viewHeight / 2 - ((elevation - input.pitchDeg) / (verticalFov / 2)) * (input.viewHeight / 2);

  const centerX = input.viewWidth / 2 + (relativeBearingDeg / (horizontalFov / 2)) * (input.viewWidth / 2);
  const headY = toScreenY(headElevation);
  const footY = toScreenY(groundElevation);
  const inFront = Math.abs(relativeBearingDeg) <= 90;
  const inFrame =
    centerX > -input.viewWidth * 0.2 &&
    centerX < input.viewWidth * 1.2 &&
    footY > -input.viewHeight * 0.2 &&
    headY < input.viewHeight * 1.2;

  return {
    visible: inFront && inFrame && footY > headY,
    centerX,
    headY,
    footY,
    distanceM,
    relativeBearingDeg,
  };
}

/** iOS reports compass heading directly. Other phones report alpha counterclockwise from north. */
export function headingFromOrientation(event: {
  webkitCompassHeading?: number | null;
  absolute?: boolean;
  alpha?: number | null;
}): number | null {
  if (typeof event.webkitCompassHeading === "number" && Number.isFinite(event.webkitCompassHeading)) {
    return (event.webkitCompassHeading + 360) % 360;
  }
  if (event.absolute && typeof event.alpha === "number" && Number.isFinite(event.alpha)) {
    return (360 - event.alpha) % 360;
  }
  return null;
}

/** Device beta is 90 when a portrait phone looks at the horizon. */
export function pitchFromBeta(beta: number | null): number | null {
  if (beta == null || !Number.isFinite(beta)) return null;
  return 90 - beta;
}

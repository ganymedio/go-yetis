import type { Coordinates } from "./distance";

export interface DemoLocation {
  id: string;
  label: string;
  coordinates: Coordinates;
}

export const DEMO_LOCATIONS: DemoLocation[] = [
  { id: "nyc", label: "Central Park", coordinates: { lat: 40.7812, lon: -73.9665 } },
  { id: "tokyo", label: "Yoyogi Park", coordinates: { lat: 35.6717, lon: 139.695 } },
  { id: "oslo", label: "Frogner Park", coordinates: { lat: 59.9267, lon: 10.701 } },
];

export const DEFAULT_DEMO = DEMO_LOCATIONS[0];

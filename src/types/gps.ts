export interface LiveGpsFix {
  lat: number;
  lon: number;
  altitudeM: number | null;
  accuracyM: number | null;
  timestamp: number;
  simulated?: boolean;
}

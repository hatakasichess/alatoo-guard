/** Atlas route tracks as encoded polylines by route id; null in dev and tests, where they stay inline. */
declare module 'virtual:atlas-tracks' {
  const tracks: Record<string, string> | null;
  export default tracks;
}

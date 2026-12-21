/** Atlas route tracks as encoded polylines by route id; null in dev and tests, where they stay inline. */
/** Atlas routes without their tracks; null in dev and tests, where atlasRoutes.json is imported as is. */
declare module 'virtual:atlas-routes' {
  const routes: unknown[] | null;
  export default routes;
}

declare module 'virtual:atlas-tracks' {
  const tracks: Record<string, string> | null;
  export default tracks;
}

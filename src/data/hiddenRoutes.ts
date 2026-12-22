/**
 * Atlas routes kept out of the app after the December 2026 route audit
 * (docs/route-audit-2026-12.md, docs/route-review-62-2026-12.md). Each one stays in atlasRoutes.json and the seed list, so a
 * route can come back once someone draws it along the real trail. Keyed by route id: why it is hidden.
 */
const OFF_TARGET = 'track does not reach the place in its name and could not be re-drawn along OSM paths';
const STRAIGHT = 'track is mostly straight lines between hand-placed points, not a trail';
const NO_TRAIL = 'OpenStreetMap has only the highway there, so the track could not be re-drawn along a trail';
const PARTLY = 'a large part of the track is a straight line across the mountains, not a trail';
const CLIMB = 'high-altitude climb that needs mountaineering skills, not a hiking route';

export const HIDDEN_ROUTE_REASONS: Record<string, string> = {
  // Hand-placed routes
  'batken-kan-i-gut-gorge': STRAIGHT,
  'batken-sarkent-aikol-lake': STRAIGHT,
  'ala-archa-pass-top-ridge': OFF_TARGET,
  'ala-archa-peak-boks': CLIMB,
  'ala-archa-komosomolets': CLIMB,
  'ala-archa-peak-electra': CLIMB,
  'alamedin-altyn-tor-lake': OFF_TARGET,
  'sokuluk-belogorka-upper-view': 'same line as sokuluk-belogorka-lower once that one was re-drawn to the waterfall',
  'sokuluk-black-spire': OFF_TARGET,
  'norus-alpine-gorge': STRAIGHT,
  'shamshy-tuyuk-forest': STRAIGHT,
  'chon-kemin-kalmak-ashuu': STRAIGHT,
  'chunkurchak-kok-jar-ridge': STRAIGHT,
  'shatyly-boz-salkyn-panorama': STRAIGHT,
  'chon-kyzyl-suu-archa-tor': OFF_TARGET,
  'south-inylchek-merzbaher': STRAIGHT,
  'padysha-ata-reserve-trail': STRAIGHT,
  'kara-suu-lake-toktogul': STRAIGHT,
  'sary-chelek-to-kara-suu-traverse': STRAIGHT,
  'kochkor-kol-ukok-lake': STRAIGHT,
  'sonkul-via-tuz-ashuu': OFF_TARGET,
  'tulparkol-peak-yukhin-5130': CLIMB,
  'tulparkol-travellers-petrovsky': CLIMB,
  'talas-beshtash-pass-3574': STRAIGHT,
  'talas-manas-peak-shilbili': STRAIGHT,
  'talas-kenkol-gorge': STRAIGHT,
  // Hand-placed routes hidden after the second look at the doubtful ones
  'alamedin-to-ala-archa-traverse': PARTLY,
  'alamedin-to-issyk-ata-pass': PARTLY,
  'chunkurchak-skybridge-bozpeldek': PARTLY,
  'chon-kemin-jashyl-kol': PARTLY,
  'chon-kemin-kok-airyk-to-grigorievka': PARTLY,
  'altyn-arashan-kashka-suu-lake': PARTLY,
  'jyrgalan-to-altyn-arashan-traverse': PARTLY,
  'tosor-mars-canyon-shatyly': PARTLY,
  'sonkul-via-kol-ukok': PARTLY,
  'sonkul-batai-aral-tulpar-tash': PARTLY,
  'kol-ukok-upper-koltor': PARTLY,
  'kelsuu-canyon-overlook-west': PARTLY,
  'naryn-ala-myshyk-ridge': PARTLY,
  'ak-sai-canyons-kochkor': PARTLY,
  'tulparkol-camp1-lenin': CLIMB,
  'alay-sarymogol-pass-stage': PARTLY,
  'alay-jiptik-pass-kozhokelen': PARTLY,
  'kara-shoro-uzgen-park': PARTLY,
  'sary-chelek-seven-lakes-circuit': PARTLY,
  'arslanbob-kol-mazar-holy-lakes': PARTLY,
  'batken-karavshin-uzgersh': PARTLY,
  'kok-moinok-canyons': NO_TRAIL,
  'talas-otmok-pass-ridge': NO_TRAIL,
  'batken-karavshin-aksuu-wall': PARTLY,
  // OpenStreetMap routes
  'osm-trail-1--': CLIMB,
  'osm-trail-2--': CLIMB,
  'osm-trail-6--': CLIMB,
  'osm-trail-10--': CLIMB,
  'osm-trail-15--': CLIMB,
  'osm-trail-14-old-4x4-road-to-ko': 'disused jeep road, marked in OSM as no longer in use',
  'osm-trail-27-rampage': 'downhill bike track, not a walking route'
};

import type { RouteCategory } from '../data/routes';
import type { Language } from '../utils/geo';
import type { RouteSortOption } from '../utils/routeGrouping';

export interface TranslationDict {
  appName: string;
  appSubtitle: string;
  /** After the app's name in the browser tab and in search results. */
  pageTitle: string;
  skipToContent: string;
  online: string;
  offline: string;
  tabs: {
    routes: string;
    map: string;
    timer: string;
    guides: string;
  };
  sosHoldLabel: string;
  sosHoldShort: string;
  sosHolding: string;
  theme: { title: string; hint: string; light: string; dark: string; auto: string };
  disclaimer: {
    title: string;
    body1: string;
    body2: string;
    body3: string;
    privacyLinkLabel: string;
    accept: string;
    introTitle: string;
    introBody: string;
    introMapTitle: string;
    introMapBody: string;
    introTimerTitle: string;
    introTimerBody: string;
    introSosTitle: string;
    introSosBody: string;
    introNext: string;
  };
  routes: {
    title: string;
    subtitle: string;
    difficulty: Record<'easy' | 'moderate' | 'hard', string>;
    elevation: string;
    distance: string;
    duration: string;
    offlineReady: string;
    downloadOffline: string;
    downloading: string;
    redownload: string;
    openMap: string;
    startTimer: string;
    weatherTitle: string;
    weatherSummit: string;
    weatherNight: string;
    weatherWind: string;
    windUnit: string;
    gearTitle: string;
    storyBtn: string;
    regionPackTitle: string;
    regionPackBtn: string;
    regionPackProgress: string;
    regionPackDone: string;
    readyTitle: string;
    mapLabel: string;
    resume: string;
    gpsOk: string;
    gpsMissing: string;
    gpsCheck: string;
    weatherAge: string;
    weatherOld: string;
    refresh: string;
    refreshFailed: string;
    timerReady: string;
    timerMissing: string;
    contactMissing: string;
    timerLink: string;
    areaEstimate: string;
    packFailed: string;
    regionPackHint: string;
    regionPackCancel: string;
    storySaved: string;
    storyTitle: string;
    storyClose: string;
    storyRendering: string;
    storyError: string;
    storyRetry: string;
    storyShare: string;
    storyDownload: string;
    storyDownloaded: string;
    storyCopyLink: string;
    storyCaptionTitle: string;
    storyCaptionCopy: string;
    storyCaptionCopied: string;
    planTitle: string;
    planTomorrow: string;
    planDayAfter: string;
    planDayTemp: string;
    planWindRain: string;
    planDaylight: string;
    planStartBy: string;
    planStorm: string;
    planTooLong: string;
    planRemind: string;
    planRemindHint: string;
    planMultiDay: string;
    planOffline: string;
    storyShareFailed: string;
    storyHintShare: string;
    storyHintDownload: string;
    storySaveFailed: string;
    storySavedTo: string;
    weatherSunset: string;
    turnBackBy: string;
    turnBackLate: string;
    weatherCached: string;
    weatherUnavailable: string;
    baselineNotice: string;
    borderPermit: string;
    regions: Record<
      'all' | 'chuy' | 'issykkul' | 'naryn' | 'jalalabad' | 'osh' | 'talas' | 'batken' | 'custom',
      string
    >;
    importGpx: string;
    gpxImported: string;
    gpxInvalid: string;
    deleteCustom: string;
    elevationProfile: string;
    filtersBtn: string;
    filterKind: string;
    filterDifficulty: string;
    filterSort: string;
    filterSeason: string;
    showRoutes: string;
    baselineShort: string;
    noTrailFlag: string;
    overviewMap: string;
    searchPlaceholder: string;
    clearFilters: string;
    noResults: string;
    statsRoutes: string;
    statsCorridors: string;
    anyDifficulty: string;
    variationsLabel: string;
    showMoreBtn: string;
    sourceCurated: string;
    sourceOsm: string;
    sourceGpx: string;
    sourceNoteCurated: string;
    sourceGuide: string;
    sourceNoteGuide: string;
    sourceNoteOsmBy: string;
    sourceNoteOsm: string;
    noTrailNote: string;
    openInOsm: string;
    shareRoute: string;
    routeLinkCopied: string;
    categories: Record<'all' | RouteCategory, string>;
    sortOptions: Record<RouteSortOption, string>;
  };
  map: {
    title: string;
    selectRoute: string;
    routeFilterPlaceholder: string;
    publicGpsTracesChip: string;
    variantsBarLabel: string;
    startTracking: string;
    stopTracking: string;
    clearTrack: string;
    exportGpx: string;
    gpxSaved: string;
    shareTrack: string;
    ecoMode: string;
    ecoDesc: string;
    ecoDescNative: string;
    layers: {
      signal: string;
      shelter: string;
      water: string;
      hazard: string;
    };
    offTrailAlert: string;
    backToTrail: string;
    gpsWaiting: string;
    gpsError: string;
    simulatedBadge: string;
    simDisable: string;
    simTitle: string;
    simEnable: string;
    simTrailhead: string;
    simOffTrail: string;
    simSummit: string;
    pointsRecorded: string;
    statWalked: string;
    statClimb: string;
    statToFinish: string;
    centerOnMe: string;
    fitRoute: string;
    basemapTopo: string;
    basemapLabel: string;
    basemapClean: string;
    startMarker: string;
    finishMarker: string;
    tileFallbackNotice: string;
    noMapTitle: string;
    noMapBody: string;
    noMapSketch: string;
    sketchLabel: string;
    bgGpsActiveBadge: string;
    community: {
      addPointBtn: string;
      pickOnMapBtn: string;
      useMyGpsBtn: string;
      pickingBanner: string;
      cancelPick: string;
      modalTitle: string;
      modalSafetyNote: string;
      typeLabel: string;
      titleLabel: string;
      titlePlaceholders: {
        signal: string;
        shelter: string;
        water: string;
        hazard: string;
      };
      operatorLabel: string;
      noteLabel: string;
      notePlaceholder: string;
      authorLabel: string;
      authorPlaceholder: string;
      elevationLabel: string;
      coordsLabel: string;
      submitBtn: string;
      submittingBtn: string;
      invalidCoordsError: string;
      toastQueuedOffline: string;
      toastSentModeration: string;
      toastRateLimited: string;
      verifiedBadge: string;
      pendingBadge: string;
      offlinePendingBadge: string;
      confirmBtn: string;
      confirmedBtn: string;
      communityCountLabel: string;
    };
  };
  timer: {
    title: string;
    subtitle: string;
    routeLabel: string;
    hikerName: string;
    groupSize: string;
    inviteGroup: string;
    organizer: string;
    familyAlarm: string;
    groupError: string;
    groupMapMissing: string;
    groupPrivacy: string;
    hikerPlaceholder: string;
    deadlineLabel: string;
    contactName: string;
    contactPlaceholder: string;
    contactChannel: string;
    contactChannelPlaceholder: string;
    clothingLabel: string;
    clothingPlaceholder: string;
    photoLabel: string;
    photoHint: string;
    activateBtn: string;
    activeTitle: string;
    remaining: string;
    overdueLabel: string;
    imSafeBtn: string;
    extendBtn: string;
    cancelBtn: string;
    shareCardTitle: string;
    copyCardBtn: string;
    copied: string;
    sendTelegramBtn: string;
    sendWhatsappBtn: string;
    sendEmailBtn: string;
    bishkekTimeHint: string;
    reminderBanner: string;
    reminderCheckInBtn: string;
    previewRescueBtn: string;
    cloudSynced: string;
    localOnlyNotice: string;
    connectTelegramBotBtn: string;
    telegramLinkedBadge: string;
    telegramBotPendingHint: string;
    alertNotOnServerTitle: string;
    alertNotOnServerBody: string;
    changeNotSentTitle: string;
    changeNotSentBody: string;
    alertServerDownTitle: string;
    alertServerDownBody: string;
    alertNobodyTitle: string;
    alertNobodyBody: string;
    alertInvitedNote: string;
    alertSendLinkBtn: string;
    alertOpenBotBtn: string;
    alertEmailTitle: string;
    alertEmailBody: string;
    watchersCount: string;
    addAnotherHint: string;
    addAnotherBtn: string;
    hikerRemindBtn: string;
    hikerRemindHint: string;
    hikerLinkedNote: string;
    testAlertBtn: string;
    testAlertSending: string;
    testAlertOk: string;
    testAlertNotLinked: string;
    testAlertLimit: string;
    testAlertFailed: string;
    contactPhoneHint: string;
    nightDeadlineHint: string;
    historyTitle: string;
    statusLabels: {
      active: string;
      checked_in: string;
      overdue: string;
      cancelled: string;
    };
  };
  rescue: {
    title: string;
    backToApp: string;
    liveCloudBadge: string;
    lastUpdatedLabel: string;
    statusOverdue: string;
    statusActive: string;
    statusSafe: string;
    statusCancelled: string;
    planOwnHikeTitle: string;
    planOwnHikeDesc: string;
    planOwnHikeBtn: string;
    hiker: string;
    route: string;
    deadline: string;
    lastKnown: string;
    routeStartNoGps: string;
    clothing: string;
    emercomTitle: string;
    emercomSteps: string[];
    call112: string;
    openGoogleMaps: string;
    copyEmercomBriefBtn: string;
    shareWhatsapp112Btn: string;
    briefCopied: string;
    notFound: string;
    notFoundHelp: string;
    callRescueBtn: string;
    noConnection: string;
    noConnectionHelp: string;
    staleNote: string;
    ttlNotice: string;
  };
  guides: {
    title: string;
    subtitle: string;
    offlineBadge: string;
    versionLabel: string;
    privacyLabel: string;
    updateTitle: string;
    updateBody: string;
    updateDownload: string;
    updateLater: string;
  };
  sos: {
    exitSos: string;
    emergencyTitle: string;
    call112: string;
    sendSms: string;
    smsRecipient: string;
    smsNoRecipient: string;
    smsNot112Note: string;
    copyCoords: string;
    copied: string;
    coordsLabel: string;
    altitudeLabel: string;
    accuracyLabel: string;
    updatedLabel: string;
    justNow: string;
    minAgo: string;
    noGpsYet: string;
    noFixWarning: string;
    trailheadLabel: string;
    compassNeedsGps: string;
    simulatedBadge: string;
    nearestLandmark: string;
    nearestSignal: string;
    nearestShelter: string;
    compassTitle: string;
    enableCompass: string;
    compassHeading: string;
    whistleStart: string;
    whistleStop: string;
    whistleActiveHint: string;
    strobeStart: string;
    strobeStop: string;
    torchStart: string;
    torchStop: string;
    torchUnsupported: string;
    wakeLockActive: string;
    issueTypeLabel: string;
    issues: {
      LOST: string;
      INJURY: string;
      ALTITUDE: string;
      COLD: string;
    };
    smsPreview: string;
    batteryTitle: string;
    saverOn: string;
    saverOff: string;
    saverHint: string;
    estimate: string;
    estimatePending: string;
    lowBatteryHint: string;
    batteryTips: string;
    hoursShort: string;
    minutesShort: string;
  };
  pwaInstall: {
    installBtn: string;
    guideTitle: string;
    iosStep: string;
    inAppNote: string;
    closeBtn: string;
    hintIosTitle: string;
    hintIosBody: string;
    hintInAppTitle: string;
    hintInAppBody: string;
  };
  telegramPromo: {
    channelTitle: string;
    channelDesc: string;
    subscribeBtn: string;
    botChipLabel: string;
    instagramLabel: string;
    timerBotHint: string;
    openBotBtn: string;
    guidesCommunityTitle: string;
    guidesCommunityDesc: string;
  };
  medical: {
    title: string;
    hint: string;
    bloodType: string;
    bloodUnknown: string;
    allergies: string;
    allergiesPlaceholder: string;
    medications: string;
    medicationsPlaceholder: string;
    conditions: string;
    conditionsPlaceholder: string;
    save: string;
    saved: string;
    clear: string;
    edit: string;
    fill: string;
    empty: string;
    smsNote: string;
  };
  safety: {
    offTrailTitle: string;
    offTrailBody: string;
    noTrailTitle: string;
    noTrailBody: string;
    turnBackSoonTitle: string;
    turnBackSoonBody: string;
    turnBackNowTitle: string;
    turnBackNowBody: string;
    afterSunsetBody: string;
    lowBatteryTitle: string;
    lowBatteryBody: string;
    trackResumedTitle: string;
    trackResumedBody: string;
    trackResumedBatteryHint: string;
    checkInTitle: string;
    checkInHint: string;
    checkInNeedsGps: string;
    checkInSmsTo: string;
    checkInSms: string;
    checkInShare: string;
    checkInCopied: string;
    backToStartTitle: string;
    backToStartTrack: string;
    backToStartTrailhead: string;
    backToStartHint: string;
    compassOn: string;
    compassNorthUp: string;
    compassEnable: string;
    openMap: string;
    dismiss: string;
    stormPossible: string;
    stormLikely: string;
    stormAdvice: string;
    bgGpsHintTitle: string;
    bgGpsHintIos: string;
    bgGpsHintWeb: string;
    bgGpsHintApk: string;
    bgBatteryHintTitle: string;
    bgBatteryHintBody: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  ky: {
    appName: 'AlaToo Guard',
    appSubtitle: 'Тоо коопсуздугу • Оффлайн',
    pageTitle: 'Кыргызстандын тоолорундагы коопсуздук',
    skipToContent: 'Негизги бөлүккө өтүү',
    online: 'Онлайн',
    offline: 'Оффлайн режим',
    tabs: {
      routes: 'Маршруттар',
      map: 'Карта',
      timer: 'Таймер',
      guides: 'Эскертме'
    },
    sosHoldLabel: 'SOS (2 сек карма)',
    sosHoldShort: 'SOS · 2 сек',
    sosHolding: 'Коё бербе...',
    theme: {
      title: 'Көрүнүш',
      hint: 'Күн ачыкта жарык тема жакшы окулат. Караңгы тема батареяны үнөмдөйт.',
      light: 'Жарык тема',
      dark: 'Караңгы тема',
      auto: 'Телефондогудай'
    },
    disclaimer: {
      title: 'Коопсуздук боюнча маанилүү эскертүү',
      body1:
        'AlaToo Guard — тоодогу коопсуздукка көмөкчү курал. Ал сергек ой жүгүртүүнү, керектүү жабдууларды, куткаруучуларга катталууну жана 112ге чалууну алмаштырбайт.',
      body2:
        'Координаттар жана байланыш чекиттери коомчулук тарабынан чогултулган. Аба ырайын текшерип, маршрутка жалгыз чыкпоого аракет кылыңыз.',
      body3:
        'Шарттар начарласа же караңгы кире баштаса, кеч боло электе артка кайтыңыз.',
      privacyLinkLabel: 'Купуялуулук саясаты',
      accept: 'Түшүндүм, улантуу',
      introTitle: 'Тоого коопсуз чыгып, коопсуз кайтыңыз',
      introBody: 'AlaToo Guard — Кыргызстандын тоолору үчүн акысыз тиркеме. Ал байланышсыз иштейт.',
      introMapTitle: 'Байланышсыз карта',
      introMapBody: 'Маршрутту үйдөн жүктөп алыңыз: карта, трек жана сүрөттөмө интернетсиз ачылат.',
      introTimerTitle: '«Мен кайттым» таймери',
      introTimerBody: 'Убагында белгиленбесеңиз, бот жакыныңызга маршрутуңуз жана акыркы чекитиңиз менен тревога жөнөтөт.',
      introSosTitle: 'SOS баскычы',
      introSosBody: 'Кызыл баскычты 2 секунд басып туруңуз: 112, координаттар менен SMS, фонарик жана ышкырык.',
      introNext: 'Кийинки'
    },
    routes: {
      title: 'Тоо маршруттары',
      subtitle: 'Чыгар алдында аба ырайын текшерип, оффлайн картаны жүктөп алыңыз.',
      difficulty: {
        easy: 'Жеңил',
        moderate: 'Орточо',
        hard: 'Татаал'
      },
      elevation: 'Бийиктик',
      distance: 'Аралык',
      duration: 'Узактыгы',
      offlineReady: 'Оффлайн даяр',
      downloadOffline: 'Оффлайн жүктөө',
      downloading: 'Жүктөлүүдө',
      redownload: 'Жаңылоо',
      openMap: 'Картада ачуу',
      startTimer: 'Таймер коюу',
      weatherTitle: 'Ашуудагы аба ырайы (бийиктик эске алынган)',
      weatherSummit: 'Чоку/ашууда',
      weatherNight: 'Түнкү мин.',
      weatherWind: 'Шамал',
      windUnit: 'км/саат',
      gearTitle: 'Эмне алып алуу керек',
      storyBtn: 'Сторис үчүн сүрөт',
      regionPackTitle: 'Оффлайн жүктөлө элек маршруттар: {n}',
      regionPackBtn: 'Баарын жүктөө',
      regionPackProgress: 'Жүктөлүүдө: {i} / {n}…',
      regionPackDone: 'Аймактын бардык маршруттары оффлайн даяр ({n})',
      readyTitle: 'Жүрүшкө даярдык',
      mapLabel: 'Оффлайн карта',
      resume: 'Улантуу',
      gpsOk: 'GPS жайгашкан жерди тапты',
      gpsMissing: 'GPS жайгашкан жерди таба элек',
      gpsCheck: 'Текшерүү',
      weatherAge: 'Аба ырайы · {n} мүн мурун',
      weatherOld: 'Эски маалымат',
      refresh: 'Жаңылоо',
      refreshFailed: 'Жаңырган жок',
      timerReady: 'Таймер коюлду, байланыш бар',
      timerMissing: 'Таймер коюла элек',
      contactMissing: 'Таймер коюлду. Байланышты текшериңиз',
      timerLink: 'Таймер',
      areaEstimate: 'Бардык маршруттар: {n} · болжол менен {tiles} карта бөлүгү',
      packFailed: 'Карта толук жүктөлгөн жок.',
      regionPackHint: 'Карталар телефондо орун алат — Wi-Fi аркылуу жүктөңүз.',
      regionPackCancel: 'Токтотуу',
      storySaved: 'Сүрөт сакталды',
      storyTitle: 'Сторис үчүн сүрөт',
      storyClose: 'Жабуу',
      storyRendering: 'Сүрөт даярдалууда…',
      storyError: 'Сүрөттү түзүү мүмкүн болгон жок.',
      storyRetry: 'Кайра аракет кылуу',
      storyShare: 'Сторис / Бөлүшүү',
      storyDownload: 'Жүктөп алуу',
      storyDownloaded: 'Сакталды',
      storyCopyLink: 'Шилтеме',
      storyCaptionTitle: 'Пост үчүн текст',
      storyCaptionCopy: 'Көчүрүү',
      storyCaptionCopied: 'Көчүрүлдү',
      planTitle: 'Эртеңкиге план',
      planTomorrow: 'Эртең',
      planDayAfter: 'Бүрсүгүнү',
      planDayTemp: '{date}: күндүз / түнкүсүн',
      planWindRain: 'Шамал · жаан',
      planDaylight: 'Жарык убакыт',
      planStartBy: '{time} кечиктирбей чыгыңыз: маршрут ~{hours} саат, күн батаардан 30 мүнөт мурун кайтасыз.',
      planStorm: 'Таң эрте чыгыңыз ({start}), чагылгандан мурун кырлардан төмөн түшүү үчүн.',
      planTooLong: 'Маршрут жарык күнгө ({sunrise}–{sunset}) батпайт: түнөөнү пландаңыз же кыскараак жолду тандаңыз.',
      planRemind: "Telegram'да бир күн мурун эскертүү",
      planRemindHint: 'Бот бул күндүн аба ырайын бир күн мурун саат 18:00дө жөнөтөт.',
      planMultiDay: 'Көп күндүк маршрут: ар бир күндүн аба ырайын жана түнөөчү жерлерди караңыз.',
      planOffline: 'Божомол телефондо сакталат — тармаксыз да көрүнөт.',
      storyShareFailed: "Бөлүшүү ачылган жок — сүрөттү жүктөп алып, Instagram'га кол менен кошуңуз.",
      storyHintShare: '«Бөлүшүү» → Instagram → Сторис. Же жүктөп алып, кийин жарыялаңыз.',
      storyHintDownload: 'Сүрөттү жүктөп алып, телефондон Instagram сторисине кошуңуз.',
      storySaveFailed: 'Сүрөттү сактоо мүмкүн болгон жок. «Бөлүшүү» аркылуу жөнөтүп көрүңүз.',
      storySavedTo: 'Сакталды:',
      weatherSunset: 'Күн батышы',
      turnBackBy: 'Артка кайтуу убактысы',
      turnBackLate: 'Кеч болуп калды — караңгыга каласыз!',
      weatherCached: 'Кэштелген маалымат',
      weatherUnavailable: 'Аба ырайы оффлайнда жеткиликсиз',
      baselineNotice:
        'Маршруттар болжолдуу: OpenStreetMap ачык картасынан алынган же кол менен салынган, жерде текширилген эмес. Чыгардан мурун чыйырды гидден тактаңыз.',
      borderPermit: 'Чек ара уруксаты талап кылынат',
      regions: {
        all: 'Баары',
        chuy: 'Чүй',
        issykkul: 'Ысык-Көл',
        naryn: 'Нарын',
        jalalabad: 'Жалал-Абад',
        osh: 'Ош / Алай',
        talas: 'Талас',
        batken: 'Баткен',
        custom: 'Менин GPX'
      },
      importGpx: 'GPX кошуу',
      gpxImported: 'GPX маршрут кошулду!',
      gpxInvalid: 'GPX файл туура эмес же бош.',
      deleteCustom: 'Өчүрүү',
      elevationProfile: 'Бийиктик профили',
      filtersBtn: 'Чыпкалар',
      filterKind: 'Жүрүштүн түрү',
      filterDifficulty: 'Татаалдыгы',
      filterSort: 'Иреттөө',
      filterSeason: 'Мезгил',
      showRoutes: 'Маршруттарды көрсөтүү: {n}',
      baselineShort: 'Маршруттар болжолдуу: чыгаар алдында гидден тактаңыз',
      noTrailFlag: 'Жолу жок жерлери бар',
      overviewMap: 'Тизмедеги маршруттардын картасы',
      searchPlaceholder: 'Маршрут, көл же ашуу издөө',
      clearFilters: 'Чыпканы тазалоо',
      noResults: 'Сиздин сурам боюнча маршрут табылган жок.',
      statsRoutes: 'маршрут',
      statsCorridors: 'багыт',
      anyDifficulty: 'Бардык деңгээл',
      variationsLabel: 'Маршрут варианттары',
      showMoreBtn: 'Дагы көрсөтүү',
      sourceCurated: 'Гид текшериши керек',
      sourceOsm: 'OSM',
      sourceGpx: 'GPX',
      sourceGuide: 'Гиддин трек',
      sourceNoteGuide:
        'Сызык — гид {who} {date} ушул маршрутта жазып алган GPS трек. Шарттар өзгөрүшү мүмкүн — чыгардан мурун гидден тактаңыз.',
      sourceNoteCurated:
        'Болжолдуу маршрут: чекиттер кол менен коюлган, сызык OpenStreetMap ачык картасынын жолдору боюнча автоматтык түрдө салынган. Жерде эч ким текшерген эмес — чыгардан мурун гидден тактаңыз.',
      sourceNoteOsmBy:
        'Трек OpenStreetMap ачык картасынан алынды. Аны {who} {year}-жылы салган. Жерде биз текшерген жокбуз — чыгардан мурун гидден тактаңыз.',
      sourceNoteOsm:
        'Трек OpenStreetMap ачык картасынын чыйырларынан чогултулду. Жерде биз текшерген жокбуз — чыгардан мурун гидден тактаңыз.',
      noTrailNote: 'Үзүк сызык: {km} км жерде картада чыйыр жок, сызык багытты гана көрсөтөт.',
      openInOsm: 'OSMде ачуу',
      shareRoute: 'Бөлүшүү',
      routeLinkCopied: 'Шилтеме көчүрүлдү',
      categories: {
        all: 'Бардык түрлөр',
        day_hike: '1 күндүк',
        multi_day: 'Көп күндүк',
        lake: 'Көлдөр',
        waterfall: 'Шаркыратма',
        summit_pass: 'Ашуу / Чоку',
        canyon_gorge: 'Каньон / Капчыгай',
        hot_spring: 'Ысык булак',
        horse_mtb: 'Ат / Вело'
      },
      sortOptions: {
        featured: 'Популярдуу',
        distance_asc: 'Аралык (кыска)',
        distance_desc: 'Аралык (узун)',
        elevation_desc: 'Эң бийик',
        duration_asc: 'Убакыт (тез)'
      }
    },
    map: {
      title: 'Оффлайн карта & Из',
      selectRoute: 'Маршрут',
      routeFilterPlaceholder: 'Издөө',
      publicGpsTracesChip: 'GPS тректер',
      variantsBarLabel: 'Варианттар',
      startTracking: 'Изди жазуу',
      stopTracking: 'Токтотуу',
      clearTrack: 'Тазалоо',
      exportGpx: '.GPX экспорт',
      gpxSaved: 'Сакталды',
      shareTrack: 'Трек менен бөлүшүү',
      ecoMode: 'Эко батарея',
      ecoDesc: 'Трек чекити 5 сек ордуна 30 сек сайын жазылат. Суукта батареяны үнөмдөйт',
      ecoDescNative: 'Трек чекити 30 сек сайын, GPS 10 секундда бир жолудан көп эмес. Суукта батареяны үнөмдөйт',
      layers: {
        signal: 'Байланыш',
        shelter: 'Баш калка',
        water: 'Суу',
        hazard: 'Коркунуч'
      },
      offTrailAlert: 'Чыйырдан чыгып кеттиңиз!',
      backToTrail: 'Чыйырга кайтуу багыты',
      gpsWaiting: 'GPS спутниктерин издөөдө...',
      gpsError: 'GPS жеткиликсиз. Телефондун геолокациясын күйгүзүңүз.',
      simulatedBadge: 'СИМУЛЯЦИЯ GPS (ТЕСТ)',
      simDisable: 'Өчүрүү',
      simTitle: 'GPS Симулятор (Бөлмөдө текшерүү үчүн)',
      simEnable: 'Симуляцияны күйгүзүү',
      simTrailhead: 'Маршрут башы',
      simOffTrail: 'Чыйырдан сырт (+220м)',
      simSummit: 'Чоку / Ашуу',
      pointsRecorded: 'Жазылган чекиттер',
      statWalked: 'Басылды',
      statClimb: 'Көтөрүлүү',
      statToFinish: 'Финишке чейин',
      centerOnMe: 'Менин ордум',
      fitRoute: 'Маршрут',
      basemapTopo: 'Топо',
      basemapLabel: 'Картанын түрү',
      basemapClean: 'Так карта',
      startMarker: 'Старт',
      finishMarker: 'Финиш',
      tileFallbackNotice: 'Топо-сервер жай иштеп жатат — так картага которулду',
      noMapTitle: 'Бул түзмөктө карта ачылган жок',
      noMapBody: 'Картага WebGL графикасы керек, ал бул жерде иштеген жок. Баракты кайра жүктөңүз же башка браузерди колдонуңуз. Таймер, SOS жана GPS иштейт.',
      noMapSketch: 'Картанын ордуна жолдун схемасы: түндүк жогоруда, жашыл чекит — башталышы, көк чекит — сиз.',
      sketchLabel: 'Жолдун схемасы',
      bgGpsActiveBadge: 'Фондук GPS иштеп жатат (экранды өчүрсө болот)',
      community: {
        addPointBtn: '+ Чекит / Коркунуч',
        pickOnMapBtn: 'Картадан тандоо',
        useMyGpsBtn: 'Менин GPS',
        pickingBanner: 'Картадагы так жерди басыңыз',
        cancelPick: 'Жокко чыгаруу',
        modalTitle: 'Картага маанилүү чекит кошуу',
        modalSafetyNote:
          'Жалган маалымат болбошу үчүн жаңы чекиттер адегенде @AlaTooGuardBot модераторунан өтөт. Сиз аны дароо өз картаңызда көрөсүз.',
        typeLabel: 'Чекиттин түрү',
        titleLabel: 'Кыскача аталышы *',
        titlePlaceholders: {
          signal: 'Мисалы: Аскадагы 4G / SMS чекити',
          shelter: 'Мисалы: Таш баш калка / чабан үйү',
          water: 'Мисалы: Чыйыр боюндагы булак',
          hazard: 'Мисалы: Көпүрөнү суу алып кетти / Көчкү'
        },
        operatorLabel: 'Оператор жана сигнал (эгер байланыш болсо)',
        noteLabel: 'Сүрөттөмө (кошумча)',
        notePlaceholder: 'Так белгилер, сезон же коркунучтун деңгээли...',
        authorLabel: 'Атыңыз же гид аты (кошумча)',
        authorPlaceholder: 'Мисалы: Азамат (гид)',
        elevationLabel: 'Бийиктик (м)',
        coordsLabel: 'Координаттар',
        submitBtn: 'Текшерүүгө жөнөтүү',
        submittingBtn: 'Сакталууда...',
        invalidCoordsError: 'Координаттар Кыргызстандын аймагында болушу керек.',
        toastQueuedOffline: 'Оффлайн сакталды — интернет чыкканда автоматтык жөнөтүлөт.',
        toastSentModeration: '@AlaTooGuardBot модераторуна жөнөтүлдү! Өз картаңызда көрүнүп турат.',
        toastRateLimited: 'Лимиттен ашты (саатына 5 чекит). Телефонго сакталды — кийинчерээк жөнөтүлөт.',
        verifiedBadge: 'Текшерилди',
        pendingBadge: 'Модерацияда (сизге гана көрүнөт)',
        offlinePendingBadge: 'Оффлайн кезекте',
        confirmBtn: 'Ырастоо +1',
        confirmedBtn: 'Ырасталды',
        communityCountLabel: 'Коомчулук чекиттери'
      }
    },
    timer: {
      title: '«Мен кайттым» таймери',
      subtitle:
        'Белгиленген убакта белги бербесеңиз, жакындарыңыз маршрутуңузду жана сүрөтүңүздү дароо алат.',
      routeLabel: 'Маршрут',
      groupSize: 'Топтогу адамдардын саны',
      inviteGroup: 'Топту чакыруу',
      organizer: 'Уюштуруучу',
      familyAlarm: 'Үй-бүлөм да эскертүү алсын',
      groupError: 'Шилтеме ачылган жок. Интернетти жана шилтемени текшериңиз.',
      groupMapMissing: 'Бул маршруттун картасы бул түзмөктө жок.',
      groupPrivacy: 'Катышуучулар маршрутту, кайтуу убактысын жана атыңызды гана көрүшөт. Фамилияңыз, кийимиңиз жана координаттарыңыз алардын жакындарына тревога болгондо гана жетет.',
      hikerName: 'Аты-жөнүңүз',
      hikerPlaceholder: 'Мисалы: Айбек Токтосунов',
      deadlineLabel: 'Кайтуу мөөнөтү',
      contactName: 'Жакын адамдын аты',
      contactPlaceholder: 'Мисалы: Апам / Досум Азамат',
      contactChannel: 'Байланыш (@Telegram, WhatsApp тел. же Email)',
      contactChannelPlaceholder: '@username, телефон же email',
      clothingLabel: 'Кийимиңиздин өңү жана белгилери (издөө үчүн маанилүү!)',
      clothingPlaceholder: 'Сары куртка, кара рюкзак, көк шым, 2 киши',
      photoLabel: 'Кийимиңиздин сүрөтү (милдеттүү эмес)',
      photoHint: 'Дрон же куткаруучулар үчүн өтө пайдалуу',
      activateBtn: 'Тоого чыктым — Таймерди күйгүзүү',
      activeTitle: 'Таймер иштеп жатат',
      remaining: 'Калган убакыт',
      overdueLabel: 'МӨӨНӨТ ӨТҮП КЕТТИ!',
      imSafeBtn: 'МЕН ТҮШТҮМ — БААРЫ ЖАКШЫ',
      extendBtn: '+1 саат узартуу',
      cancelBtn: 'Жокко чыгаруу',
      shareCardTitle: 'Чыгар алдында жакындарыңызга жөнөтүңүз',
      copyCardBtn: 'Маалыматты көчүрүү',
      copied: 'Көчүрүлдү!',
      sendTelegramBtn: 'Telegram аркылуу жөнөтүү',
      sendWhatsappBtn: 'WhatsApp аркылуу',
      sendEmailBtn: 'Email жөнөтүү',
      bishkekTimeHint: 'Бишкек убактысы (КР)',
      reminderBanner: 'Контролдук убакытка аз калды! Коопсуз болсоңуз белги бериңиз:',
      reminderCheckInBtn: 'Мен коопсузмун',
      previewRescueBtn: 'Куткаруу барагын көрүү',
      cloudSynced: 'Серверге сакталды (авто-билдирүү даяр)',
      localOnlyNotice:
        'Азыр локалдык режимде: интернет жок кезде да иштейт. Жакындарыңызга төмөнкү маалыматты жөнөтүп коюңуз.',
      connectTelegramBotBtn: 'Telegram авто-билдирүүнү кошуу',
      telegramLinkedBadge: 'Telegram туташтырылды (авто-тревога иштейт)',
      telegramBotPendingHint:
        'Бул шилтемени жакыныңызга жөнөтүңүз — ал ботто Start басса, телефонуңуз өчүп калса да сервер өзү тревога жөнөтөт.',
      changeNotSentTitle: 'Жакындарыңыз азырынча билишпейт',
      changeNotSentBody:
        'Байланыш жок: таймердеги акыркы аракетиңиз («Мен түштүм», «+1 саат» же жокко чыгаруу) серверге жете элек. Интернет пайда болоору менен тиркеме аны өзү жөнөтөт. Ага чейин мөөнөт өтүп кетсе, жакындарыңызга тревога барат: байланыш болгондо аларга чалыңыз же жазыңыз.',
      alertNotOnServerTitle: 'Таймер азырынча серверде жок',
      alertNotOnServerBody: 'Интернет жок болсо тревога иштебейт. Телефон байланышка чыкканда тиркеме таймерди өзү жөнөтөт. Таймерди байланыш бар жерде, ылдыйда күйгүзгөн жакшы.',
      alertServerDownTitle: 'Тревога сервери жооп бербей жатат',
      alertServerDownBody: 'Таймер телефондо сакталды, бирок сервер аны кабыл алган жок, ошондуктан автоматтык тревога азыр жөнөтүлбөйт. Төмөндөгү карточканы жакындарыңызга жөнөтүп, макулдашыңыз: белгиленген убакытка чейин байланышка чыкпасаңыз, алар 112ге чалышат. Тиркеме таймерди жөнөтүүгө аракетин улантат.',
      alertNobodyTitle: 'Тревоганы азыр эч ким албайт',
      alertInvitedNote: 'Бот жакыныңызга Telegram аркылуу чакыруу жөнөттү. Ал «Ооба, мен байланышмын» баскычын басканда бул жерде «туташты» деп чыгат.',
      alertNobodyBody: 'Сервер тревоганы жакыныңызга Telegram аркылуу жөнөтөт. Жакыныңыз @{bot} ботунда Start баскычын баспаса, мөөнөт өтүп кетсе да эч кимге билдирүү келбейт. Ага шилтемени жөнөтүңүз: ал басканда бул жерде «туташты» деп чыгат.',
      alertSendLinkBtn: 'Шилтемени Telegram аркылуу жөнөтүү',
      alertOpenBotBtn: 'Шилтемени көчүрүү',
      alertEmailTitle: 'Тревога email аркылуу жөнөтүлөт',
      alertEmailBody: 'Мөөнөт өтүп кетсе, тревога {email} дарегине келет. Ишенимдүүрөөк болушу үчүн жакыныңыз Telegram ботун да туташтырсын.',
      watchersCount: 'Туташкан жакындар: {n}/3',
      addAnotherHint: 'Тревоганы туташкандардын баары алат. Шилтемени дагы бирөөгө жөнөтсөңүз болот.',
      addAnotherBtn: 'Шилтемени дагы бирөөгө жөнөтүү',
      hikerRemindBtn: 'Мага Telegram аркылуу эскертүү',
      hikerRemindHint: 'Мөөнөткө 30 мүнөт калганда бот сизге «Мен кайттым» жана «+1 саат» баскычтары менен жазат. Экран өчүк болсо ыңгайлуу.',
      hikerLinkedNote: 'Бот сизге мөөнөткө 30 мүнөт калганда эскертет',
      testAlertBtn: 'Байланышты текшерүү',
      testAlertSending: 'Жөнөтүлүүдө…',
      testAlertOk: 'Текшерүү билдирүүсү жөнөтүлдү. Жакындарыңыздан алганын сураңыз.',
      testAlertNotLinked: 'Жакыныңыз ботту азырынча туташтыра элек.',
      testAlertLimit: 'Текшерүүнү саатына 3 жолу гана жөнөтүүгө болот.',
      testAlertFailed: 'Жөнөтүлгөн жок: интернет жок же Telegram ката кайтарды. Кайра аракет кылыңыз.',
      contactPhoneHint: 'Телефон номери боюнча сервер тревога жөнөтө албайт. Таймерди күйгүзгөндөн кийин жакыныңызга бот шилтемесин жөнөтүңүз, ал Start баскычын басат.',
      nightDeadlineHint: 'Түнкү мөөнөт: тревога келгенде жакындарыңыз уктап жатышы мүмкүн жана аны дароо байкабайт. Мөөнөттү кечке коюп, керек болсо узартканыңыз жакшы.',
      historyTitle: 'Акыркы чыгуулар',
      statusLabels: {
        active: 'Активдүү',
        checked_in: 'Кайтты',
        overdue: 'Мөөнөт өттү',
        cancelled: 'Токтотулду'
      }
    },
    rescue: {
      title: 'КУТКАРУУ МААЛЫМАТЫ (DEAD MAN’S SWITCH)',
      backToApp: 'Колдонмого кайтуу',
      liveCloudBadge: 'Булуттан жаңыланууда (ар 15 сек)',
      lastUpdatedLabel: 'Акыркы жаңылануу',
      statusOverdue: 'ШАШЫЛЫШ: ЖҮРГҮНЧҮ БЕЛГИЛЕНГЕН УБАКЫТТА КАЙТКАН ЖОК!',
      statusActive: 'АКТИВДҮҮ МАРШРУТ: УБАКЫТ КҮТҮЛҮҮДӨ',
      statusSafe: 'КООПСУЗ: ЖҮРГҮНЧҮ ТҮШКӨНҮН ТАСТЫКТАДЫ',
      statusCancelled: 'ТОКТОТУЛДУ: ТУРИСТ ТАЙМЕРДИ ЖАПТЫ',
      planOwnHikeTitle: 'Өз жүрүшүңүздү пландаңыз',
      planOwnHikeDesc: 'Оффлайн карталар, тоодогу аба ырайы жана «Мен кайттым» таймери — бекер жана каттоосуз.',
      planOwnHikeBtn: 'AlaToo Guard ачуу',
      hiker: 'Жүргүнчү',
      route: 'Маршрут',
      deadline: 'Кайтуу мөөнөтү',
      lastKnown: 'Акыркы белгилүү координаттар',
      routeStartNoGps: 'Телефон GPS координаттарын жөнөткөн жок. Маршруттун башталышы:',
      clothing: 'Кийим жана жабдуу',
      emercomTitle: 'Эмне кылуу керек (ӨКМ КР / МЧС)',
      emercomSteps: [
        'Оболу жүргүнчүгө чалып жана SMS жазып көрүңүз (байланыш кечигип жетиши мүмкүн).',
        '112 номерине чалып, төмөндөгү маршрутту, координаттарды жана кийиминин өңүн так айтыңыз.',
        'ӨКМ операторуна акыркы координаттарды WhatsApp/Telegram аркылуу жөнөтүп коюңуз.'
      ],
      call112: '112ге чалуу',
      openGoogleMaps: 'Картада ачуу',
      copyEmercomBriefBtn: '112 (ӨКМ) үчүн сводканы көчүрүү',
      shareWhatsapp112Btn: 'WhatsApp аркылуу бөлүшүү',
      briefCopied: 'Сводка көчүрүлдү!',
      notFound: 'Бул куткаруу токени табылган жок же мөөнөтү бүткөн.',
      notFoundHelp: 'Балким турист таймерди жапкандыр, же шилтеме эскирген же толук көчүрүлгөн эмес. Тынчсызданып жатсаңыз, ага чалыңыз. Байланышка чыкпаса жана кайтуу убактысы өтүп кетсе, 112ге чалыңыз.',
      callRescueBtn: '112ге чалуу',
      noConnection: 'Сервер менен байланыш жок.',
      noConnectionHelp: 'Тревога карточкасын жүктөө мүмкүн болгон жок. Интернетти текшериңиз: барак өзү кайра аракет кылат. Тынчсызданып жатсаңыз, туристке чалыңыз; байланышка чыкпаса жана кайтуу убактысы өтүп кетсе, 112ге чалыңыз.',
      staleNote: 'Сервер менен байланыш жок: акыркы алынган маалымат көрсөтүлүүдө. Барак өзү кайра аракет кылат.',
      ttlNotice: 'Купуялуулук үчүн бул барак 7 күндөн кийин автоматтык түрдө өчүрүлөт.'
    },
    guides: {
      title: 'Оффлайн аман калуу эскертмеси',
      subtitle: 'Интернетсиз иштейт. Чоң арип, так кадамдар.',
      offlineBadge: 'Оффлайн жеткиликтүү',
      versionLabel: 'Версия',
      privacyLabel: 'Купуялык саясаты',
      updateTitle: 'Тиркеменин жаңы версиясы чыкты',
      updateBody: 'Жүктөп алып, эскисинин үстүнө орнотуңуз: карталар, медициналык карточка жана тректер сакталат.',
      updateDownload: 'Жүктөп алуу',
      updateLater: 'Кийинчерээк'
    },
    sos: {
      exitSos: 'SOS режиминен чыгуу',
      emergencyTitle: 'ӨЗГӨЧӨ КЫРДААЛ • SOS',
      call112: '112 (ӨКМ) ЧАЛУУ',
      sendSms: 'SOS SMS ЖӨНӨТҮҮ',
      smsRecipient: 'SMS кимге',
      smsNoRecipient: 'Алуучуну SMS тиркемесинде тандаңыз. Таймерге байланыш номерин жазсаңыз, ал өзү коюлат.',
      smsNot112Note: "112 SMS кабыл алары тастыкталган эмес — адегенде 112ге чалыңыз. SOS-SMS жакыныңызга барат, ал координаттарды куткаруучуларга берет.",
      copyCoords: 'Координатты көчүрүү',
      copied: 'Көчүрүлдү',
      coordsLabel: 'Координаттар',
      altitudeLabel: 'Бийиктик',
      accuracyLabel: 'Тактык',
      updatedLabel: 'Жаңыланды',
      justNow: 'азыр эле',
      minAgo: 'мүн мурун',
      noGpsYet: 'GPS сигналы күтүлүүдө...',
      noFixWarning: 'GPS сиздин жайгашкан жериңизди азырынча аныктай элек. Төмөндө — маршруттун башталышы, СИЗДИН ЖЕРИҢИЗ ЭМЕС. Ачык асман астына чыгып, бир мүнөт күтүңүз.',
      trailheadLabel: 'Маршруттун башталышы (сиздин жериңиз эмес)',
      compassNeedsGps: 'Компас жана аралыктар GPS сигналы келгенде көрүнөт.',
      simulatedBadge: 'GPS СИМУЛЯЦИЯСЫ (ТЕСТ) — чыныгы координаттар эмес',
      nearestLandmark: 'Эң жакын багыт',
      nearestSignal: 'Жакын байланыш чекити',
      nearestShelter: 'Жакын баш калка',
      compassTitle: 'Куткаруу компасы (Оффлайн)',
      enableCompass: 'Компасты күйгүзүү',
      compassHeading: 'Багыт',
      whistleStart: 'Ышкырык 3кГц (SOS)',
      whistleStop: 'Ышкырыкты өчүрүү',
      whistleActiveHint: 'Акустикалык маяк иштеп жатат • 3.0–3.2 кГц (SOS Морзе)',
      strobeStart: 'Экран жаркылдагы (SOS)',
      strobeStop: 'Жаркылдакты өчүрүү',
      torchStart: 'Кол чырак SOS (вспышка)',
      torchStop: 'Чыракты өчүрүү',
      torchUnsupported: 'Чырак жок — экран жаркылдагы жанды',
      wakeLockActive: 'Экран өчпөйт',
      issueTypeLabel: 'Кырдаал түрү (SMS үчүн)',
      issues: {
        LOST: 'Адаштым',
        INJURY: 'Жаракат',
        ALTITUDE: 'Бийиктик оорусу',
        COLD: 'Үшүк / Суук'
      },
      smsPreview: 'SMS тексти (<160 белги):',
      batteryTitle: 'Батареянын заряды',
      saverOn: 'Зарядды үнөмдөө: күйүк',
      saverOff: 'Зарядды үнөмдөөнү күйгүзүү',
      saverHint: 'Экран кадимкидей өчө алат. Кайра күйгүзгөндө координаттар жана SOS баскычтары ушул жерде болот.',
      estimate: 'Ушундай чыгым менен болжол менен {time} жетет',
      estimatePending: 'Канча убакытка жетерин бир нече мүнөттөн кийин эсептейбиз',
      lowBatteryHint: 'Заряд аз калды — үнөмдөөнү күйгүзүңүз',
      batteryTips: 'Заряд көбүрөөк жетиши үчүн: экрандын жарыгын азайтыңыз, башка тиркемелерди жабыңыз, телефонду кийимдин ичинде жылуу кармаңыз. Кыска сүйлөшүңүз.',
      hoursShort: 'саат',
      minutesShort: 'мүн'
    },
    pwaInstall: {
      installBtn: 'Тиркемени орнотуу',
      guideTitle: 'Башкы экранга кошуу (оффлайн иштейт)',
      iosStep:
        'Safari’де «Бөлүшүү» (↑) баскычын басып → «Башкы экранга» (Add to Home Screen) тандаңыз. Android Chrome’до: ⋮ → «Орнотуу».',
      inAppNote:
        'Эгер Telegram ичинен ачылса: жогорку бурчтагы ⋮ же браузер белгисин басып, Safari / Chrome аркылуу ачыңыз.',
      closeBtn: 'Түшүндүм',
      hintIosTitle: "iPhone'го орнотуңуз",
      hintIosBody: "Safari'нин ылдыйындагы «Бөлүшүү» ↑ баскычын басып, «Башкы экранга» тандаңыз. Ошондо тиркеме тоодо тармаксыз иштейт.",
      hintInAppTitle: 'Браузерде ачыңыз',
      hintInAppBody: 'Instagram же Telegram ичинен тиркемени орнотууга болбойт, оффлайн карталар өчүп калышы мүмкүн. ⋯ басып, «Браузерде ачуу» (Safari же Chrome) тандаңыз.',
    },
    telegramPromo: {
      channelTitle: 'Telegram-канал @alatooguard',
      channelDesc: 'Чыйырлардын абалы, ашуулар боюнча маалымат жана жаңылыктар',
      subscribeBtn: 'Катталуу',
      botChipLabel: 'Бот @AlaTooGuardBot',
      instagramLabel: 'Instagram @alatooguard',
      timerBotHint:
        'Жакын адамыңыз @AlaTooGuardBot ботунда алдын ала Start басып койсо, бот ага @username боюнча чакыруу жөнөтөт: ал «Ооба, мен байланышмын» дегенде авто-тревога кошулат.',
      openBotBtn: 'Ботту ачуу',
      guidesCommunityTitle: 'Telegram’дагы AlaToo Guard коомчулугу',
      guidesCommunityDesc:
        'Каналга катталып, тоого чыгарда 112/GPS авто-тревога ботун кошуп алыңыз.'
    },
    medical: {
      title: 'Медициналык карточка',
      hint: 'Жолго чыкканга чейин толтуруңуз. Ушул телефондо гана сакталат жана SOS экранында куткаруучуларга көрсөтүлөт.',
      bloodType: 'Кан тобу',
      bloodUnknown: 'Билбейм',
      allergies: 'Аллергия',
      allergiesPlaceholder: 'мисалы, пенициллин, аары чагуу',
      medications: 'Дайыма ичкен дарылар',
      medicationsPlaceholder: 'мисалы, инсулин',
      conditions: 'Өнөкөт оорулар',
      conditionsPlaceholder: 'мисалы, астма, диабет',
      save: 'Сактоо',
      saved: 'Сакталды',
      clear: 'Тазалоо',
      edit: 'Өзгөртүү',
      fill: 'Толтуруу',
      empty: 'Карточка толтурулган эмес',
      smsNote: 'SMSке кан тобу жана аллергия, дары тууралуу белгилер гана кетет.'
    },
    safety: {
      offTrailTitle: 'Сиз жолдон чыгып кеттиңиз',
      offTrailBody: 'Изге чейин {distance}, багыты {bearing}. Картаны ачып, изге кайтыңыз.',
      noTrailTitle: 'Бул жерде картада чыйыр жок',
      noTrailBody: 'Үзүк сызык багытты гана көрсөтөт, ал жерден өтүү кыйын болушу мүмкүн. Жерди карап жүрүңүз; шектенсеңиз, акыркы чыйырга кайтыңыз.',
      turnBackSoonTitle: 'Жакында артка кайтуу керек',
      turnBackSoonBody: 'Караңгы киргенге чейин түшүү үчүн {time} чейин артка буруңуз.',
      turnBackNowTitle: 'Артка кайтуу убактысы келди',
      turnBackNowBody: 'Азыр кайтпасаңыз, түшүү караңгыга туш келет. Күн батышы болжол менен {sunset}.',
      afterSunsetBody: 'Күн батып кетти. Мындан ары өйдө барбаңыз; жол көрүнбөсө — ордуңузда калып, жылуу кийинип, 112ге чалыңыз.',
      lowBatteryTitle: 'Заряд {pct}%',
      lowBatteryBody: 'Жакыныңызга азыр жайгашкан жериңизди жөнөтүңүз («Мен бул жердемин»), эко-режимди күйгүзүңүз жана текшерүүлөрдүн ортосунда учак режимин колдонуңуз.',
      trackResumedTitle: 'Тректи жазуу улантылды',
      trackResumedBody: '{from} – {to} аралыгында колдонмо жабык болуп, трек жазылган жок.',
      trackResumedBatteryHint: 'Жолдо телефон аны жаппашы үчүн AlaToo Guard үчүн батареяны үнөмдөөнү өчүрүңүз.',
      checkInTitle: 'Мен бул жердемин, баары жакшы',
      checkInHint: 'Жакыныңызга координаттарды SMS же Telegram аркылуу жөнөтүңүз — SOS режимисиз.',
      checkInNeedsGps: 'GPS жайгашкан жериңизди тапканда баскычтар иштейт.',
      checkInSmsTo: 'SMS алат',
      checkInSms: 'SMS',
      checkInShare: 'Бөлүшүү',
      checkInCopied: 'Көчүрүлдү',
      backToStartTitle: 'Башталышка кайтуу',
      backToStartTrack: 'тректин башына',
      backToStartTrailhead: 'маршруттун башына',
      backToStartHint: 'Бул түз багыт. Жол менен кайтыңыз: капталды түз кесип өтүү коркунучтуу.',
      compassOn: 'Жебе компас боюнча бурулат',
      compassNorthUp: 'Компас жок: жебе түндүк жогору болгондогу багытты көрсөтөт',
      compassEnable: 'Компасты күйгүзүү',
      openMap: 'Картаны ачуу',
      dismiss: 'Жабуу',
      stormPossible: 'Чагылган болушу мүмкүн',
      stormLikely: 'Чагылган күтүлөт',
      stormAdvice: '{time} баштап. Түшкө чейин кырдан жана чокулардан ылдый болуңуз.',
      bgGpsHintTitle: 'Тиркемени экранда ачык кармаңыз',
      bgGpsHintIos: "iPhone'до GPS тиркеме экранда ачык турганда гана жазылат. Экран өчсө же башка тиркеме ачылса, трек жана жакыныңыз көргөн акыркы координаттар жаңыланбай калат. Таймердин тревогасы баары бир серверден жөнөтүлөт.",
      bgGpsHintWeb: 'Браузерде GPS экран өчкөндө токтойт. Ошондо трек жана жакыныңыз көргөн акыркы координаттар жаңыланбай калат. Таймердин тревогасы баары бир серверден жөнөтүлөт.',
      bgGpsHintApk: 'Экран өчүп турганда жазуу үчүн Android тиркемесин орнотуңуз',
      bgBatteryHintTitle: 'Телефон GPSти өзү токтотпосун',
      bgBatteryHintBody:
        'Кээ бир телефондор (Xiaomi, Samsung, Huawei жана башкалар) батареяны үнөмдөө үчүн фондогу тиркемелерди токтотот. Чыгаар алдында: Жөндөөлөр → Тиркемелер → AlaToo Guard → Батарея → «Чектөөсүз».'
    }
  },
  ru: {
    appName: 'AlaToo Guard',
    appSubtitle: 'Безопасность в горах • Оффлайн',
    pageTitle: 'безопасность в горах Кыргызстана',
    skipToContent: 'Перейти к содержимому',
    online: 'Онлайн',
    offline: 'Оффлайн режим',
    tabs: {
      routes: 'Маршруты',
      map: 'Карта',
      timer: 'Таймер',
      guides: 'Памятка'
    },
    sosHoldLabel: 'SOS (удерживать 2с)',
    sosHoldShort: 'SOS · 2с',
    sosHolding: 'Удерживайте...',
    theme: {
      title: 'Вид приложения',
      hint: 'На ярком солнце лучше читается светлая тема. Тёмная бережёт батарею.',
      light: 'Светлая тема',
      dark: 'Тёмная тема',
      auto: 'Как в телефоне'
    },
    disclaimer: {
      title: 'Важное предупреждение о безопасности',
      body1:
        'AlaToo Guard — вспомогательный инструмент для гор. Он не заменяет здравый смысл, тёплое снаряжение, регистрацию в МЧС и звонок на 112.',
      body2:
        'Точки связи и укрытия собраны сообществом. Всегда проверяйте погоду перед выходом и старайтесь не ходить в горы в одиночку.',
      body3:
        'Если портится погода или темнеет — поворачивайте назад, не рискуйте жизнью.',
      privacyLinkLabel: 'Политика конфиденциальности',
      accept: 'Понимаю, продолжить',
      introTitle: 'Сходите в горы и вернитесь',
      introBody: 'AlaToo Guard — бесплатное приложение для гор Кыргызстана. Работает без связи.',
      introMapTitle: 'Карта без связи',
      introMapBody: 'Скачайте маршрут дома: карта, трек и описание откроются без интернета.',
      introTimerTitle: 'Таймер «Я вернулся»',
      introTimerBody: 'Не отметитесь вовремя — бот пришлёт близкому тревогу с маршрутом и последней точкой.',
      introSosTitle: 'Кнопка SOS',
      introSosBody: 'Удерживайте красную кнопку 2 секунды: 112, SMS с координатами, фонарик и свисток.',
      introNext: 'Дальше'
    },
    routes: {
      title: 'Горные маршруты',
      subtitle: 'Перед выходом проверьте погоду на высоте и скачайте карту оффлайн.',
      difficulty: {
        easy: 'Лёгкий',
        moderate: 'Средний',
        hard: 'Сложный'
      },
      elevation: 'Высота',
      distance: 'Дистанция',
      duration: 'Время',
      offlineReady: 'Готово оффлайн',
      downloadOffline: 'Скачать оффлайн',
      downloading: 'Загрузка',
      redownload: 'Обновить кэш',
      openMap: 'Открыть на карте',
      startTimer: 'Включить таймер',
      weatherTitle: 'Погода на верхней точке (с учётом высоты)',
      weatherSummit: 'Наверху',
      weatherNight: 'Ночью мин.',
      weatherWind: 'Ветер',
      windUnit: 'км/ч',
      gearTitle: 'Что взять с собой',
      storyBtn: 'Картинка для сторис',
      regionPackTitle: 'Маршрутов региона без оффлайн-карты: {n}',
      regionPackBtn: 'Скачать все',
      regionPackProgress: 'Скачиваю {i} из {n}…',
      regionPackDone: 'Все маршруты региона готовы оффлайн ({n})',
      readyTitle: 'Готовность к походу',
      mapLabel: 'Офлайн-карта',
      resume: 'Продолжить',
      gpsOk: 'GPS определил позицию',
      gpsMissing: 'Нет свежих координат GPS',
      gpsCheck: 'Проверить',
      weatherAge: 'Погода · {n} мин назад',
      weatherOld: 'Устарела',
      refresh: 'Обновить',
      refreshFailed: 'Не удалось обновить',
      timerReady: 'Таймер включён, контакт подключён',
      timerMissing: 'Таймер не установлен',
      contactMissing: 'Таймер включён. Проверьте связь с контактом',
      timerLink: 'Таймер',
      areaEstimate: 'Всего маршрутов: {n} · около {tiles} тайлов',
      packFailed: 'Карта загружена не полностью.',
      regionPackHint: 'Карты займут место на телефоне — лучше качать по Wi-Fi.',
      regionPackCancel: 'Остановить',
      storySaved: 'Картинка сохранена',
      storyTitle: 'Картинка для сторис',
      storyClose: 'Закрыть',
      storyRendering: 'Готовим картинку…',
      storyError: 'Не удалось собрать картинку.',
      storyRetry: 'Попробовать снова',
      storyShare: 'В сторис / Поделиться',
      storyDownload: 'Скачать',
      storyDownloaded: 'Сохранено',
      storyCopyLink: 'Ссылка',
      storyCaptionTitle: 'Подпись к посту',
      storyCaptionCopy: 'Скопировать',
      storyCaptionCopied: 'Скопировано',
      planTitle: 'План на завтра',
      planTomorrow: 'Завтра',
      planDayAfter: 'Послезавтра',
      planDayTemp: '{date}: днём / ночью',
      planWindRain: 'Ветер · осадки',
      planDaylight: 'Светлое время',
      planStartBy: 'Выходите не позже {time}: маршрут ~{hours} ч, вернётесь за 30 минут до заката.',
      planStorm: 'Выходите на рассвете ({start}), чтобы до грозы спуститься ниже гребней.',
      planTooLong: 'Маршрут не помещается в светлое время ({sunrise}–{sunset}): планируйте ночёвку или выберите маршрут короче.',
      planRemind: 'Напомнить в Telegram накануне',
      planRemindHint: 'Бот пришлёт прогноз на этот день накануне в 18:00.',
      planMultiDay: 'Многодневный маршрут: смотрите прогноз на каждый день и места ночёвок.',
      planOffline: 'Прогноз сохраняется в телефоне — будет виден без сети.',
      storyShareFailed: 'Меню «Поделиться» не открылось — скачайте картинку и добавьте её в Instagram вручную.',
      storyHintShare: '«Поделиться» → Instagram → История. Или скачайте и опубликуйте позже.',
      storyHintDownload: 'Скачайте картинку и добавьте её в сторис Instagram с телефона.',
      storySaveFailed: 'Не удалось сохранить картинку. Попробуйте «Поделиться».',
      storySavedTo: 'Сохранено в папку',
      weatherSunset: 'Закат',
      turnBackBy: 'Повернуть назад до',
      turnBackLate: 'Уже поздно выходить — вернётесь в темноте!',
      weatherCached: 'Из оффлайн-кэша',
      weatherUnavailable: 'Нет сохранённого прогноза оффлайн',
      baselineNotice:
        'Маршруты примерные: взяты из открытой карты OpenStreetMap или нанесены вручную и на местности не проверены. Перед выходом уточните тропу у гида.',
      borderPermit: 'Нужен погранпропуск',
      regions: {
        all: 'Все',
        chuy: 'Чуй',
        issykkul: 'Иссык-Куль',
        naryn: 'Нарын',
        jalalabad: 'Джалал-Абад',
        osh: 'Ош / Алай',
        talas: 'Талас',
        batken: 'Баткен',
        custom: 'Мои GPX'
      },
      importGpx: 'Импорт .GPX',
      gpxImported: 'GPX-маршрут добавлен!',
      gpxInvalid: 'Файл .GPX повреждён или не содержит координат.',
      deleteCustom: 'Удалить',
      elevationProfile: 'Профиль высот',
      filtersBtn: 'Фильтры',
      filterKind: 'Тип похода',
      filterDifficulty: 'Сложность',
      filterSort: 'Сортировка',
      filterSeason: 'Сезон',
      showRoutes: 'Показать маршруты: {n}',
      baselineShort: 'Маршруты примерные: уточните тропу у гида',
      noTrailFlag: 'Есть участки без тропы',
      overviewMap: 'Карта маршрутов из списка',
      searchPlaceholder: 'Поиск: тропа, озеро, перевал',
      clearFilters: 'Сбросить фильтры',
      noResults: 'По вашему запросу маршрутов не найдено.',
      statsRoutes: 'маршрутов',
      statsCorridors: 'направлений',
      anyDifficulty: 'Любая сложность',
      variationsLabel: 'Вариации маршрута',
      showMoreBtn: 'Показать ещё',
      sourceCurated: 'Нужна проверка гида',
      sourceOsm: 'OSM',
      sourceGpx: 'GPX',
      sourceGuide: 'Трек гида',
      sourceNoteGuide:
        'Линия — GPS-трек гида {who}, записанный на этом маршруте {date}. Условия меняются — уточните у гида перед выходом.',
      sourceNoteCurated:
        'Примерный маршрут: точки нанесены вручную, линия проложена автоматически по тропам и дорогам открытой карты OpenStreetMap. На местности никто не проверял — уточните у гида перед выходом.',
      sourceNoteOsmBy:
        'Трек взят из открытой карты OpenStreetMap. Нанёс участник {who} в {year} году. Мы его на местности не проверяли — уточните у гида перед выходом.',
      sourceNoteOsm:
        'Трек собран из троп открытой карты OpenStreetMap. Мы его на местности не проверяли — уточните у гида перед выходом.',
      noTrailNote: 'Пунктир: на {km} км тропы на карте нет, линия показывает только направление.',
      openInOsm: 'Открыть в OSM',
      shareRoute: 'Поделиться',
      routeLinkCopied: 'Ссылка скопирована',
      categories: {
        all: 'Все сценарии',
        day_hike: 'На 1 день',
        multi_day: 'Многодневные',
        lake: 'Озёра',
        waterfall: 'Водопады',
        summit_pass: 'Перевалы / Пики',
        canyon_gorge: 'Каньоны / Ущелья',
        hot_spring: 'Источники',
        horse_mtb: 'Конные / Вело'
      },
      sortOptions: {
        featured: 'Популярные',
        distance_asc: 'Сначала короткие',
        distance_desc: 'Сначала длинные',
        elevation_desc: 'По высоте (макс)',
        duration_asc: 'Сначала быстрые'
      }
    },
    map: {
      title: 'Оффлайн-карта и след',
      selectRoute: 'Маршрут',
      routeFilterPlaceholder: 'Поиск',
      publicGpsTracesChip: 'GPS-треки',
      variantsBarLabel: 'Вариации',
      startTracking: 'Писать трек',
      stopTracking: 'Стоп трек',
      clearTrack: 'Сброс',
      exportGpx: 'Экспорт .GPX',
      gpxSaved: 'Сохранено',
      shareTrack: 'Поделиться треком',
      ecoMode: 'Эко батарея',
      ecoDesc: 'Точка трека раз в 30 с вместо 5 с. Сберегает заряд на холоде',
      ecoDescNative: 'Точка трека раз в 30 с, GPS не чаще раза в 10 с. Сберегает заряд на холоде',
      layers: {
        signal: 'Связь',
        shelter: 'Укрытия',
        water: 'Вода',
        hazard: 'Опасности'
      },
      offTrailAlert: 'Вы сошли с тропы!',
      backToTrail: 'Обратно к тропе',
      gpsWaiting: 'Поиск спутников GPS...',
      gpsError: 'Нет доступа к GPS. Разрешите геолокацию на устройстве.',
      simulatedBadge: 'СИМУЛЯЦИЯ GPS (ТЕСТ)',
      simDisable: 'Отключить',
      simTitle: 'GPS-симулятор (для теста в помещении)',
      simEnable: 'Включить симуляцию',
      simTrailhead: 'Начало тропы',
      simOffTrail: 'Вне тропы (+220м)',
      simSummit: 'Вершина / Перевал',
      pointsRecorded: 'Точек в следе',
      statWalked: 'Пройдено',
      statClimb: 'Набор',
      statToFinish: 'До финиша',
      centerOnMe: 'Где я',
      fitRoute: 'Весь маршрут',
      basemapTopo: 'Топо',
      basemapLabel: 'Вид карты',
      basemapClean: 'Чёткая',
      startMarker: 'Старт',
      finishMarker: 'Финиш',
      tileFallbackNotice: 'Топо-тайлы перегружены — включена чёткая карта троп',
      noMapTitle: 'Карта на этом устройстве не открылась',
      noMapBody: 'Карте нужна графика WebGL, а здесь она не включилась. Перезагрузите страницу или попробуйте другой браузер. Таймер, SOS и GPS работают.',
      noMapSketch: 'Вместо карты схема тропы: север вверху, зелёная точка — старт, синяя — вы.',
      sketchLabel: 'Схема тропы',
      bgGpsActiveBadge: 'Фоновый GPS (экран можно выключить)',
      community: {
        addPointBtn: '+ Точка / Опасность',
        pickOnMapBtn: 'Указать на карте',
        useMyGpsBtn: 'Мои GPS',
        pickingBanner: 'Коснитесь карты, чтобы выбрать точку',
        cancelPick: 'Отмена',
        modalTitle: 'Сообщить точку связи или опасность',
        modalSafetyNote:
          'Чтобы на карте не было ложных укрытий, новые точки проверяет модератор через @AlaTooGuardBot. На вашей карте точка появится сразу.',
        typeLabel: 'Тип точки',
        titleLabel: 'Короткое название *',
        titlePlaceholders: {
          signal: 'Напр.: Выступ с сигналом O! / SMS',
          shelter: 'Напр.: Кош пастухов / Каменный навес',
          water: 'Напр.: Чистый родник у тропы',
          hazard: 'Напр.: Смыло мостик / Камнепад'
        },
        operatorLabel: 'Оператор и сеть (для точек связи)',
        noteLabel: 'Подробности (необязательно)',
        notePlaceholder: 'Ориентиры, глубина снега, состояние моста...',
        authorLabel: 'Ваше имя / гид (необязательно)',
        authorPlaceholder: 'Напр.: Азамат (гид)',
        elevationLabel: 'Высота (м)',
        coordsLabel: 'Координаты',
        submitBtn: 'Отправить на карту',
        submittingBtn: 'Сохранение...',
        invalidCoordsError: 'Координаты должны находиться в пределах Кыргызстана.',
        toastQueuedOffline: 'Сохранено оффлайн — отправится автоматически при появлении сети.',
        toastSentModeration: 'Отправлено модератору @AlaTooGuardBot! Точка уже видна на вашей карте.',
        toastRateLimited: 'Лимит отправок (5 в час). Точка сохранена локально и отправится позже.',
        verifiedBadge: 'Проверено',
        pendingBadge: 'На модерации (видите только вы)',
        offlinePendingBadge: 'В очереди оффлайн',
        confirmBtn: 'Подтверждаю +1',
        confirmedBtn: 'Подтверждено',
        communityCountLabel: 'Точек сообщества'
      }
    },
    timer: {
      title: 'Таймер «Я вернулся»',
      subtitle:
        'Если вы не отметитесь вовремя, близкие получат точный маршрут, фото вашей одежды и инструкцию для 112.',
      routeLabel: 'Маршрут',
      groupSize: 'Человек в группе',
      inviteGroup: 'Пригласить группу',
      organizer: 'Организатор',
      familyAlarm: 'Пусть мои близкие тоже получат тревогу',
      groupError: 'Не удалось открыть приглашение. Проверьте интернет и ссылку.',
      groupMapMissing: 'Карты этого маршрута нет на устройстве.',
      groupPrivacy: 'Участники увидят только маршрут, контрольное время и ваше имя. Фамилия, одежда и координаты дойдут до их близких только вместе с тревогой.',
      hikerName: 'Ваше имя',
      hikerPlaceholder: 'Например: Айбек Токтосунов',
      deadlineLabel: 'Контрольное время возврата',
      contactName: 'Контакт близкого',
      contactPlaceholder: 'Например: Мама / Друг Азамат',
      contactChannel: 'Телефон, @Telegram или Email близкого',
      contactChannelPlaceholder: '@username, телефон или email',
      clothingLabel: 'Описание одежды и группы (критично для поиска!)',
      clothingPlaceholder: 'Жёлтая куртка, чёрный рюкзак, синие штаны, нас двое',
      photoLabel: 'Фото одежды перед выходом (необязательно)',
      photoHint: 'Очень помогает спасателям и дронам при поиске',
      activateBtn: 'Вышел в горы — запустить таймер',
      activeTitle: 'Таймер безопасности активен',
      remaining: 'До отметки осталось',
      overdueLabel: 'ВРЕМЯ ВЫШЛО — ТРЕВОГА!',
      imSafeBtn: 'Я СПУСТИЛСЯ — ВСЁ В ПОРЯДКЕ',
      extendBtn: '+1 час',
      cancelBtn: 'Отменить',
      shareCardTitle: 'Отправьте близким перед уходом (пока есть сеть)',
      copyCardBtn: 'Скопировать карточку',
      copied: 'Скопировано!',
      sendTelegramBtn: 'Отправить в Telegram',
      sendWhatsappBtn: 'Отправить в WhatsApp',
      sendEmailBtn: 'Отправить по Email',
      bishkekTimeHint: 'По Бишкеку (КР)',
      reminderBanner: 'Скоро контрольное время! Если вы спустились, отметьтесь:',
      reminderCheckInBtn: 'Я в безопасности',
      previewRescueBtn: 'Открыть страницу тревоги',
      cloudSynced: 'Синхронизировано с сервером',
      localOnlyNotice:
        'Локальный режим: сохранено в телефоне. Обязательно перешлите карточку близким перед потерей сети.',
      connectTelegramBotBtn: 'Подключить авто-тревогу в Telegram',
      telegramLinkedBadge: 'Telegram близкого подключён (авто-тревога активна)',
      telegramBotPendingHint:
        'Отправьте эту ссылку близкому — как только он нажмёт Start в боте, сервер сам пришлёт тревогу, даже если ваш телефон сядет.',
      changeNotSentTitle: 'Близкие ещё не знают об этом',
      changeNotSentBody:
        'Нет связи: последнее действие с таймером («Я спустился», «+1 час» или отмена) ещё не дошло до сервера. Приложение отправит его само, как только появится интернет. Если до этого наступит срок, близким придёт тревога: позвоните или напишите им, когда поймаете сеть.',
      alertNotOnServerTitle: 'Таймер ещё не на сервере',
      alertNotOnServerBody: 'Без интернета тревога не сработает. Приложение отправит таймер само, как только телефон поймает сеть. Лучше запускать таймер внизу, где есть связь.',
      alertServerDownTitle: 'Сервер тревоги не отвечает',
      alertServerDownBody: 'Таймер сохранён в телефоне, но сервер его не принял, поэтому автоматическая тревога сейчас не уйдёт. Перешлите карточку ниже близким и договоритесь: если вы не выйдете на связь к сроку, они звонят 112. Приложение продолжит пробовать отправить таймер.',
      alertNobodyTitle: 'Тревогу сейчас получить некому',
      alertInvitedNote: 'Бот отправил близкому приглашение в Telegram. Когда он нажмёт «Да, я контакт», здесь появится «подключён».',
      alertNobodyBody: 'Сервер отправляет тревогу близкому в Telegram. Пока близкий не нажал Start в боте @{bot}, при просрочке никто не получит сообщение. Отправьте ему ссылку: когда он нажмёт Start, здесь появится «подключён».',
      alertSendLinkBtn: 'Отправить ссылку в Telegram',
      alertOpenBotBtn: 'Скопировать ссылку',
      alertEmailTitle: 'Тревога уйдёт на email',
      alertEmailBody: 'Если вы не отметитесь вовремя, тревога придёт на {email}. Надёжнее, если близкий подключит и Telegram-бота.',
      watchersCount: 'Подключено близких: {n} из 3',
      addAnotherHint: 'Тревогу получат все подключённые. Можно отправить ссылку ещё кому-то.',
      addAnotherBtn: 'Отправить ссылку ещё одному',
      hikerRemindBtn: 'Напоминать мне в Telegram',
      hikerRemindHint: 'За 30 минут до срока бот напишет вам с кнопками «Я вернулся» и «+1 час». Удобно, если экран выключен.',
      hikerLinkedNote: 'Бот напомнит вам за 30 минут до срока',
      testAlertBtn: 'Проверить связь',
      testAlertSending: 'Отправляем…',
      testAlertOk: 'Проверочное сообщение отправлено. Спросите у близких, пришло ли оно.',
      testAlertNotLinked: 'Близкий ещё не подключил бота.',
      testAlertLimit: 'Проверку можно отправить 3 раза в час.',
      testAlertFailed: 'Не получилось: нет интернета или ошибка Telegram. Попробуйте ещё раз.',
      contactPhoneHint: 'По номеру телефона сервер тревогу не отправит. После запуска таймера перешлите близкому ссылку на бота, и пусть он нажмёт Start.',
      nightDeadlineHint: 'Ночной срок: когда придёт тревога, близкие, скорее всего, будут спать и заметят её не сразу. Лучше поставить срок на вечер и при необходимости продлить.',
      historyTitle: 'История выходов',
      statusLabels: {
        active: 'Активен',
        checked_in: 'Вернулся',
        overdue: 'Просрочен',
        cancelled: 'Отменён'
      }
    },
    rescue: {
      title: 'КАРТОЧКА ТРЕВОГИ (DEAD MAN’S SWITCH)',
      backToApp: 'Назад в приложение',
      liveCloudBadge: 'Обновляется из облака (каждые 15с)',
      lastUpdatedLabel: 'Обновлено',
      statusOverdue: 'ВНИМАНИЕ: ЧЕЛОВЕК НЕ ОТМЕТИЛСЯ ВОВРЕМЯ!',
      statusActive: 'АКТИВНЫЙ ВЫХОД: ОЖИДАНИЕ ОТМЕТКИ',
      statusSafe: 'В БЕЗОПАСНОСТИ: СПУСК ПОДТВЕРЖДЁН',
      statusCancelled: 'ОТМЕНЁН: ТУРИСТ ЗАКРЫЛ ТАЙМЕР',
      planOwnHikeTitle: 'Спланируйте свой поход',
      planOwnHikeDesc: 'Офлайн-карты, погода в горах и таймер «Я вернулся» — бесплатно и без регистрации.',
      planOwnHikeBtn: 'Открыть AlaToo Guard',
      hiker: 'Турист',
      route: 'Маршрут',
      deadline: 'Контрольное время',
      lastKnown: 'Последние координаты',
      routeStartNoGps: 'Телефон не передал координаты GPS. Начало маршрута:',
      clothing: 'Одежда и приметы',
      emercomTitle: 'Что делать сейчас (МЧС КР)',
      emercomSteps: [
        'Сначала попробуйте позвонить и отправить SMS (в горах SMS проходит дольше интернета).',
        'Позвоните на 112 и продиктуйте точный маршрут, координаты и цвет одежды.',
        'Передайте оператору МЧС ссылку на точку на карте.'
      ],
      call112: 'Позвонить 112',
      openGoogleMaps: 'Открыть в Google Maps',
      copyEmercomBriefBtn: 'Скопировать сводку для МЧС 112',
      shareWhatsapp112Btn: 'Переслать в WhatsApp',
      briefCopied: 'Сводка скопирована!',
      notFound: 'Карточка тревоги не найдена или истёк срок хранения.',
      notFoundHelp: 'Возможно, турист уже закрыл таймер, или ссылка устарела либо скопирована не полностью. Если вы волнуетесь, позвоните ему. Если он не выходит на связь и время возврата прошло, звоните 112.',
      callRescueBtn: 'Позвонить 112',
      noConnection: 'Нет связи с сервером.',
      noConnectionHelp: 'Не удалось загрузить карточку тревоги. Проверьте интернет: страница сама попробует снова. Если вы волнуетесь, позвоните туристу; если он не выходит на связь и время возврата прошло, звоните 112.',
      staleNote: 'Нет связи с сервером: показаны последние полученные данные. Страница сама попробует снова.',
      ttlNotice: 'Для приватности данные тревоги автоматически удаляются через 7 дней.'
    },
    guides: {
      title: 'Оффлайн-памятка выживания',
      subtitle: 'Работает без интернета. Крупный текст, чёткие действия.',
      offlineBadge: 'Доступно оффлайн',
      versionLabel: 'Версия',
      privacyLabel: 'Политика конфиденциальности',
      updateTitle: 'Вышла новая версия приложения',
      updateBody: 'Скачайте и установите её поверх старой: карты, медкарточка и треки сохранятся.',
      updateDownload: 'Скачать',
      updateLater: 'Позже'
    },
    sos: {
      exitSos: 'Выйти из SOS',
      emergencyTitle: 'РЕЖИМ ЧП • SOS',
      call112: 'ПОЗВОНИТЬ 112 (МЧС)',
      sendSms: 'ОТПРАВИТЬ SOS-SMS',
      smsRecipient: 'SMS получит',
      smsNoRecipient: 'Получателя выберите в приложении SMS. Укажите номер в таймере «Я вернулся» — он подставится сам.',
      smsNot112Note: "Нет подтверждения, что 112 принимает SMS, — сначала звоните 112. SOS-SMS уйдёт вашему близкому, чтобы он передал координаты спасателям.",
      copyCoords: 'Копировать координаты',
      copied: 'Скопировано',
      coordsLabel: 'Координаты',
      altitudeLabel: 'Высота',
      accuracyLabel: 'Точность',
      updatedLabel: 'Обновлено',
      justNow: 'только что',
      minAgo: 'мин назад',
      noGpsYet: 'Ожидание сигнала GPS...',
      noFixWarning: 'GPS ещё не определил ваше местоположение. Ниже — начало маршрута, а НЕ ваша точка. Выйдите на открытое место и подождите минуту.',
      trailheadLabel: 'Начало маршрута (не ваше местоположение)',
      compassNeedsGps: 'Компас и расстояния появятся, когда GPS определит ваше местоположение.',
      simulatedBadge: 'СИМУЛЯЦИЯ GPS (ТЕСТ) — координаты не настоящие',
      nearestLandmark: 'Ближайший ориентир',
      nearestSignal: 'До точки связи',
      nearestShelter: 'До укрытия',
      compassTitle: 'Оффлайн-компас спасения',
      enableCompass: 'Включить компас',
      compassHeading: 'Курс',
      whistleStart: 'Свисток 3кГц (SOS)',
      whistleStop: 'Выключить свисток',
      whistleActiveHint: 'Акустический маяк активен • 3.0–3.2 кГц (Морзе SOS)',
      strobeStart: 'Стробоскоп экрана (SOS)',
      strobeStop: 'Выключить стробоскоп',
      torchStart: 'Фонарик SOS (вспышка)',
      torchStop: 'Выключить фонарик',
      torchUnsupported: 'Вспышка недоступна — включён экранный стробоскоп',
      wakeLockActive: 'Экран не гаснет',
      issueTypeLabel: 'Тип ситуации (для SMS)',
      issues: {
        LOST: 'Заблудился',
        INJURY: 'Травма',
        ALTITUDE: 'Горняшка',
        COLD: 'Холод'
      },
      smsPreview: 'Текст SMS (<160 символов):',
      batteryTitle: 'Заряд батареи',
      saverOn: 'Экономия заряда: включена',
      saverOff: 'Включить экономию заряда',
      saverHint: 'Экран сможет гаснуть, как обычно. Когда включите его снова, координаты и кнопки SOS будут здесь.',
      estimate: 'При таком расходе хватит примерно на {time}',
      estimatePending: 'Сколько хватит заряда, посчитаем через несколько минут',
      lowBatteryHint: 'Заряда мало — включите экономию',
      batteryTips: 'Чтобы заряда хватило дольше: убавьте яркость, закройте другие приложения, держите телефон в тепле под одеждой. Говорите по телефону коротко.',
      hoursShort: 'ч',
      minutesShort: 'мин'
    },
    pwaInstall: {
      installBtn: 'Установить приложение',
      guideTitle: 'Установка на главный экран (оффлайн)',
      iosStep:
        'На iPhone (Safari): нажмите «Поделиться» (↑) → «На экран „Домой“». На Android (Chrome): меню ⋮ → «Установить приложение».',
      inAppNote:
        'Если сайт открыт внутри Telegram: нажмите ⋮ (или значок браузера) и выберите «Открыть в Safari / Chrome».',
      closeBtn: 'Понятно',
      hintIosTitle: 'Установите на iPhone',
      hintIosBody: 'Нажмите «Поделиться» ↑ внизу Safari → «На экран „Домой“». Так приложение работает в горах без сети.',
      hintInAppTitle: 'Откройте в браузере',
      hintInAppBody: 'Из Instagram или Telegram приложение не установить, а оффлайн-карты могут пропасть. Нажмите ⋯ → «Открыть в браузере» (Safari или Chrome).',
    },
    telegramPromo: {
      channelTitle: 'Telegram-канал @alatooguard',
      channelDesc: 'Состояние троп, свежие сводки с перевалов и обновления проекта',
      subscribeBtn: 'Подписаться',
      botChipLabel: 'Бот @AlaTooGuardBot',
      instagramLabel: 'Instagram @alatooguard',
      timerBotHint:
        'Если близкий заранее нажал Start в @AlaTooGuardBot, бот пришлёт ему приглашение по @username: авто-тревога подключится, когда он нажмёт «Да, я контакт».',
      openBotBtn: 'Открыть бота',
      guidesCommunityTitle: 'Сообщество AlaToo Guard в Telegram',
      guidesCommunityDesc:
        'Подписывайтесь на канал новостей и подключите бота авто-тревоги 112/GPS перед выходом в горы.'
    },
    medical: {
      title: 'Медицинская карточка',
      hint: 'Заполните до выхода. Хранится только на этом телефоне и показывается на экране SOS для спасателей.',
      bloodType: 'Группа крови',
      bloodUnknown: 'Не знаю',
      allergies: 'Аллергии',
      allergiesPlaceholder: 'например, пенициллин, укусы пчёл',
      medications: 'Постоянные лекарства',
      medicationsPlaceholder: 'например, инсулин',
      conditions: 'Хронические болезни',
      conditionsPlaceholder: 'например, астма, диабет',
      save: 'Сохранить',
      saved: 'Сохранено',
      clear: 'Очистить',
      edit: 'Изменить',
      fill: 'Заполнить',
      empty: 'Карточка не заполнена',
      smsNote: 'В SMS уходит только группа крови и отметки об аллергии и лекарствах.'
    },
    safety: {
      offTrailTitle: 'Вы сошли с тропы',
      offTrailBody: 'До трека {distance}, направление {bearing}. Откройте карту и вернитесь на тропу.',
      noTrailTitle: 'Здесь на карте нет тропы',
      noTrailBody: 'Пунктир показывает только направление, прямо по нему можно не пройти. Смотрите на местность; если сомневаетесь, вернитесь к последней тропе.',
      turnBackSoonTitle: 'Скоро пора поворачивать',
      turnBackSoonBody: 'Чтобы спуститься до темноты, развернитесь до {time}.',
      turnBackNowTitle: 'Пора поворачивать назад',
      turnBackNowBody: 'Если не повернуть сейчас, спуск придётся на темноту. Закат около {sunset}.',
      afterSunsetBody: 'Солнце уже село. Не идите дальше вверх; если тропу не видно — оставайтесь на месте, утеплитесь и звоните 112.',
      lowBatteryTitle: 'Заряд {pct}%',
      lowBatteryBody: 'Отправьте близкому свою точку сейчас («Я тут, всё в порядке»), включите эко-режим и между проверками держите телефон в авиарежиме.',
      trackResumedTitle: 'Запись трека продолжена',
      trackResumedBody: 'С {from} до {to} приложение было закрыто, и трек в это время не писался.',
      trackResumedBatteryHint: 'Чтобы телефон не закрывал его в походе, отключите для AlaToo Guard экономию батареи.',
      checkInTitle: 'Я тут, всё в порядке',
      checkInHint: 'Отправьте близкому свои координаты по SMS или в Telegram — без режима SOS.',
      checkInNeedsGps: 'Кнопки заработают, когда GPS определит ваше место.',
      checkInSmsTo: 'SMS получит',
      checkInSms: 'SMS',
      checkInShare: 'Поделиться',
      checkInCopied: 'Скопировано',
      backToStartTitle: 'Назад к старту',
      backToStartTrack: 'к началу вашего трека',
      backToStartTrailhead: 'к началу маршрута',
      backToStartHint: 'Это направление по прямой. Возвращайтесь по тропе: напрямик по склону опасно.',
      compassOn: 'Стрелка повёрнута по компасу',
      compassNorthUp: 'Компаса нет: стрелка показывает направление, если север сверху',
      compassEnable: 'Включить компас',
      openMap: 'Открыть карту',
      dismiss: 'Скрыть',
      stormPossible: 'Возможна гроза',
      stormLikely: 'Ожидается гроза',
      stormAdvice: 'с {time}. К обеду будьте ниже гребней и вершин.',
      bgGpsHintTitle: 'Держите приложение открытым на экране',
      bgGpsHintIos: 'На iPhone GPS записывается, только пока приложение открыто на экране. Если экран погаснет или вы откроете другое приложение, трек и последние координаты, которые видит близкий, перестанут обновляться. Тревога по таймеру всё равно уйдёт с сервера.',
      bgGpsHintWeb: 'В браузере GPS останавливается, когда гаснет экран. Тогда трек и последние координаты, которые видит близкий, перестанут обновляться. Тревога по таймеру всё равно уйдёт с сервера.',
      bgGpsHintApk: 'Для записи при выключенном экране установите приложение для Android',
      bgBatteryHintTitle: 'Чтобы телефон сам не остановил GPS',
      bgBatteryHintBody:
        'Некоторые телефоны (Xiaomi, Samsung, Huawei и другие) ради экономии батареи останавливают приложения в фоне. Перед выходом: Настройки → Приложения → AlaToo Guard → Батарея → «Без ограничений».'
    }
  },
  en: {
    appName: 'AlaToo Guard',
    appSubtitle: 'Mountain Safety • Offline-First',
    pageTitle: 'mountain safety in Kyrgyzstan',
    skipToContent: 'Skip to content',
    online: 'Online',
    offline: 'Offline Mode',
    tabs: {
      routes: 'Routes',
      map: 'Map',
      timer: 'Timer',
      guides: 'Guides'
    },
    sosHoldLabel: 'SOS (Hold 2s)',
    sosHoldShort: 'SOS · 2s',
    sosHolding: 'Keep holding...',
    theme: {
      title: 'Appearance',
      hint: 'The light theme is easier to read in bright sun. The dark one saves battery.',
      light: 'Light theme',
      dark: 'Dark theme',
      auto: 'Same as phone'
    },
    disclaimer: {
      title: 'Important Safety Disclaimer',
      body1:
        'AlaToo Guard is a supplementary mountain safety tool. It does not replace good judgment, proper gear, rescue registration, or calling 112.',
      body2:
        'Signal spots and shelters are community baseline data. Always check high-altitude weather and avoid hiking alone.',
      body3:
        'If weather worsens or daylight runs low, turn back early.',
      privacyLinkLabel: 'Privacy Policy',
      accept: 'I Understand, Continue',
      introTitle: 'Go to the mountains and come back',
      introBody: 'AlaToo Guard is a free app for the mountains of Kyrgyzstan. It works without a signal.',
      introMapTitle: 'Maps without a signal',
      introMapBody: 'Download a route at home: the map, track and description open without internet.',
      introTimerTitle: 'The "I am back" timer',
      introTimerBody: 'If you do not check in on time, the bot sends your contact an alarm with your route and last position.',
      introSosTitle: 'The SOS button',
      introSosBody: 'Hold the red button for 2 seconds: 112, an SMS with your coordinates, a flashlight and a whistle.',
      introNext: 'Next'
    },
    routes: {
      title: 'Mountain Routes',
      subtitle: 'Check summit weather and download offline map tiles before heading out.',
      difficulty: {
        easy: 'Easy',
        moderate: 'Moderate',
        hard: 'Hard'
      },
      elevation: 'Elevation',
      distance: 'Distance',
      duration: 'Duration',
      offlineReady: 'Offline Ready',
      downloadOffline: 'Download Offline',
      downloading: 'Downloading',
      redownload: 'Refresh Cache',
      openMap: 'Open on Map',
      startTimer: 'Set Safety Timer',
      weatherTitle: 'Summit Weather (elevation-adjusted)',
      weatherSummit: 'At summit',
      weatherNight: 'Night min',
      weatherWind: 'Wind',
      windUnit: 'km/h',
      gearTitle: 'What to pack',
      storyBtn: 'Story image',
      regionPackTitle: 'Routes in this region not offline yet: {n}',
      regionPackBtn: 'Download all',
      regionPackProgress: 'Downloading {i} of {n}…',
      regionPackDone: 'All routes in this region are ready offline ({n})',
      readyTitle: 'Ready for the hike',
      mapLabel: 'Offline map',
      resume: 'Resume',
      gpsOk: 'GPS fix available',
      gpsMissing: 'No recent GPS fix',
      gpsCheck: 'Check',
      weatherAge: 'Weather · {n} min ago',
      weatherOld: 'Out of date',
      refresh: 'Refresh',
      refreshFailed: 'Refresh failed',
      timerReady: 'Timer set, contact connected',
      timerMissing: 'Timer not set',
      contactMissing: 'Timer set. Check the contact connection',
      timerLink: 'Timer',
      areaEstimate: 'Routes: {n} · about {tiles} tiles',
      packFailed: 'Map download incomplete.',
      regionPackHint: 'Maps take space on your phone — best downloaded over Wi-Fi.',
      regionPackCancel: 'Stop',
      storySaved: 'Image saved',
      storyTitle: 'Story image',
      storyClose: 'Close',
      storyRendering: 'Preparing image…',
      storyError: "Couldn't create the image.",
      storyRetry: 'Try again',
      storyShare: 'Share to story',
      storyDownload: 'Download',
      storyDownloaded: 'Saved',
      storyCopyLink: 'Link',
      storyCaptionTitle: 'Post caption',
      storyCaptionCopy: 'Copy',
      storyCaptionCopied: 'Copied',
      planTitle: 'Plan for tomorrow',
      planTomorrow: 'Tomorrow',
      planDayAfter: 'Day after',
      planDayTemp: '{date}: day / night',
      planWindRain: 'Wind · rain',
      planDaylight: 'Daylight',
      planStartBy: 'Start by {time}: the route takes ~{hours} h, so you are back 30 minutes before sunset.',
      planStorm: 'Start at sunrise ({start}) to be below the ridges before the storm.',
      planTooLong: 'The route does not fit into daylight ({sunrise}–{sunset}): plan a night out or pick a shorter route.',
      planRemind: 'Remind me in Telegram the day before',
      planRemindHint: 'The bot will send this day’s forecast at 18:00 the day before.',
      planMultiDay: 'Multi-day route: check the forecast for each day and your camps.',
      planOffline: 'The forecast is saved on the phone and shows offline.',
      storyShareFailed: "The share sheet didn't open — download the image and add it to Instagram manually.",
      storyHintShare: 'Share → Instagram → Story. Or download it and post later.',
      storyHintDownload: 'Download the image and add it to your Instagram story from your phone.',
      storySaveFailed: "Couldn't save the image. Try Share instead.",
      storySavedTo: 'Saved to',
      weatherSunset: 'Sunset',
      turnBackBy: 'Turn back no later than',
      turnBackLate: 'Too late to start — risk of descending in the dark!',
      weatherCached: 'From offline cache',
      weatherUnavailable: 'Weather unavailable offline',
      baselineNotice:
        'Routes are approximate: taken from the open map OpenStreetMap or drawn by hand, and not checked on the ground. Ask a guide about the trail before you go.',
      borderPermit: 'Border permit required',
      regions: {
        all: 'All',
        chuy: 'Chuy',
        issykkul: 'Issyk-Kul',
        naryn: 'Naryn',
        jalalabad: 'Jalal-Abad',
        osh: 'Osh / Alay',
        talas: 'Talas',
        batken: 'Batken',
        custom: 'My GPX'
      },
      importGpx: 'Import .GPX',
      gpxImported: 'GPX trail imported!',
      gpxInvalid: 'Invalid or empty .GPX file.',
      deleteCustom: 'Delete',
      elevationProfile: 'Elevation Profile',
      filtersBtn: 'Filters',
      filterKind: 'Type of hike',
      filterDifficulty: 'Difficulty',
      filterSort: 'Sort by',
      filterSeason: 'Season',
      showRoutes: 'Show routes: {n}',
      baselineShort: 'Routes are approximate: check the trail with a guide',
      noTrailFlag: 'Has stretches without a trail',
      overviewMap: 'Map of the routes in the list',
      searchPlaceholder: 'Search trails, lakes, passes',
      clearFilters: 'Reset Filters',
      noResults: 'No matching routes found.',
      statsRoutes: 'routes',
      statsCorridors: 'corridors',
      anyDifficulty: 'Any difficulty',
      variationsLabel: 'Route variations',
      showMoreBtn: 'Show more',
      sourceCurated: 'Needs guide check',
      sourceOsm: 'OSM',
      sourceGpx: 'GPX',
      sourceGuide: "Guide's track",
      sourceNoteGuide:
        'The line is a GPS track the guide {who} recorded on this route on {date}. Conditions change — check with a guide before you go.',
      sourceNoteCurated:
        'Approximate route: points were placed by hand and the line was drawn automatically along paths and roads of the open map OpenStreetMap. Nobody has checked it on the ground — ask a guide before you go.',
      sourceNoteOsmBy:
        'Track taken from the open map OpenStreetMap, drawn by contributor {who} in {year}. We have not checked it on the ground — ask a guide before you go.',
      sourceNoteOsm:
        'Track assembled from paths on the open map OpenStreetMap. We have not checked it on the ground — ask a guide before you go.',
      noTrailNote: 'Dashed line: {km} km have no trail on the map; the line only shows the direction.',
      openInOsm: 'Open in OSM',
      shareRoute: 'Share',
      routeLinkCopied: 'Link copied',
      categories: {
        all: 'All Scenarios',
        day_hike: 'Day Hike',
        multi_day: 'Multi-Day',
        lake: 'Lakes',
        waterfall: 'Waterfalls',
        summit_pass: 'Passes / Peaks',
        canyon_gorge: 'Canyons / Gorges',
        hot_spring: 'Hot Springs',
        horse_mtb: 'Horse / MTB'
      },
      sortOptions: {
        featured: 'Featured',
        distance_asc: 'Shortest',
        distance_desc: 'Longest',
        elevation_desc: 'Highest peak',
        duration_asc: 'Quickest'
      }
    },
    map: {
      title: 'Offline Map & Backtrack',
      selectRoute: 'Route',
      routeFilterPlaceholder: 'Search',
      publicGpsTracesChip: 'GPS Tracks',
      variantsBarLabel: 'Variations',
      startTracking: 'Record Trail',
      stopTracking: 'Stop',
      clearTrack: 'Clear',
      exportGpx: 'Export .GPX',
      gpxSaved: 'Saved',
      shareTrack: 'Share track',
      ecoMode: 'Eco battery',
      ecoDesc: 'A track point every 30 s instead of 5 s. Saves battery in the cold',
      ecoDescNative: 'A track point every 30 s, GPS at most every 10 s. Saves battery in the cold',
      layers: {
        signal: 'Signal',
        shelter: 'Shelters',
        water: 'Water',
        hazard: 'Hazards'
      },
      offTrailAlert: 'You are off the trail!',
      backToTrail: 'Way back to trail',
      gpsWaiting: 'Acquiring GPS satellites...',
      gpsError: 'GPS unavailable. Enable location services.',
      simulatedBadge: 'SIMULATED GPS (TEST)',
      simDisable: 'Disable',
      simTitle: 'GPS Simulator (Indoor Testing)',
      simEnable: 'Enable Simulation',
      simTrailhead: 'Trailhead',
      simOffTrail: 'Off-Trail (+220m)',
      simSummit: 'Summit / Pass',
      pointsRecorded: 'Points logged',
      statWalked: 'Walked',
      statClimb: 'Climb',
      statToFinish: 'To finish',
      centerOnMe: 'Center',
      fitRoute: 'Fit Route',
      basemapTopo: 'Topo',
      basemapLabel: 'Map style',
      basemapClean: 'Crisp',
      startMarker: 'Start',
      finishMarker: 'Summit',
      tileFallbackNotice: 'Topo server slow — switched to crisp trail map',
      noMapTitle: 'The map could not open on this device',
      noMapBody: 'It needs WebGL graphics, which did not start here. Reload the page or try another browser. The timer, SOS and GPS work.',
      noMapSketch: 'Instead of the map, a sketch of the trail: north is up, green is the start, blue is you.',
      sketchLabel: 'Sketch of the trail',
      bgGpsActiveBadge: 'Background GPS (safe to lock screen)',
      community: {
        addPointBtn: '+ Signal / Hazard',
        pickOnMapBtn: 'Pick on map',
        useMyGpsBtn: 'Use my GPS',
        pickingBanner: 'Tap anywhere on the map to set location',
        cancelPick: 'Cancel',
        modalTitle: 'Report Signal Spot or Trail Hazard',
        modalSafetyNote:
          'To prevent false shelters or bad coordinates, new submissions are reviewed via @AlaTooGuardBot before appearing for others. Visible on your map right away.',
        typeLabel: 'Point Type',
        titleLabel: 'Short Title *',
        titlePlaceholders: {
          signal: 'e.g. Open ridge 4G / SMS spot',
          shelter: 'e.g. Shepherd hut / Stone overhang',
          water: 'e.g. Clear spring beside trail',
          hazard: 'e.g. Washed-out bridge / Rockfall'
        },
        operatorLabel: 'Carriers / Signal (optional)',
        noteLabel: 'Notes (optional)',
        notePlaceholder: 'Landmarks, snow conditions, detour tips...',
        authorLabel: 'Your Name / Guide (optional)',
        authorPlaceholder: 'e.g. Azamat (Mountain Guide)',
        elevationLabel: 'Elevation (m)',
        coordsLabel: 'Coordinates',
        submitBtn: 'Submit Report',
        submittingBtn: 'Saving...',
        invalidCoordsError: 'Coordinates must be inside Kyrgyzstan.',
        toastQueuedOffline: 'Saved offline — will sync automatically when signal returns.',
        toastSentModeration: 'Sent to @AlaTooGuardBot for moderation! Visible on your map now.',
        toastRateLimited: 'Rate limit reached (5/hour). Saved locally and will sync later.',
        verifiedBadge: 'Verified',
        pendingBadge: 'Pending moderation (visible to you)',
        offlinePendingBadge: 'Queued offline',
        confirmBtn: 'Confirm +1',
        confirmedBtn: 'Confirmed',
        communityCountLabel: 'Community points'
      }
    },
    timer: {
      title: 'Dead Man’s Switch Timer',
      subtitle:
        'If you miss check-in, your emergency contact gets your exact route, clothing photo, and 112 instructions.',
      routeLabel: 'Route',
      groupSize: 'People in the group',
      inviteGroup: 'Invite the group',
      organizer: 'Organizer',
      familyAlarm: 'Let my family get the alarm too',
      groupError: 'Could not open this invite. Check your connection and the link.',
      groupMapMissing: 'This route map is unavailable on this device.',
      groupPrivacy: 'Members see only the route, the return time and your first name. Your surname, clothes and position reach their families only with an alarm.',
      hikerName: 'Your Full Name',
      hikerPlaceholder: 'e.g. Aibek Toktosunov',
      deadlineLabel: 'Expected Return Deadline',
      contactName: 'Emergency Contact Name',
      contactPlaceholder: 'e.g. Mom / Azamat',
      contactChannel: 'Contact Phone, @Telegram, or Email',
      contactChannelPlaceholder: '@username, phone or email',
      clothingLabel: 'Clothing & Gear Description (critical for SAR drones!)',
      clothingPlaceholder: 'Yellow jacket, black backpack, blue pants, 2 hikers',
      photoLabel: 'Pre-hike Clothing Photo (optional)',
      photoHint: 'Helps search & rescue teams spot you quickly',
      activateBtn: 'Start Hike & Arm Safety Timer',
      activeTitle: 'Safety Timer Armed',
      remaining: 'Time remaining',
      overdueLabel: 'CHECK-IN OVERDUE!',
      imSafeBtn: 'I AM SAFE — CHECK IN',
      extendBtn: '+1 Hour',
      cancelBtn: 'Cancel Timer',
      shareCardTitle: 'Send to your contact before losing signal',
      copyCardBtn: 'Copy Safety Card',
      copied: 'Copied!',
      sendTelegramBtn: 'Share via Telegram',
      sendWhatsappBtn: 'Share via WhatsApp',
      sendEmailBtn: 'Send via Email',
      bishkekTimeHint: 'Bishkek time (KG)',
      reminderBanner: 'Check-in deadline approaching! Confirm if you are safe:',
      reminderCheckInBtn: 'I Am Safe',
      previewRescueBtn: 'Preview Rescue Page',
      cloudSynced: 'Synced to cloud backend',
      localOnlyNotice:
        'Local-only mode: stored on device. Share the safety card below before losing cell coverage.',
      connectTelegramBotBtn: 'Link Telegram Auto-Alert',
      telegramLinkedBadge: 'Telegram contact linked (auto-alert active)',
      telegramBotPendingHint:
        'Send this bot link to your contact — once they tap Start, our server auto-alerts them even if your phone battery dies.',
      changeNotSentTitle: 'Your contacts do not know yet',
      changeNotSentBody:
        'No connection: your last timer action ("I am safe", "+1 hour" or cancel) has not reached the server. The app will send it as soon as it is online. If the deadline passes before that, your contacts will get the alarm: call or text them once you have signal.',
      alertNotOnServerTitle: 'The timer is not on the server yet',
      alertNotOnServerBody: 'Without internet the alarm will not work. The app sends the timer as soon as the phone gets a signal. Start the timer down below, where there is coverage.',
      alertServerDownTitle: 'The alarm server is not answering',
      alertServerDownBody: 'The timer is saved on the phone, but the server did not accept it, so the automatic alarm will not go out right now. Send the card below to someone close and agree that they call 112 if you are not back in touch by the deadline. The app keeps trying to send the timer.',
      alertNobodyTitle: 'Nobody can receive the alarm yet',
      alertInvitedNote: 'The bot sent your contact an invitation on Telegram. Once they tap "Yes, I am the contact", this card will say "connected".',
      alertNobodyBody: 'The server sends the alarm to your contact on Telegram. Until your contact taps Start in @{bot}, nobody gets a message if you are late. Send them the link: once they tap Start, this card will say "connected".',
      alertSendLinkBtn: 'Send the link on Telegram',
      alertOpenBotBtn: 'Copy the link',
      alertEmailTitle: 'The alarm will go by email',
      alertEmailBody: 'If you do not check in on time, the alarm goes to {email}. It is safer if your contact also connects the Telegram bot.',
      watchersCount: 'Contacts connected: {n} of 3',
      addAnotherHint: 'All connected contacts get the alarm. You can send the link to one more person.',
      addAnotherBtn: 'Send the link to someone else',
      hikerRemindBtn: 'Remind me on Telegram',
      hikerRemindHint: 'Thirty minutes before the deadline the bot messages you with "I am back" and "+1 hour" buttons. Handy when the screen is off.',
      hikerLinkedNote: 'The bot will remind you 30 minutes before the deadline',
      testAlertBtn: 'Check the connection',
      testAlertSending: 'Sending…',
      testAlertOk: 'Test message sent. Ask your contacts if it arrived.',
      testAlertNotLinked: 'Your contact has not connected the bot yet.',
      testAlertLimit: 'You can send a test 3 times an hour.',
      testAlertFailed: 'Did not work: no internet or a Telegram error. Try again.',
      contactPhoneHint: 'The server cannot send the alarm to a phone number. After starting the timer, send your contact the bot link and ask them to tap Start.',
      nightDeadlineHint: 'A night deadline: when the alarm comes, your contacts will probably be asleep and may not notice it right away. Better set an evening deadline and extend it if needed.',
      historyTitle: 'Recent Timers',
      statusLabels: {
        active: 'Active',
        checked_in: 'Safe',
        overdue: 'Overdue',
        cancelled: 'Cancelled'
      }
    },
    rescue: {
      title: 'RESCUE ALERT (DEAD MAN’S SWITCH)',
      backToApp: 'Back to App',
      liveCloudBadge: 'Live Cloud Sync (15s)',
      lastUpdatedLabel: 'Last updated',
      statusOverdue: 'URGENT: HIKER MISSED CHECK-IN DEADLINE!',
      statusActive: 'ACTIVE HIKE: AWAITING CHECK-IN',
      statusSafe: 'SAFE: HIKER CONFIRMED RETURN',
      statusCancelled: 'CANCELLED: HIKER CLOSED THE TIMER',
      planOwnHikeTitle: 'Plan your own hike',
      planOwnHikeDesc: 'Offline maps, mountain weather and the "I am back" timer — free, no account needed.',
      planOwnHikeBtn: 'Open AlaToo Guard',
      hiker: 'Hiker',
      route: 'Route',
      deadline: 'Return Deadline',
      lastKnown: 'Last Known Coordinates',
      routeStartNoGps: 'The phone sent no GPS position. Start of the route:',
      clothing: 'Clothing & Gear',
      emercomTitle: 'Immediate Steps (EMERCOM KG)',
      emercomSteps: [
        'Try calling and sending an SMS first (SMS often gets through where data fails).',
        'Call 112 and report the exact route, coordinates, and clothing colors.',
        'Share the Google Maps pin below with the rescue dispatcher.'
      ],
      call112: 'Call 112',
      openGoogleMaps: 'Open in Google Maps',
      copyEmercomBriefBtn: 'Copy 112 SAR Dispatcher Brief',
      shareWhatsapp112Btn: 'Share via WhatsApp',
      briefCopied: 'Brief copied!',
      notFound: 'Rescue session not found or expired.',
      notFoundHelp: 'The hiker may have closed the timer, or the link is old or was not copied in full. If you are worried, call them. If they do not answer and the return time has passed, call 112.',
      callRescueBtn: 'Call 112',
      noConnection: 'No connection to the server.',
      noConnectionHelp: 'The alert card could not be loaded. Check your internet: the page will try again by itself. If you are worried, call the hiker; if they do not answer and the return time has passed, call 112.',
      staleNote: 'No connection to the server: showing the last data received. The page will try again by itself.',
      ttlNotice: 'For privacy, rescue links auto-expire 7 days after resolution.'
    },
    guides: {
      title: 'Offline Survival Guides',
      subtitle: 'Always available without signal. Clear, high-contrast steps.',
      offlineBadge: 'Offline Available',
      versionLabel: 'Version',
      privacyLabel: 'Privacy policy',
      updateTitle: 'A new version of the app is out',
      updateBody: 'Download it and install over the old one: your maps, medical card and tracks are kept.',
      updateDownload: 'Download',
      updateLater: 'Later'
    },
    sos: {
      exitSos: 'Exit SOS Mode',
      emergencyTitle: 'EMERGENCY • SOS',
      call112: 'CALL 112 (RESCUE)',
      sendSms: 'SEND SOS SMS',
      smsRecipient: 'SMS goes to',
      smsNoRecipient: 'Pick the recipient in your SMS app. Add a phone number in the check-in timer and it will be filled in.',
      smsNot112Note: "There's no confirmation that 112 accepts SMS — call 112 first. The SOS SMS goes to someone you trust, who can pass your coordinates to rescuers.",
      copyCoords: 'Copy Coords',
      copied: 'Copied',
      coordsLabel: 'Coordinates',
      altitudeLabel: 'Altitude',
      accuracyLabel: 'Accuracy',
      updatedLabel: 'Updated',
      justNow: 'just now',
      minAgo: 'min ago',
      noGpsYet: 'Waiting for GPS fix...',
      noFixWarning: 'GPS has not found your position yet. Below is the route start, NOT your location. Move to open sky and wait a minute.',
      trailheadLabel: 'Route start (not your location)',
      compassNeedsGps: 'Compass and distances appear once GPS finds your position.',
      simulatedBadge: 'SIMULATED GPS (TEST) — coordinates are not real',
      nearestLandmark: 'Nearest Landmark',
      nearestSignal: 'Nearest Signal Spot',
      nearestShelter: 'Nearest Shelter',
      compassTitle: 'Offline Rescue Compass',
      enableCompass: 'Enable Compass',
      compassHeading: 'Heading',
      whistleStart: '3kHz Rescue Whistle',
      whistleStop: 'Stop Whistle',
      whistleActiveHint: 'Acoustic beacon active • 3.0–3.2 kHz (SOS Morse)',
      strobeStart: 'Screen SOS Strobe',
      strobeStop: 'Stop Strobe',
      torchStart: 'Camera Torch SOS',
      torchStop: 'Stop Torch',
      torchUnsupported: 'No LED flash — switched to screen strobe',
      wakeLockActive: 'Screen Awake',
      issueTypeLabel: 'Emergency Type (for SMS)',
      issues: {
        LOST: 'Lost',
        INJURY: 'Injury',
        ALTITUDE: 'Altitude',
        COLD: 'Hypothermia'
      },
      smsPreview: 'SMS Payload (<160 chars):',
      batteryTitle: 'Battery',
      saverOn: 'Battery saver: on',
      saverOff: 'Turn on battery saver',
      saverHint: 'The screen can turn off as usual. When you turn it back on, your coordinates and SOS buttons will be here.',
      estimate: 'About {time} left at this rate',
      estimatePending: 'We will estimate the time left in a few minutes',
      lowBatteryHint: 'Battery is low: turn on the saver',
      batteryTips: 'To make the battery last: lower the brightness, close other apps, keep the phone warm inside your clothes. Keep calls short.',
      hoursShort: 'h',
      minutesShort: 'min'
    },
    pwaInstall: {
      installBtn: 'Install App',
      guideTitle: 'Add to Home Screen (Offline Ready)',
      iosStep:
        'On iPhone (Safari): tap Share (↑) → "Add to Home Screen". On Android (Chrome): tap ⋮ → "Install app".',
      inAppNote:
        'If opened inside Telegram: tap ⋮ or the browser icon first and choose "Open in Safari / Chrome".',
      closeBtn: 'Got it',
      hintIosTitle: 'Install on your iPhone',
      hintIosBody: 'Tap Share ↑ at the bottom of Safari → “Add to Home Screen”. Then the app works in the mountains without network.',
      hintInAppTitle: 'Open in your browser',
      hintInAppBody: 'Inside Instagram or Telegram the app cannot be installed and offline maps may be lost. Tap ⋯ → “Open in browser” (Safari or Chrome).',
    },
    telegramPromo: {
      channelTitle: 'Telegram Channel @alatooguard',
      channelDesc: 'Trail conditions, mountain pass updates & project news',
      subscribeBtn: 'Subscribe',
      botChipLabel: 'Bot @AlaTooGuardBot',
      instagramLabel: 'Instagram @alatooguard',
      timerBotHint:
        'If your contact has tapped Start in @AlaTooGuardBot, the bot sends them an invitation by @username: auto-alerts connect once they tap "Yes, I am the contact".',
      openBotBtn: 'Open Bot',
      guidesCommunityTitle: 'AlaToo Guard on Telegram',
      guidesCommunityDesc:
        'Follow our channel for trail updates and connect the 112/GPS safety bot before hiking.'
    },
    medical: {
      title: 'Medical card',
      hint: 'Fill it in before you go. It stays on this phone only and is shown on the SOS screen for rescuers.',
      bloodType: 'Blood type',
      bloodUnknown: "Don't know",
      allergies: 'Allergies',
      allergiesPlaceholder: 'e.g. penicillin, bee stings',
      medications: 'Regular medicines',
      medicationsPlaceholder: 'e.g. insulin',
      conditions: 'Chronic conditions',
      conditionsPlaceholder: 'e.g. asthma, diabetes',
      save: 'Save',
      saved: 'Saved',
      clear: 'Clear',
      edit: 'Edit',
      fill: 'Fill in',
      empty: 'Card not filled in',
      smsNote: 'The SMS carries only the blood type and flags for allergies and medicines.'
    },
    safety: {
      offTrailTitle: "You've left the trail",
      offTrailBody: 'The track is {distance} away, heading {bearing}. Open the map and get back on the trail.',
      noTrailTitle: 'No trail on the map here',
      noTrailBody: 'The dashed line only shows the direction and may not be passable. Go by the terrain; if in doubt, return to the last trail.',
      turnBackSoonTitle: 'Time to turn back soon',
      turnBackSoonBody: 'To get down before dark, turn around by {time}.',
      turnBackNowTitle: 'Time to turn back',
      turnBackNowBody: "If you don't turn back now, you'll be descending in the dark. Sunset is around {sunset}.",
      afterSunsetBody: "The sun has set. Don't go any higher; if you can't see the trail, stay where you are, keep warm and call 112.",
      lowBatteryTitle: 'Battery {pct}%',
      lowBatteryBody: "Send your location to someone now (\"I'm here, all OK\"), turn on eco mode and keep the phone in airplane mode between checks.",
      trackResumedTitle: 'Track recording resumed',
      trackResumedBody: 'The app was closed from {from} to {to}, and no track was written then.',
      trackResumedBatteryHint: 'To keep the phone from closing it on a hike, turn off battery optimisation for AlaToo Guard.',
      checkInTitle: "I'm here, all OK",
      checkInHint: 'Send your coordinates to someone by SMS or Telegram — without SOS mode.',
      checkInNeedsGps: 'The buttons work once GPS finds your position.',
      checkInSmsTo: 'SMS goes to',
      checkInSms: 'SMS',
      checkInShare: 'Share',
      checkInCopied: 'Copied',
      backToStartTitle: 'Back to start',
      backToStartTrack: 'start of your track',
      backToStartTrailhead: 'start of the route',
      backToStartHint: 'This is the straight-line direction. Go back along the trail: cutting across slopes is dangerous.',
      compassOn: 'Arrow follows the compass',
      compassNorthUp: 'No compass: the arrow assumes north is up',
      compassEnable: 'Turn on compass',
      openMap: 'Open map',
      dismiss: 'Dismiss',
      stormPossible: 'Thunderstorms possible',
      stormLikely: 'Thunderstorms expected',
      stormAdvice: 'from {time}. Be below ridges and summits by midday.',
      bgGpsHintTitle: 'Keep the app open on screen',
      bgGpsHintIos: 'On iPhone, GPS is recorded only while the app is open on screen. If the screen turns off or you open another app, your track and the last position your contact sees stop updating. The timer alarm is still sent by the server.',
      bgGpsHintWeb: 'In a browser, GPS stops when the screen turns off. Your track and the last position your contact sees then stop updating. The timer alarm is still sent by the server.',
      bgGpsHintApk: 'To record with the screen off, install the Android app',
      bgBatteryHintTitle: 'So the phone does not stop GPS by itself',
      bgBatteryHintBody:
        'Some phones (Xiaomi, Samsung, Huawei and others) stop background apps to save battery. Before you set off: Settings → Apps → AlaToo Guard → Battery → "Unrestricted".'
    }
  }
};

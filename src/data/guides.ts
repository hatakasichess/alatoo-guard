import type { Language } from '../utils/geo';

export interface SurvivalGuide {
  id: string;
  icon: 'compass' | 'snowflake' | 'mountain' | 'bandage' | 'cloud-lightning';
  title: Record<Language, string>;
  urgentSummary: Record<Language, string>;
  steps: Record<Language, string[]>;
}

export const SURVIVAL_GUIDES: SurvivalGuide[] = [
  {
    id: 'lost-dark',
    icon: 'compass',
    title: {
      ky: 'Адашып калдым жана караңгы кирип баратат',
      ru: 'Я заблудился и темнеет',
      en: 'Lost & Getting Dark'
    },
    urgentSummary: {
      ky: 'S.T.O.P. эрежеси: Түндө бейтааныш жардан же коктудан ылдый ТҮШПӨҢҮЗ!',
      ru: 'Правило S.T.O.P.: НИКОГДА не спускайтесь по незнакомым кулуарам в темноте!',
      en: 'S.T.O.P. Rule: NEVER descend unfamiliar gullies or cliffs in the dark!'
    },
    steps: {
      ky: [
        'ТОКТОҢУЗ (Stop): Паникага алдырбаңыз, ашыкча басып күчүңүздү коротпоңуз.',
        'ОЙЛОНУҢУЗ (Think): Картадан акыркы көргөн белгиңизди же «артка изди» караңыз.',
        'БАЙКОО САЛЫҢЫЗ (Observe): Шамалдан, таш кулоодон алыс ыктоо жер табыңыз.',
        'ДАЯРДАНЫҢЫЗ (Plan): Караңгы кирсе — ордуңузда калыңыз. 112ге чалыңыз же SOS SMS жөнөтүңүз, куткаруучулар үчүн ачык жерде туруңуз.',
        'Телефондун зарядын үнөмдөө үчүн SOS экранды күйгүзүп, жылуу чөнтөккө салыңыз.'
      ],
      ru: [
        'ОСТАНОВИТЕСЬ (Stop): Сделайте 5 глубоких вдохов. В панике люди уходят ещё дальше от тропы.',
        'ПОДУМАЙТЕ (Think): Откройте «Карту» и посмотрите свой обратный след (пунктир).',
        'ОСМОТРИТЕСЬ (Observe): Если до темноты меньше 40 минут — ищите сухое укрытие от ветра и камнепада. Спуск в темноте — главная причина падений со скал.',
        'СПЛАНИРУЙТЕ (Plan): Посмотрите на компасе расстояние до ближайшей точки сигнала или укрытия. Сформируйте SOS-SMS с координатами.',
        'Берегите телефон в тепле (во внутреннем кармане у тела) — холод мгновенно сажает батарею.'
      ],
      en: [
        'STOP: Take 5 slow breaths. Panic causes hikers to wander deeper into dangerous terrain.',
        'THINK: Open the offline Map tab and check your recorded breadcrumb trail back.',
        'OBSERVE: If dusk is <40 min away, stop moving and find wind/rockfall shelter. Night descents cause most fatal falls.',
        'PLAN: Use the SOS Compass to check distance to nearest signal spot. Send SOS SMS with exact coordinates.',
        'Keep your phone inside a warm inner pocket against your body to preserve battery.'
      ]
    }
  },
  {
    id: 'hypothermia',
    icon: 'snowflake',
    title: {
      ky: 'Катуу үшүк / Дененин муздашы (Гипотермия)',
      ru: 'Сильный холод и переохлаждение',
      en: 'Hypothermia & Severe Cold'
    },
    urgentSummary: {
      ky: 'Калтырак басылып, сүйлөө бузулса — бул өмүргө коркунучтуу стадия!',
      ru: 'Если дрожь прекратилась и появилась спутанность речи — состояние критическое!',
      en: 'If shivering stops and speech slurs, the person is in critical hypothermia!'
    },
    steps: {
      ky: [
        'Шамалдан ыктоо жерге өтүңүз, ташка же музга жалаң отурбаңыз (рюкзак же брезент төшөңүз).',
        'Суу болгон кийимди (өзгөчө пахтаны) мүмкүн болсо кургак кийимге алмаштырыңыз.',
        'Башты, моюнду, колтук жана чурайды жылытыңыз. Денеге дене тийгизип жылытуу жардам берет.',
        'Эси ордунда болсо — жылуу таттуу суу ичириңиз. Ичкилик (алкоголь) БЕРБЕҢИЗ!',
        'Катуу үшүгөн кишини кескин тургузбаңыз жана колу-бутун катуу укалабаңыз.'
      ],
      ru: [
        'Срочно укройте пострадавшего от ветра и изолируйте от холодной земли (рюкзак, каремат, сухие ветки).',
        'Снимите мокрую одежду (особенно хлопок), наденьте всё сухое, обязательно шапку и сухие носки.',
        'Грейте центральную часть тела: шея, подмышки, пах, грудь. Алкоголь КАТЕГОРИЧЕСКИ ЗАПРЕЩЁН (ускоряет замерзание).',
        'Если человек в сознании — дайте тёплое сладкое питьё и быстрые углеводы.',
        'Не растирайте кожу и не двигайте пострадавшего резко — вызовите 112.'
      ],
      en: [
        'Get out of the wind immediately and insulate from the snow/ground using a backpack or pad.',
        'Remove wet clothes (especially cotton), put on dry layers, hat, and dry socks.',
        'Warm the core (neck, armpits, groin, chest). NEVER give alcohol — it accelerates heat loss.',
        'If fully conscious, give warm sweet drinks and high-sugar snacks.',
        'Handle gently without rough rubbing or sudden standing; call 112.'
      ]
    }
  },
  {
    id: 'altitude',
    icon: 'mountain',
    title: {
      ky: 'Бийиктик оорусу (2500 м жогору)',
      ru: 'Горная болезнь (выше 2500 м)',
      en: 'Altitude Sickness (above 2500 m)'
    },
    urgentSummary: {
      ky: 'Көкүрөктөн кырылдак үн чыкса же баса албай калса — ДАРОО ылдый ТҮШҮҢҮЗ!',
      ru: 'Хрипы в груди, пена, потеря координации — СРОЧНЫЙ СПУСК, счет идёт на часы!',
      en: 'Chest crackles or loss of balance — DESCEND IMMEDIATELY, every hour counts!'
    },
    steps: {
      ky: [
        'Баш оору, жүрөк айлануу, уйкусуздук — жеңил белгилер. Өйдө чыгууну токтотуңуз!',
        'Көп суу ичиңиз (түздөп 3-4 л), ибупрофен же парацетамол ичсе болот.',
        'Эгер абал 12-24 саатта жакшырбаса же начарласа — 500-1000 метр ылдый түшүңүз.',
        'Коркунучтуу белгилер: жөтөл, энтигүү тынч отурганда, тең салмактуулукту жоготуу — эч нерсени күтпөй дароо ылдый түшүрүңүз!'
      ],
      ru: [
        'Головная боль, тошнота, слабость — первые признаки горняшки. ОСТАНОВИТЕ подъём!',
        'Пейте больше воды, отдыхайте, держитесь в тепле. Не принимайте снотворное.',
        'Если симптомы не проходят или усиливаются — спуститесь минимум на 500–800 метров ниже.',
        'Красная тревога (отёк лёгких/мозга): одышка в покое, влажный кашель, шатающаяся походка, бред — НЕМЕДЛЕННЫЙ СПУСК любой ценой и звонок 112.'
      ],
      en: [
        'Headache, nausea, dizziness = early AMS. STOP ascending immediately.',
        'Hydrate well, rest, stay warm. Avoid alcohol and sleeping pills.',
        'If symptoms worsen or do not improve, descend at least 500–800 meters.',
        'RED FLAGS (HAPE/HACE): shortness of breath at rest, wet cough, stumbling/ataxia, confusion — DESCEND IMMEDIATELY and call 112.'
      ]
    }
  },
  {
    id: 'injury',
    icon: 'bandage',
    title: {
      ky: 'Жаракат, бут кайрылуу же кан агуу',
      ru: 'Травма ноги, перелом или кровотечение',
      en: 'Sprain, Fracture or Bleeding'
    },
    urgentSummary: {
      ky: 'Кан агууну дароо басып токтотуңуз. Сынган бутту кыймылдатпай бекитиңиз.',
      ru: 'Сначала остановите кровь прямым давлением. Сломанную конечность фиксируйте без вправления.',
      en: 'Stop bleeding first with direct pressure. Immobilize fractures without trying to set the bone.'
    },
    steps: {
      ky: [
        'Кан агып жатса: таза чүпүрөк же бинт менен жараатты катуу басып туруңуз (5-10 мүн).',
        'Бут кайрылса же сынса: бут кийимди чечпеңиз (шишик кийин чечүүгө мүмкүндүк бербейт), треккинг таяк же тактай менен бекитиңиз.',
        'Шоктон сактоо үчүн жаракат алган адамды жылуу жаткырыңыз.',
        'Өз алдынча түшүү мүмкүн болбосо — 112ге чалып, координатаны айтыңыз (SOS-SMSти жакыныңызга жөнөтүңүз) жана ошол жерде күтүңүз.'
      ],
      ru: [
        'При сильном кровотечении — плотно прижмите чистую ткань к ране и поднимите конечность. Жгут — только при артериальном фонтане.',
        'При вывихе/переломе лодыжки — НЕ снимайте ботинок без необходимости (он держит сустав), зафиксируйте шиной из палок/одежды.',
        'Не пытайтесь вправить перелом самостоятельно!',
        'Утеплите пострадавшего от земли, позвоните 112 и продиктуйте точные координаты; SOS-SMS с координатами отправьте близкому.'
      ],
      en: [
        'For bleeding: apply firm direct pressure with clean cloth/gauze and elevate.',
        'For ankle sprain/fracture: keep the boot laced for support unless circulation is cut; splint using trekking poles or rigid padding.',
        'Never attempt to realign a broken bone.',
        'Insulate the injured person from cold ground, call 112 and read out your GPS coordinates; send the SOS SMS to someone you trust.'
      ]
    }
  },
  {
    id: 'storm-rockfall',
    icon: 'cloud-lightning',
    title: {
      ky: 'Чагылган, туман же таш кулоо',
      ru: 'Гроза, густой туман или камнепад',
      en: 'Thunderstorm, Fog or Rockfall'
    },
    urgentSummary: {
      ky: 'Чагылганда кырдан, бийик дарактардан жана металл таяктардан 30 м алыс болуңуз!',
      ru: 'В грозу срочно уйдите с гребня/вершины, отложите палки и ледорубы на 20–30 м!',
      en: 'In lightning, drop off ridges immediately and place poles/ice axes 20–30 m away!'
    },
    steps: {
      ky: [
        'Чагылган башталса: кырдан жана жалгыз дарактардан ылдый түшүңүз. Рюкзак үстүнө отуруп, бутту бириктириңиз (жерге жатпаңыз!).',
        'Таш кулоо коркунучу болсо: чукул жардын астынан тез чыгып, тик асканын түбүнө жабышпаңыз же алыстаңыз.',
        'Коюу туманда: картадагы изиңизди гана ээрчиңиз, божомолдоп баспаңыз.'
      ],
      ru: [
        'В грозу: немедленно спуститесь с гребней/вершин, уберите треккинговые палки в сторону на 20–30 м. Сядьте на рюкзак, сведя стопы вместе (не ложитесь плашмя!).',
        'При камнепаде: не стойте под крутыми желобами, следите за склоном выше, используйте каску/рюкзак над головой.',
        'В густом тумане: идите строго по GPS-треку. Если трек потерян и видимость <10 м — остановитесь и переждите.'
      ],
      en: [
        'Lightning: descend ridges/peaks immediately, drop metal poles 20–30 m away. Crouch on your backpack with feet together (never lie flat).',
        'Rockfall: move out of gullies and beneath steep chutes quickly; shield your head.',
        'Dense fog: navigate strictly via GPS breadcrumb track; if visibility <10 m near cliffs, stop and wait.'
      ]
    }
  }
];

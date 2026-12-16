import type { Language } from '../../utils/geo';

/** Texts for the guide check: the button and form on a route, and the mark on checked routes. */
export const ROUTE_CHECK_TEXT: Record<
  Language,
  {
    openBtn: string;
    title: string;
    intro: string;
    nameLabel: string;
    orgLabel: string;
    orgPlaceholder: string;
    contactLabel: string;
    contactPlaceholder: string;
    dateLabel: string;
    verdictLabel: string;
    verdictMatches: string;
    verdictDiffers: string;
    noteLabel: string;
    notePlaceholder: string;
    trackTitle: string;
    trackAttach: (points: number, km: string, share: number | null) => string;
    trackNone: (recordBtn: string, mapTab: string) => string;
    consent: string;
    submit: string;
    sending: string;
    sent: string;
    close: string;
    errOffline: string;
    errRateLimited: string;
    errGeneric: string;
    badge: string;
    checkedBy: (who: string, date: string) => string;
    differsBy: (who: string, date: string) => string;
  }
> = {
  ky: {
    openBtn: 'Мен гидмин — маршрутту текшерүү',
    title: 'Гид маршрутту текшерет',
    intro:
      'Бул маршрутту басып өтсөңүз, колдонмодогу сызык чыныгы чыйыр менен дал келеби, жазыңыз. Модератор текшергенден кийин маршрутта сиздин атыңыз менен «Гид текшерген» белгиси пайда болот.',
    nameLabel: 'Атыңыз',
    orgLabel: 'Уюм, альпклуб же лицензия (милдеттүү эмес)',
    orgPlaceholder: 'Мисалы: альпклуб, туроператор',
    contactLabel: 'Телефон же Telegram — модератор үчүн гана, жарыяланбайт',
    contactPlaceholder: '+996 … же @username',
    dateLabel: 'Маршрутту качан басып өттүңүз',
    verdictLabel: 'Колдонмодогу маршрут сызыгы',
    verdictMatches: 'Чыйыр менен дал келет',
    verdictDiffers: 'Чыйырдан айырмаланат',
    noteLabel: 'Эмнени билүү керек',
    notePlaceholder: 'Чыйырдын абалы, кечүүлөр, коркунучтуу жерлер, сызык кайсы жерде чыйырдан четтейт',
    trackTitle: 'GPS трек',
    trackAttach: (points, km, share) =>
      `Жазылган тректи тиркөө: ${points} чекит, ${km} км` +
      (share === null ? '' : `, ${share}% маршрут сызыгына жакын`),
    trackNone: (recordBtn, mapTab) =>
      `Жазылган трек жок. Аны «${mapTab}» өтмөгүндө «${recordBtn}» баскычы менен жазса болот. Трек модераторго текшерүүнү ырастоого жардам берет, ал эми сызык туура эмес болсо, аны оңдойт.`,
    consent:
      'Атым жана уюмум колдонмодо маршруттун жанында көрсөтүлүшүнө, ал эми тиркелген трек маршруттун сызыгы болуп калышына макулмун',
    submit: 'Текшерүүгө жөнөтүү',
    sending: 'Жөнөтүлүүдө…',
    sent: 'Рахмат! Текшерүү модераторго жөнөтүлдү. Жарыялоодон мурун ал сиз менен байланышышы мүмкүн.',
    close: 'Жабуу',
    errOffline: 'Текшерүүнү жөнөтүү үчүн интернет керек.',
    errRateLimited: 'Өтүнмө өтө көп. Бир сааттан кийин кайталаңыз.',
    errGeneric: 'Жөнөтүлгөн жок. Кайра аракет кылыңыз.',
    badge: 'Гид текшерген',
    checkedBy: (who, date) => `Гид ${who} ${date} маршрутту басып өтүп, сызык чыйыр менен дал келерин ырастады.`,
    differsBy: (who, date) => `Гид ${who} ${date}: маршрут сызыгы чыныгы чыйырдан айырмаланат.`
  },
  ru: {
    openBtn: 'Я гид — проверить маршрут',
    title: 'Проверка маршрута гидом',
    intro:
      'Если вы прошли этот маршрут, расскажите, совпадает ли линия в приложении с настоящей тропой. После проверки модератором у маршрута появится отметка «Проверен гидом» с вашим именем.',
    nameLabel: 'Ваше имя',
    orgLabel: 'Организация, альпклуб или лицензия (необязательно)',
    orgPlaceholder: 'Например: альпклуб, туроператор',
    contactLabel: 'Телефон или Telegram — только для модератора, не публикуется',
    contactPlaceholder: '+996 … или @username',
    dateLabel: 'Когда вы прошли маршрут',
    verdictLabel: 'Линия маршрута в приложении',
    verdictMatches: 'Совпадает с тропой',
    verdictDiffers: 'Отличается от тропы',
    noteLabel: 'Что важно знать',
    notePlaceholder: 'Состояние тропы, броды, опасные места, где линия расходится с тропой',
    trackTitle: 'GPS-трек',
    trackAttach: (points, km, share) =>
      `Приложить записанный трек: ${points} точек, ${km} км` +
      (share === null ? '' : `, ${share}% рядом с линией маршрута`),
    trackNone: (recordBtn, mapTab) =>
      `Записанного трека нет. Его можно записать на вкладке «${mapTab}» кнопкой «${recordBtn}». Трек помогает модератору подтвердить проверку, а если линия неверна — исправить её.`,
    consent:
      'Я согласен, что моё имя и организация будут показаны в приложении рядом с маршрутом, а приложенный трек может стать линией маршрута',
    submit: 'Отправить на проверку',
    sending: 'Отправляем…',
    sent: 'Спасибо! Проверка отправлена модератору. Перед публикацией он может с вами связаться.',
    close: 'Закрыть',
    errOffline: 'Чтобы отправить проверку, нужен интернет.',
    errRateLimited: 'Слишком много заявок. Попробуйте через час.',
    errGeneric: 'Не получилось отправить. Попробуйте ещё раз.',
    badge: 'Проверен гидом',
    checkedBy: (who, date) => `Гид ${who} прошёл маршрут ${date} и подтвердил, что линия совпадает с тропой.`,
    differsBy: (who, date) => `Гид ${who}, ${date}: линия маршрута отличается от настоящей тропы.`
  },
  en: {
    openBtn: "I'm a guide — check this route",
    title: 'Guide check of the route',
    intro:
      'If you have walked this route, tell us whether the line in the app matches the real trail. Once a moderator approves it, the route shows "Checked by a guide" with your name.',
    nameLabel: 'Your name',
    orgLabel: 'Organisation, alpine club or licence (optional)',
    orgPlaceholder: 'For example: alpine club, tour operator',
    contactLabel: 'Phone or Telegram — only for the moderator, never published',
    contactPlaceholder: '+996 … or @username',
    dateLabel: 'When you walked the route',
    verdictLabel: 'The route line in the app',
    verdictMatches: 'Matches the trail',
    verdictDiffers: 'Differs from the trail',
    noteLabel: 'What people should know',
    notePlaceholder: 'Trail condition, river crossings, dangerous spots, where the line leaves the trail',
    trackTitle: 'GPS track',
    trackAttach: (points, km, share) =>
      `Attach the recorded track: ${points} points, ${km} km` +
      (share === null ? '' : `, ${share}% close to the route line`),
    trackNone: (recordBtn, mapTab) =>
      `No recorded track. You can record one on the ${mapTab} tab with "${recordBtn}". A track helps the moderator confirm the check and, if the line is wrong, fix it.`,
    consent:
      'I agree that my name and organisation are shown in the app next to the route, and that an attached track may become the route line',
    submit: 'Send for review',
    sending: 'Sending…',
    sent: 'Thank you! The check went to the moderator, who may contact you before publishing it.',
    close: 'Close',
    errOffline: 'You need internet to send the check.',
    errRateLimited: 'Too many requests. Try again in an hour.',
    errGeneric: 'Could not send. Please try again.',
    badge: 'Checked by a guide',
    checkedBy: (who, date) => `Guide ${who} walked the route on ${date} and confirmed the line matches the trail.`,
    differsBy: (who, date) => `Guide ${who}, ${date}: the route line differs from the real trail.`
  }
};

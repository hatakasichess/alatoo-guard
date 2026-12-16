import type { Language } from '../../utils/geo';

/** Texts for a new route proposed by a guide: the card under the route list and its form. */
export const ROUTE_PROPOSAL_TEXT: Record<
  Language,
  {
    cardTitle: string;
    cardText: string;
    openBtn: string;
    title: string;
    intro: string;
    routeNameLabel: string;
    routeNamePlaceholder: string;
    difficultyLabel: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    trackTitle: string;
    trackReady: (points: number, km: string) => string;
    trackNone: (recordBtn: string, mapTab: string) => string;
    consent: string;
    submit: string;
    sent: string;
  }
> = {
  ky: {
    cardTitle: 'Сиз алып барган маршрут жокпу?',
    cardText:
      'Аны тректи жазып басып өтүп, сунуштаңыз. Модератор текшергенден кийин маршрут колдонмодо сиздин атыңыз менен пайда болот.',
    openBtn: 'Мен гидмин — жаңы маршрут сунуштоо',
    title: 'Гидден жаңы маршрут',
    intro:
      'Колдонмодо жок маршрутту сунуштаңыз. Маршруттун сызыгы сиздин GPS трегиңиз болот, ошондуктан адегенде аны тректи жазып басып өтүңүз.',
    routeNameLabel: 'Маршруттун аталышы',
    routeNamePlaceholder: 'Мисалы: Кашка-Суу капчыгайы — шаркыратма',
    difficultyLabel: 'Татаалдыгы',
    descriptionLabel: 'Сүрөттөмө',
    descriptionPlaceholder: 'Кайдан башталат, чыйыр кайда алып барат, кечүүлөр, коркунучтуу жерлер, качан барган жакшы',
    trackTitle: 'GPS трек (милдеттүү)',
    trackReady: (points, km) => `Жазылган трек жөнөтүлөт: ${points} чекит, ${km} км. Ал маршруттун сызыгы болот.`,
    trackNone: (recordBtn, mapTab) =>
      `Жазылган трек жок. Маршрут боюнча барганда жазып алыңыз: «${mapTab}» өтмөгү, «${recordBtn}» баскычы. Трексиз маршрутту тартууга болбойт.`,
    consent: 'Атым, уюмум жана жазылган трегим колдонмодо ушул маршрут катары көрсөтүлүшүнө макулмун',
    submit: 'Маршрутту жөнөтүү',
    sent: 'Рахмат! Маршрут модераторго жөнөтүлдү. Жарыялоодон мурун ал сиз менен байланышышы мүмкүн.'
  },
  ru: {
    cardTitle: 'Нет маршрута, который вы водите?',
    cardText:
      'Пройдите его с записью трека и предложите. После проверки модератором маршрут появится в приложении с вашим именем.',
    openBtn: 'Я гид — предложить новый маршрут',
    title: 'Новый маршрут от гида',
    intro:
      'Предложите маршрут, которого нет в приложении. Линией маршрута станет ваш GPS-трек, поэтому сначала пройдите его с записью трека.',
    routeNameLabel: 'Название маршрута',
    routeNamePlaceholder: 'Например: Ущелье Кашка-Суу — водопад',
    difficultyLabel: 'Сложность',
    descriptionLabel: 'Описание',
    descriptionPlaceholder: 'Откуда старт, куда ведёт тропа, броды, опасные места, когда лучше идти',
    trackTitle: 'GPS-трек (обязательно)',
    trackReady: (points, km) => `Будет отправлен записанный трек: ${points} точек, ${km} км. Он станет линией маршрута.`,
    trackNone: (recordBtn, mapTab) =>
      `Записанного трека нет. Запишите его, когда пойдёте по маршруту: вкладка «${mapTab}», кнопка «${recordBtn}». Без трека маршрут не нарисовать.`,
    consent: 'Я согласен, что моё имя, организация и записанный трек будут показаны в приложении как этот маршрут',
    submit: 'Отправить маршрут',
    sent: 'Спасибо! Маршрут отправлен модератору. Перед публикацией он может с вами связаться.'
  },
  en: {
    cardTitle: 'Is a route you guide missing?',
    cardText:
      'Walk it while recording a track and send it in. Once a moderator approves it, the route appears in the app with your name.',
    openBtn: "I'm a guide — suggest a new route",
    title: 'New route from a guide',
    intro:
      'Suggest a route that is not in the app. Your GPS track becomes the route line, so walk it with track recording first.',
    routeNameLabel: 'Route name',
    routeNamePlaceholder: 'For example: Kashka-Suu gorge — waterfall',
    difficultyLabel: 'Difficulty',
    descriptionLabel: 'Description',
    descriptionPlaceholder: 'Where it starts, where the trail goes, river crossings, dangerous spots, best season',
    trackTitle: 'GPS track (required)',
    trackReady: (points, km) => `The recorded track will be sent: ${points} points, ${km} km. It becomes the route line.`,
    trackNone: (recordBtn, mapTab) =>
      `No recorded track. Record one when you walk the route: the ${mapTab} tab, "${recordBtn}". Without a track the route cannot be drawn.`,
    consent: 'I agree that my name, organisation and recorded track are shown in the app as this route',
    submit: 'Send the route',
    sent: 'Thank you! The route went to the moderator, who may contact you before publishing it.'
  }
};

import type { Language } from '../../utils/geo';

export interface MySubmissionsText {
  title: string;
  intro: string;
  kindCheck: string;
  kindProposal: string;
  sentOn: (date: string) => string;
  pending: string;
  rejected: string;
  checkPublished: string;
  checkTrackLive: string;
  checkTrackWaiting: string;
  proposalLive: string;
  proposalWaiting: string;
  refresh: string;
}

export const MY_SUBMISSIONS_TEXT: Record<Language, MySubmissionsText> = {
  ky: {
    title: 'Менин жөнөткөндөрүм',
    intro: 'Ушул телефондон жөнөткөн текшерүүлөр жана маршруттар.',
    kindCheck: 'Маршрутту текшерүү',
    kindProposal: 'Жаңы маршрут',
    sentOn: (date) => `${date} жөнөтүлдү`,
    pending: 'Модератор карап жатат',
    rejected: 'Кабыл алынган жок',
    checkPublished: 'Маршруттун барагында жарыяланды',
    checkTrackLive: 'Жарыяланды, сиздин трек маршруттун сызыгы болду',
    checkTrackWaiting: 'Жарыяланды. Текшерүүдөн кийин сиздин трек маршруттун сызыгы болушу мүмкүн',
    proposalLive: 'Колдонмодо жарыяланды',
    proposalWaiting: 'Кабыл алынды. Сызык текшерилип, аты которулгандан кийин колдонмодо пайда болот',
    refresh: 'Жаңылоо'
  },
  ru: {
    title: 'Мои заявки',
    intro: 'Проверки и маршруты, отправленные с этого телефона.',
    kindCheck: 'Проверка маршрута',
    kindProposal: 'Новый маршрут',
    sentOn: (date) => `отправлено ${date}`,
    pending: 'На проверке у модератора',
    rejected: 'Не принята',
    checkPublished: 'Опубликована на странице маршрута',
    checkTrackLive: 'Опубликована, ваш трек стал линией маршрута',
    checkTrackWaiting: 'Опубликована. После проверки ваш трек может стать линией маршрута',
    proposalLive: 'Опубликован в приложении',
    proposalWaiting: 'Принят. Появится в приложении после проверки линии и перевода названия',
    refresh: 'Обновить'
  },
  en: {
    title: 'My submissions',
    intro: 'Checks and routes sent from this phone.',
    kindCheck: 'Route check',
    kindProposal: 'New route',
    sentOn: (date) => `sent ${date}`,
    pending: 'Waiting for the moderator',
    rejected: 'Not accepted',
    checkPublished: 'Published on the route page',
    checkTrackLive: 'Published; your track is now the route line',
    checkTrackWaiting: 'Published. After a review your track may become the route line',
    proposalLive: 'Published in the app',
    proposalWaiting: 'Accepted. It will appear in the app once the line is reviewed and the name translated',
    refresh: 'Refresh'
  }
};

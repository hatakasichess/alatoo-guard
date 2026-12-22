# Декларации о местоположении для Google Play

Готовые ответы для Play Console → **Контент приложения** (App content) и сценарий видео. Правила
сверены 22 декабря 2026 по страницам Google:
[службы переднего плана](https://support.google.com/googleplay/android-developer/answer/16965181?hl=en),
[точное местоположение](https://support.google.com/googleplay/android-developer/answer/17033915?hl=en),
[фоновое местоположение](https://support.google.com/googleplay/android-developer/answer/9799150?hl=en).
Названия пунктов в консоли могут немного отличаться.

Декларация фонового местоположения не нужна: в манифесте нет `ACCESS_BACKGROUND_LOCATION`. Если
консоль всё же её просит, значит загружена старая сборка (до декабря 2026).

## Служба переднего плана: location

**Сценарии использования** (выбрать из списка): *Navigation* и *User-initiated location sharing*.

**Что делает функция** (вставить на английском):

```
AlaToo Guard is a hiking safety app for the mountains of Kyrgyzstan. The hiker starts location use in the open app, in one of two ways:
1. "Record Trail" on the map: the app records the hike and warns the hiker when they leave the trail or when it is time to turn back.
2. The "I am back" safety timer: if the hiker does not check in on time, the contacts they chose get an alarm with the route and the last known position.
Both work while the phone is in a pocket with the screen off. A notification is visible all the time. Location use stops as soon as the hiker stops the track and checks in or cancels the timer.
```

**Что будет, если задачу отложить или прервать:**

```
The hiker would not be warned about leaving the trail, and their contacts and rescuers would get an old position. In the mountains, where there is often no signal, this position may be the only clue where to search.
```

## Точное местоположение: ACCESS_FINE_LOCATION

**Функции** (выбрать из списка): *Navigation*, *Live tracking*, *One-time sharing* (координаты в SOS-SMS)
и *Location tagging* (точки связи, воды и опасностей).

**Почему не хватает приблизительного местоположения или кнопки местоположения:**

```
Approximate location is accurate to about 2 km. A trail warning needs to know that the hiker is some 100 m off the path, and rescuers need the exact point on a slope or in a gorge. The location button gives a single fix after a tap, but the track and the safety timer need positions for the whole hike with the screen off.
```

## Сценарий видео

Одно видео на 60–90 секунд показывает обе функции. Снимать на телефоне с Android 14 или новее, с
приложением из закрытого теста, на английском интерфейсе. Запись экрана: шторка → «Запись экрана».
Перед съёмкой удалите приложение и установите заново, чтобы был виден запрос разрешения. Загрузите
видео на YouTube с доступом «по ссылке».

| Сек. | Что показать | Подпись в кадре |
|---|---|---|
| 0–5 | Открыть приложение, выбрать маршрут | AlaToo Guard: safety on mountain trails |
| 5–15 | Вкладка «Map» → кнопка «Record Trail» | The hiker starts recording |
| 15–22 | Системный запрос местоположения → «While using the app» | Location permission |
| 22–32 | Свернуть приложение, открыть шторку: видно уведомление «AlaToo Guard • GPS» | Runs with a visible notification |
| 32–40 | Выключить и включить экран, вернуться в приложение: трек продолжился | Works with the screen off |
| 40–48 | Остановить запись, открыть шторку: уведомления нет | Stops when the hiker stops it |
| 48–65 | Вкладка таймера: имя, время возвращения, кнопка «Start Hike & Arm Safety Timer», снова уведомление | "I am back" safety timer |
| 65–80 | Отметиться, что вернулись: уведомление исчезло | Stops at check-in |

Не снимайте настоящие телефоны, имена и адрес дома: видео увидят проверяющие. Для контакта
подойдёт имя «Test».

## Перед отправкой

- [ ] Сборка новее 22 декабря 2026, в списке разрешений нет фонового местоположения.
- [ ] Видео открывается по ссылке без входа в аккаунт.
- [ ] Политика конфиденциальности открывается: `https://alatoo-guard.pages.dev/privacy.html`.
- [ ] Ответы Data safety совпадают с таблицей в [GOOGLE_PLAY.md](../GOOGLE_PLAY.md).

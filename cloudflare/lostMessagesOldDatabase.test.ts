import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cron, HOUR, MIN, pass, patchTimer, setNow, startTimer, START, tg, to, setUpWorker, watch } from './testHarness';

// d1_schema.sql is only run for a new installation: the worker has to add what it needs itself.
setUpWorker(readFileSync(new URL('./testdata/schema-2026-12-26.sql', import.meta.url), 'utf-8'));

it('delivers the missed "I am back" on the database that is already in production', async () => {
  await startTimer();
  await watch(501);
  setNow(START + HOUR + MIN);
  await cron();
  tg.fail = () => 502;
  await patchTimer({ status: 'checked_in' });
  await pass(10 * MIN);
  tg.fail = () => null;
  await pass(10 * MIN);
  expect(to(501, 'Всё в порядке!')).toHaveLength(1);
});

// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { db } from './db';
import { attendanceApi } from '../api/attendance';
import { saveMarks, startBackgroundSync, syncNow } from './sync';

// Only the network is faked; marks go through the real phone storage.
const onSent = vi.fn();
const save = () => saveMarks({ classId: 'c1', date: '2026-01-05', period: 0, statuses: { s1: 'P' } });
const accept = async ({ marks }) => ({ results: marks.map((m) => ({ studentId: m.studentId, clientId: m.clientId, result: 'saved' })) });

startBackgroundSync(onSent);

beforeEach(async () => {
  await syncNow();
  await db.marks.clear();
  onSent.mockClear();
});
afterEach(() => vi.restoreAllMocks());

test('screens are told to refresh only once the server has the marks', async () => {
  let reply;
  const post = vi.spyOn(attendanceApi, 'saveBulk').mockImplementation((body) => new Promise((resolve) => { reply = () => resolve(accept(body)); }));

  await save();
  await vi.waitFor(() => expect(post).toHaveBeenCalled());
  expect(onSent).not.toHaveBeenCalled();

  reply();
  await vi.waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
});

test('marks saved offline refresh the screens after reconnecting', async () => {
  vi.spyOn(attendanceApi, 'saveBulk').mockImplementation(accept);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await save();
  await syncNow();
  expect(onSent).not.toHaveBeenCalled();

  online.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
});

test('nothing refreshes when the server cannot be reached', async () => {
  vi.spyOn(attendanceApi, 'saveBulk').mockRejectedValue(new Error('Network Error'));
  await save();
  await syncNow();
  expect(onSent).not.toHaveBeenCalled();
});

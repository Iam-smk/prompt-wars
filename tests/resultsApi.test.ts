import { describe, expect, it } from 'vitest';
import { decodeFirestoreRestValue, formatPublicResultsJson } from '../api/results';

describe('Public Results JSON API (/api/results)', () => {
  it('decodes Firestore REST fields and formats teamName, participants, score, winner, and runner', () => {
    const restFields = {
      updatedAt: { stringValue: '2026-12-16T10:00:00.000Z' },
      teams: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  teamId: { stringValue: 't1' },
                  teamName: { stringValue: 'Alpha Prompters' },
                  score: { integerValue: '96' },
                  isWinner: { booleanValue: true },
                  isRunner: { booleanValue: false },
                  participants: {
                    mapValue: {
                      fields: {
                        participant1: { stringValue: 'Aarav' },
                        participant2: { stringValue: 'Diya' },
                        participant3: { stringValue: 'Karthik' },
                      },
                    },
                  },
                },
              },
            },
            {
              mapValue: {
                fields: {
                  teamId: { stringValue: 't2' },
                  teamName: { stringValue: 'Beta Builders' },
                  score: { doubleValue: 89.5 },
                  isWinner: { booleanValue: false },
                  isRunner: { booleanValue: true },
                  participants: {
                    mapValue: {
                      fields: {
                        participant1: { stringValue: 'Meera' },
                        participant2: { stringValue: 'Rohan' },
                        participant3: { stringValue: '' },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      },
    };

    const decoded = decodeFirestoreRestValue({ mapValue: { fields: restFields } }) as Record<
      string,
      unknown
    >;
    const formatted = formatPublicResultsJson(decoded);

    expect(formatted.ok).toBe(true);
    expect(formatted.winner).toEqual({
      teamId: 't1',
      teamName: 'Alpha Prompters',
      participants: {
        participant1: 'Aarav',
        participant2: 'Diya',
        participant3: 'Karthik',
      },
      score: 96,
    });
    expect(formatted.runner).toEqual({
      teamId: 't2',
      teamName: 'Beta Builders',
      participants: {
        participant1: 'Meera',
        participant2: 'Rohan',
        participant3: '',
      },
      score: 89.5,
    });
    expect(formatted.teams).toHaveLength(2);
    expect(formatted.teams[0].winner).toBe(true);
    expect(formatted.teams[0].runner).toBe(false);
    expect(formatted.teams[1].winner).toBe(false);
    expect(formatted.teams[1].runner).toBe(true);
  });
});

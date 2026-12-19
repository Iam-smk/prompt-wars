import { describe, expect, it } from 'vitest';
import { decodeFirestoreRestValue, formatPublicResultsJson } from '../api/results';
import { buildPublicApiResultsPayload } from '../src/services/evaluationService';

describe('Public Results JSON API (/api/results)', () => {
  it('decodes canonical schemaVersion 1 Firestore REST fields cleanly', () => {
    const restFields = {
      schemaVersion: { integerValue: '1' },
      eventId: { stringValue: 'digital-detectives' },
      eventName: { stringValue: 'TREASURE HUNT' },
      organizer: { stringValue: 'DEXUS' },
      resultStatus: { stringValue: 'confirmed' },
      exportedAt: { stringValue: '2026-12-19T05:35:18.964Z' },
      competition: {
        mapValue: {
          fields: {
            totalTeams: { integerValue: '2' },
            maximumJudgeScore: { integerValue: '100' },
            prizes: {
              mapValue: {
                fields: {
                  first: { integerValue: '20' },
                  second: { integerValue: '10' },
                  others: { integerValue: '0' },
                },
              },
            },
          },
        },
      },
      teams: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  teamName: { stringValue: 'PHOENIX' },
                  teamKey: { stringValue: 'phoenix' },
                  registration: {
                    mapValue: {
                      fields: {
                        collegeName: { stringValue: 'ANJAC' },
                        department: { stringValue: 'M.Sc CS' },
                        registrationStatus: { stringValue: 'registered' },
                      },
                    },
                  },
                  members: {
                    arrayValue: {
                      values: [
                        {
                          mapValue: {
                            fields: {
                              name: { stringValue: 'harish' },
                              email: { stringValue: 'harish@gmail.com' },
                              programme: { stringValue: 'M.Sc CS' },
                              role: { nullValue: null },
                            },
                          },
                        },
                      ],
                    },
                  },
                  judging: {
                    mapValue: {
                      fields: {
                        judgeScore: { integerValue: '97' },
                        maximumJudgeScore: { integerValue: '100' },
                        rank: { integerValue: '1' },
                        scoringStatus: { stringValue: 'completed' },
                        detailsAvailable: { booleanValue: true },
                        completionTimestamp: { stringValue: '2026-12-19T05:22:17.607Z' },
                      },
                    },
                  },
                  award: {
                    mapValue: {
                      fields: {
                        prizePosition: { stringValue: 'first' },
                        overallPoints: { integerValue: '20' },
                        winnerConfirmed: { booleanValue: true },
                        confirmedAt: { stringValue: '2026-12-19T05:26:14.236Z' },
                      },
                    },
                  },
                },
              },
            },
            {
              mapValue: {
                fields: {
                  teamName: { stringValue: 'METEORS' },
                  teamKey: { stringValue: 'meteors' },
                  registration: {
                    mapValue: {
                      fields: {
                        collegeName: { stringValue: 'ANJAC' },
                        department: { stringValue: 'BCA' },
                        registrationStatus: { stringValue: 'registered' },
                      },
                    },
                  },
                  members: {
                    arrayValue: {
                      values: [
                        {
                          mapValue: {
                            fields: {
                              name: { stringValue: 'ciri' },
                              email: { stringValue: 'me3@gmail.com' },
                              programme: { stringValue: 'BCA' },
                              role: { nullValue: null },
                            },
                          },
                        },
                      ],
                    },
                  },
                  judging: {
                    mapValue: {
                      fields: {
                        judgeScore: { integerValue: '88' },
                        maximumJudgeScore: { integerValue: '100' },
                        rank: { integerValue: '2' },
                        scoringStatus: { stringValue: 'completed' },
                        detailsAvailable: { booleanValue: true },
                        completionTimestamp: { stringValue: '2026-12-19T05:22:39.194Z' },
                      },
                    },
                  },
                  award: {
                    mapValue: {
                      fields: {
                        prizePosition: { stringValue: 'second' },
                        overallPoints: { integerValue: '10' },
                        winnerConfirmed: { booleanValue: true },
                        confirmedAt: { stringValue: '2026-12-19T05:26:14.236Z' },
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

    expect(formatted.schemaVersion).toBe(1);
    expect(formatted.eventId).toBe('digital-detectives');
    expect(formatted.eventName).toBe('TREASURE HUNT');
    expect(formatted.organizer).toBe('DEXUS');
    expect(formatted.resultStatus).toBe('confirmed');
    expect(formatted.competition).toEqual({
      totalTeams: 2,
      maximumJudgeScore: 100,
      prizes: { first: 20, second: 10, others: 0 },
    });
    expect(formatted.teams[0]).toMatchObject({
      teamName: 'PHOENIX',
      teamKey: 'phoenix',
      registration: {
        collegeName: 'ANJAC',
        department: 'M.Sc CS',
        registrationStatus: 'registered',
      },
      award: {
        prizePosition: 'first',
        overallPoints: 20,
        winnerConfirmed: true,
      },
    });
    expect(formatted.teams[1].award).toMatchObject({
      prizePosition: 'second',
      overallPoints: 10,
      winnerConfirmed: true,
    });
  });

  it('converts legacy flat result documents into canonical schemaVersion 1', () => {
    const legacy = {
      updatedAt: '2026-12-16T10:00:00.000Z',
      teams: [
        {
          teamId: 't1',
          teamName: 'THUNDERBIRD',
          score: 96,
          isWinner: true,
          isRunner: false,
          participants: { participant1: 'Aarav', participant2: 'Diya', participant3: '' },
        },
      ],
    };

    const formatted = formatPublicResultsJson(legacy);
    expect(formatted.schemaVersion).toBe(1);
    expect(formatted.resultStatus).toBe('confirmed');
    expect(formatted.teams[0].teamKey).toBe('thunderbird');
    expect(formatted.teams[0].members).toHaveLength(2);
    expect(formatted.teams[0].judging.judgeScore).toBe(96);
    expect(formatted.teams[0].award).toMatchObject({
      prizePosition: 'first',
      overallPoints: 20,
      winnerConfirmed: true,
    });
  });

  it('builds canonical schemaVersion 1 export JSON with prompt-wars event metadata', () => {
    const payload = buildPublicApiResultsPayload({
      eventId: 'prompt-wars',
      eventName: 'PROMPT WARS',
      organizer: 'DEXUS',
      winnerTeamId: 't1',
      runnerTeamId: 't2',
      teams: [
        {
          teamId: 't1',
          teamName: 'PHOENIX',
          teamCode: 'PW-01',
          logoId: 'phoenix',
          collegeName: 'ANJAC',
          programme: 'M.Sc CS',
          captainUserId: 'u1',
          captainEmail: 'harish@gmail.com',
          participants: { participant1: 'harish', participant2: '', participant3: '' },
          status: 'active',
        },
        {
          teamId: 't2',
          teamName: 'METEORS',
          teamCode: 'PW-02',
          collegeName: 'ANJAC',
          programme: 'BCA',
          captainUserId: 'u2',
          captainEmail: 'me3@gmail.com',
          participants: { participant1: 'ciri', participant2: '', participant3: '' },
          status: 'active',
        },
      ],
      evaluations: [
        {
          evaluationId: 't1_r1',
          teamId: 't1',
          teamName: 'PHOENIX',
          roundId: 'r1',
          roundName: 'Prompt Sprint',
          submissionId: 't1_r1',
          criteriaScores: { clarity: 20 },
          totalScore: 95,
          maxTotalScore: 100,
          judgeComments: '',
          evaluationStatus: 'finalized',
          releasedToTeam: false,
          evaluatedBy: 'admin1',
          evaluatedByEmail: 'admin@test.com',
          evaluatedAt: '2026-12-19T10:00:00.000Z',
        },
      ],
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.eventId).toBe('prompt-wars');
    expect(payload.eventName).toBe('PROMPT WARS');
    expect(payload.resultStatus).toBe('confirmed');
    expect(payload.competition).toEqual({
      totalTeams: 2,
      maximumJudgeScore: 100,
      prizes: { first: 20, second: 10, others: 0 },
    });
    expect(payload.teams[0]).toMatchObject({
      teamName: 'PHOENIX',
      teamKey: 'phoenix',
      registration: { collegeName: 'ANJAC', department: 'M.Sc CS', registrationStatus: 'registered' },
      judging: { judgeScore: 95, rank: 1, scoringStatus: 'completed', detailsAvailable: true },
      award: { prizePosition: 'first', overallPoints: 20, winnerConfirmed: true },
    });
    expect(payload.teams[1].award).toMatchObject({
      prizePosition: 'second',
      overallPoints: 10,
      winnerConfirmed: true,
    });
  });
});

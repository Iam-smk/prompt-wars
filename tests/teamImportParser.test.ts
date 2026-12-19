import { describe, expect, it } from 'vitest';
import { parseTeamImportJson } from '../src/utils/teamImportParser';
import { findLotIdentity, LOT_IDENTITIES } from '../src/data/lotIdentities';

describe('Team JSON Import Parser', () => {
  it('parses event JSON with teamId, teamName, email, college, programme, and participants array', () => {
    const sample = JSON.stringify({
      eventId: 'digital-detectives',
      eventName: 'TREASURE HUNT',
      totalTeams: 3,
      totalParticipants: 9,
      teams: [
        {
          teamId: 'lady-doak-college-madurai__computer-science',
          teamName: 'THUNDERBIRD',
          email: 'thunderbird.cs@ldc-demo.edu.in',
          college: 'Lady Doak College, Madurai',
          programme: 'Computer Science (B.Sc CS and M.Sc CS)',
          participants: [
            {
              participantId: 'PRT-DD2001',
              name: 'Subhashini R',
              mobile: '9894512301',
              individualProgramme: 'B.Sc CS',
            },
            {
              participantId: 'PRT-DD2002',
              name: 'Meenakshi Sundaram A',
              mobile: '9894512302',
              individualProgramme: 'M.Sc CS',
            },
            {
              participantId: 'PRT-DD2003',
              name: 'Janani Sri K',
              mobile: '9894512303',
              individualProgramme: 'B.Sc CS',
            },
          ],
        },
      ],
    });

    const result = parseTeamImportJson(sample);
    expect(result.ok).toBe(true);
    expect(result.eventId).toBe('digital-detectives');
    expect(result.eventName).toBe('TREASURE HUNT');
    expect(result.teams).toHaveLength(1);
    expect(result.teams[0]).toMatchObject({
      teamId: 'lady-doak-college-madurai__computer-science',
      teamName: 'THUNDERBIRD',
      logoId: 'thunderbird',
      email: 'thunderbird.cs@ldc-demo.edu.in',
      collegeName: 'Lady Doak College, Madurai',
      programme: 'Computer Science (B.Sc CS and M.Sc CS)',
      captainName: 'Subhashini R',
      participants: {
        participant1: 'Subhashini R',
        participant2: 'Meenakshi Sundaram A',
        participant3: 'Janani Sri K',
      },
    });
    expect(result.teams[0].participantDetails).toHaveLength(3);
    expect(result.teams[0].participantDetails[0].participantId).toBe('PRT-DD2001');
  });

  it('reports validation errors for invalid JSON or missing email', () => {
    expect(parseTeamImportJson('{bad json').ok).toBe(false);
    const missingEmail = parseTeamImportJson(
      JSON.stringify({ teams: [{ teamName: 'NoEmailTeam' }] })
    );
    expect(missingEmail.ok).toBe(false);
    expect(missingEmail.errors[0]).toContain('email');
  });

  it('matches lot emblem identities by team name and aliases', () => {
    expect(LOT_IDENTITIES).toHaveLength(30);
    expect(findLotIdentity('THUNDERBIRD')?.id).toBe('thunderbird');
    expect(findLotIdentity('PEGASUS')?.id).toBe('pegasus');
    expect(findLotIdentity('GUARDIANS')?.id).toBe('guardians');
    expect(findLotIdentity('Frost Wolves')?.id).toBe('frost-wolves');
    expect(findLotIdentity('Team Phoenix')?.id).toBe('phoenix');
    expect(findLotIdentity('Unknown Custom Name')).toBeNull();
  });
});

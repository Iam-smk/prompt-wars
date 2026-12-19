import type { ParticipantDetail, TeamParticipants } from '@/types';
import { findLotIdentity } from '@/data/lotIdentities';

export interface ParsedImportTeam {
  teamId: string;
  teamName: string;
  logoId?: string;
  email: string;
  collegeName: string;
  programme: string;
  captainName: string;
  participants: TeamParticipants;
  participantDetails: ParticipantDetail[];
}

export interface TeamImportParseResult {
  ok: boolean;
  eventId?: string;
  eventName?: string;
  organizer?: string;
  teams: ParsedImportTeam[];
  errors: string[];
}

function sanitizeTeamDocId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

/**
 * Parses an uploaded competition JSON export (e.g. { eventId, eventName, teams: [...] })
 * into normalized team records ready for provisioning.
 */
export function parseTeamImportJson(rawText: string): TeamImportParseResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { ok: false, teams: [], errors: ['JSON content is empty.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      teams: [],
      errors: [
        `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Parse error'}`,
      ],
    };
  }

  let rawTeams: unknown[] = [];
  let eventId: string | undefined;
  let eventName: string | undefined;
  let organizer: string | undefined;

  if (Array.isArray(parsed)) {
    rawTeams = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.eventId === 'string' && obj.eventId.trim()) eventId = obj.eventId.trim();
    if (typeof obj.eventName === 'string' && obj.eventName.trim()) eventName = obj.eventName.trim();
    if (typeof obj.organizer === 'string' && obj.organizer.trim()) organizer = obj.organizer.trim();
    if (Array.isArray(obj.teams)) {
      rawTeams = obj.teams;
    } else {
      return {
        ok: false,
        teams: [],
        errors: ['JSON must contain a "teams" array.'],
      };
    }
  } else {
    return {
      ok: false,
      teams: [],
      errors: ['JSON root must be an object with a "teams" array.'],
    };
  }

  if (rawTeams.length === 0) {
    return { ok: false, teams: [], errors: ['No teams found inside "teams" array.'] };
  }

  const teams: ParsedImportTeam[] = [];
  const errors: string[] = [];

  rawTeams.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') {
      errors.push(`Row #${idx + 1}: expected a team object.`);
      return;
    }

    const item = rawItem as Record<string, unknown>;
    const teamName = String(item.teamName || '').trim();
    const email = String(item.email || item.captainEmail || '').trim();
    const collegeName = String(item.college || item.collegeName || '').trim();
    const programme = String(item.programme || '').trim();
    const rawId = typeof item.teamId === 'string' ? item.teamId : '';
    const teamId = sanitizeTeamDocId(rawId);

    if (!teamName) {
      errors.push(`Row #${idx + 1}: missing "teamName".`);
      return;
    }
    if (!email || !email.includes('@')) {
      errors.push(`Team "${teamName}": missing or invalid "email".`);
      return;
    }

    const participantDetails: ParticipantDetail[] = [];
    let participant1 = '';
    let participant2 = '';
    let participant3 = '';

    if (Array.isArray(item.participants)) {
      for (const p of item.participants) {
        if (typeof p === 'string' && p.trim()) {
          participantDetails.push({ name: p.trim() });
        } else if (p && typeof p === 'object') {
          const po = p as Record<string, unknown>;
          const name = String(po.name || '').trim();
          if (!name) continue;
          participantDetails.push({
            participantId:
              typeof po.participantId === 'string' ? po.participantId.trim() : undefined,
            name,
            mobile: typeof po.mobile === 'string' ? po.mobile.trim() : undefined,
            individualProgramme:
              typeof po.individualProgramme === 'string'
                ? po.individualProgramme.trim()
                : undefined,
          });
        }
      }
      participant1 = participantDetails[0]?.name || '';
      participant2 = participantDetails[1]?.name || '';
      participant3 = participantDetails[2]?.name || '';
    } else if (item.participants && typeof item.participants === 'object') {
      const po = item.participants as Record<string, unknown>;
      participant1 = String(po.participant1 || '').trim();
      participant2 = String(po.participant2 || '').trim();
      participant3 = String(po.participant3 || '').trim();
      [participant1, participant2, participant3]
        .filter(Boolean)
        .forEach((name) => participantDetails.push({ name }));
    }

    const captainName = participant1 || teamName;
    const explicitLogo =
      typeof item.logoId === 'string'
        ? item.logoId
        : typeof item.lotId === 'string'
        ? item.lotId
        : typeof item.lotName === 'string'
        ? item.lotName
        : '';
    const resolvedLogo =
      findLotIdentity(explicitLogo)?.id || findLotIdentity(teamName)?.id;

    teams.push({
      teamId,
      teamName,
      logoId: resolvedLogo,
      email,
      collegeName: collegeName || 'Registered Institution',
      programme,
      captainName,
      participants: {
        participant1: participant1 || captainName,
        participant2,
        participant3,
      },
      participantDetails,
    });
  });

  return {
    ok: teams.length > 0 && errors.length === 0,
    eventId,
    eventName,
    organizer,
    teams,
    errors,
  };
}

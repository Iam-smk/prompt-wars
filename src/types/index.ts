import type { ExtractedMessage, ExtractionErrorCode } from '../../api/parser/types';

export type UserRole = 'admin' | 'team';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  teamId?: string;
  disabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type TeamStatus = 'active' | 'disabled';

export interface TeamParticipants {
  participant1: string;
  participant2: string;
  participant3: string;
}

export interface ParticipantDetail {
  participantId?: string;
  name: string;
  mobile?: string;
  individualProgramme?: string;
}

export interface TeamRecord {
  teamId: string;
  teamName: string;
  teamCode: string;
  collegeName: string;
  programme?: string;
  logoId?: string;
  captainUserId: string;
  captainEmail: string;
  participants?: TeamParticipants;
  participantDetails?: ParticipantDetail[];
  status: TeamStatus;
  createdAt?: string;
  updatedAt?: string;
}

export type RoundStatus = 'draft' | 'open' | 'closed';
export type ResultsVisibility = 'hidden' | 'team_only' | 'public';

export interface RoundRecord {
  roundId: string;
  name: string;
  description: string;
  order: number;
  status: RoundStatus;
  submissionOpen: boolean;
  maxConversations: number;
  maxAttempts: number;
  resultsVisibility: ResultsVisibility;
  startTime?: string | null;
  endTime?: string | null;
  rubricId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RubricCriterion {
  id: string;
  name: string;
  description?: string;
  maxMarks: number;
}

export interface RubricRecord {
  rubricId: string;
  roundId: string;
  title: string;
  criteria: RubricCriterion[];
  totalMaxMarks: number;
  updatedAt?: string;
}

export type SubmissionStatus = 'draft' | 'submitted' | 'reopened' | 'evaluated';

export interface SubmissionRecord {
  submissionId: string;
  teamId: string;
  teamName: string;
  roundId: string;
  roundName: string;
  status: SubmissionStatus;
  conversationCount: number;
  promptCount: number;
  outputCount: number;
  attemptCount: number;
  conversationOrder: string[];
  submittedAt?: string | null;
  evaluatedAt?: string | null;
  reopenedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type ConversationSourceType = 'chatgpt_share' | 'manual_paste';
export type ExtractionStatus = 'extracted' | 'manual' | 'warning' | 'error';

export interface ConversationRecord {
  conversationId: string;
  submissionId: string;
  teamId: string;
  roundId: string;
  originalUrl: string;
  normalizedUrlHash: string;
  conversationTitle: string;
  sourceType: ConversationSourceType;
  extractionStatus: ExtractionStatus;
  parserStrategy?: string;
  warnings: string[];
  orderIndex: number;
  messageCount: number;
  promptCount: number;
  outputCount: number;
  createdAt?: string;
}

export interface MessageRecord extends ExtractedMessage {
  messageId: string;
  conversationId: string;
  submissionId: string;
  teamId: string;
  associatedPromptId?: string | null;
}

export type EvaluationStatus = 'draft' | 'finalized';

export interface EvaluationRecord {
  evaluationId: string;
  teamId: string;
  teamName: string;
  roundId: string;
  roundName: string;
  submissionId: string;
  criteriaScores: Record<string, number>;
  totalScore: number;
  maxTotalScore: number;
  judgeComments: string;
  evaluationStatus: EvaluationStatus;
  releasedToTeam: boolean;
  evaluatedBy: string;
  evaluatedByEmail: string;
  evaluatedAt?: string | null;
  updatedAt?: string;
}

export interface LeaderboardEntry {
  teamId: string;
  teamName: string;
  collegeName: string;
  roundScores: Record<string, number>;
  totalScore: number;
  rank: number;
  updatedAt?: string;
}

export interface ContestSettings {
  eventId?: string;
  eventName?: string;
  organizer?: string;
  title: string;
  tagline: string;
  publicLeaderboardEnabled: boolean;
  allowSelfRegistration: boolean;
  winnerTeamId?: string | null;
  runnerTeamId?: string | null;
  winnerConfirmedAt?: string | null;
  updatedAt?: string;
}

export interface PublicApiMemberEntry {
  name: string;
  email: string | null;
  programme: string | null;
  role: string | null;
}

export interface PublicApiTeamEntry {
  teamName: string;
  teamKey: string;
  registration: {
    collegeName: string;
    department: string;
    registrationStatus: 'registered' | 'disabled';
  };
  members: PublicApiMemberEntry[];
  judging: {
    judgeScore: number;
    maximumJudgeScore: number;
    rank: number;
    scoringStatus: 'completed' | 'in_progress' | 'pending';
    detailsAvailable: boolean;
    roundScores?: Record<string, number>;
    criteriaScores?: Record<string, number>;
    completionTimestamp: string | null;
  };
  award: {
    prizePosition: 'first' | 'second' | null;
    overallPoints: number;
    winnerConfirmed: boolean;
    confirmedAt: string | null;
  };
}

export interface PublicApiResultsPayload {
  schemaVersion: 1;
  eventId: string;
  eventName: string;
  organizer: string;
  resultStatus: 'confirmed' | 'pending';
  exportedAt: string;
  competition: {
    totalTeams: number;
    maximumJudgeScore: number;
    prizes: {
      first: number;
      second: number;
      others: number;
    };
  };
  teams: PublicApiTeamEntry[];
}

export interface AuditLogRecord {
  logId: string;
  action: string;
  actorUid: string;
  actorEmail: string;
  targetType: string;
  targetId: string;
  details: string;
  timestamp?: string;
}

export interface DraftConversationItem {
  localId: string;
  title: string;
  originalUrl: string;
  sourceType: ConversationSourceType;
  extractionStatus: 'idle' | 'extracting' | 'extracted' | 'manual' | 'error';
  parserStrategy?: string;
  warnings: string[];
  errorCode?: ExtractionErrorCode;
  errorMessage?: string;
  messages: ExtractedMessage[];
  promptCount: number;
  outputCount: number;
  duplicateWarning?: boolean;
  manualRawText?: string;
}

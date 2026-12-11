# Firestore Database Schema

## Collections Overview

| Collection | Document ID | Purpose |
|---|---|---|
| `users` | `{uid}` | User role (`admin` \| `team`), `teamId`, `disabled` flag |
| `contests` | `default` | Global event title, tagline, `publicLeaderboardEnabled`, `allowSelfRegistration` |
| `teams` | `{teamId}` | Team metadata (`teamName`, `teamCode`, `collegeName`, `captainUserId`, `status`) |
| `rounds` | `{roundId}` | Dynamic competition rounds (`status`, `submissionOpen`, `maxConversations`, `maxAttempts`, `resultsVisibility`, `rubricId`) |
| `rubrics` | `{rubricId}` | Per-round configurable criteria (`id`, `name`, `description`, `maxMarks`, `totalMaxMarks`) |
| `submissions` | `{teamId}_{roundId}` | Round-level submission summary, `status` (`draft` \| `submitted` \| `reopened` \| `evaluated`), counts, `conversationOrder` |
| `conversations` | `{conversationId}` | Individual ChatGPT link or manual transcript metadata (`originalUrl`, `normalizedUrlHash`, `orderIndex`, `warnings`) |
| `conversations/{id}/messages` | `{messageId}` | Individual ordered message documents (`sequenceNumber`, `role`, `content`, `associatedPromptId`, `associatedPromptSequence`) |
| `evaluations` | `{teamId}_{roundId}` | Judge criteria scores, `totalScore`, `judgeComments`, `evaluationStatus` (`draft` \| `finalized`), `releasedToTeam` |
| `leaderboard` | `{teamId}` | Sanitized published standings snapshot written by admins |
| `urlRegistry` | `{sha256}` | Privacy-preserving duplicate-URL counter (stores hash & count only) |
| `auditLogs` | `{logId}` | Immutable administrative & evaluation audit trail |

## Scalability & Security Highlights

- **Subcollection pagination**: Long conversations store each turn in `conversations/{id}/messages/{messageId}` and are loaded in pages (`limit(40)` + `startAfter`) inside `TeamConversationViewerPage`.
- **No cross-team leakage**: `teams`, `submissions`, `conversations`, `messages`, and `evaluations` restrict reads to `isAdmin()` or `isTeamMember(teamId)`.
- **Unreleased mark protection**: Teams can only read `evaluations` where `evaluationStatus == 'finalized'` AND (`releasedToTeam == true` OR the round's `resultsVisibility` is `'team_only'` or `'public'`).

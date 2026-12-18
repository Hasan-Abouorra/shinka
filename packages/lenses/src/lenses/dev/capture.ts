/** Woran die Schnellerfassung Dev-Quests erkennt: Begriffe aus der Entwicklung, Branches, Pull Requests. */
import { keywords, type LensCapture } from '../../capture/signals';
import { WORD_END, WORD_START } from '../../capture/text';

export interface DevCaptureDetails {
  readonly lens: 'dev';
  readonly branch: string | null;
  readonly pullRequestUrl: string | null;
  readonly issue: string | null;
}

const BRANCH = new RegExp(`${WORD_START}((?:feature|feat|fix|bugfix|hotfix|chore|refactor|release)/[\\w.-]+)`, 'iu');
const PULL_REQUEST_URL = /https:\/\/[!-~]+\/(?:pull|merge_requests)\/\d+/iu;
const ISSUE = new RegExp(`(?<![\\p{L}\\p{N}&])#(\\d{1,6})${WORD_END}`, 'u');
const FILE_NAME = new RegExp(
  `${WORD_START}[\\w-]+\\.(?:ts|tsx|js|jsx|java|kt|py|sql|yaml|yml|json|gradle|xml|md)${WORD_END}`,
  'iu',
);

export const devCapture: LensCapture<DevCaptureDetails> = {
  keywords: [
    ...keywords(3, 'prefix', 'bug', 'refactor', 'deploy', 'commit', 'hotfix', 'debug', 'stacktrace', 'merge'),
    ...keywords(3, 'word', 'pr', 'prs', 'pull request', 'merge request', 'code review', 'codereview', 'branch', 'repo'),
    ...keywords(3, 'word', 'repository', 'release', 'changelog'),
    ...keywords(2, 'prefix', 'implementier', 'programmier', 'endpoint', 'endpunkt', 'migration', 'datenbank', 'backend'),
    ...keywords(2, 'prefix', 'frontend', 'pipeline', 'unittest', 'testcontainer', 'refaktor', 'dockerfile', 'kubernetes'),
    ...keywords(2, 'word', 'api', 'apis', 'ci', 'sql', 'docker', 'typescript', 'javascript', 'java', 'kotlin', 'python'),
    ...keywords(2, 'word', 'spring', 'react', 'expo', 'github', 'gitlab', 'jira', 'ticket', 'issue', 'issues', 'fix'),
    ...keywords(2, 'word', 'fixen', 'coden', 'lint', 'linter', 'reviewen', 'build', 'server', 'tests', 'sprint', 'standup'),
    ...keywords(1, 'word', 'app', 'feature', 'login', 'code', 'schema', 'review', 'website', 'retro'),
  ],
  patterns: [
    { label: 'Pull-Request-Link', pattern: PULL_REQUEST_URL, weight: 4 },
    { label: 'Branch-Name', pattern: BRANCH, weight: 4 },
    { label: 'Issue-Nummer', pattern: ISSUE, weight: 2 },
    { label: 'Dateiname', pattern: FILE_NAME, weight: 3 },
  ],
  titleNoise: [],
  extract(input) {
    return {
      lens: 'dev',
      branch: BRANCH.exec(input)?.[1] ?? null,
      pullRequestUrl: PULL_REQUEST_URL.exec(input)?.[0] ?? null,
      issue: ISSUE.exec(input)?.[1] ?? null,
    };
  },
};

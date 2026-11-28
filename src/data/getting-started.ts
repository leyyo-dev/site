/**
 * The steps of the getting-started page (`/getting-started/`), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`) after the command pages: a new application
 * from the published `@leyyo/create`, installed, tested, started with `npm run dev`, called with
 * curl, then given a route with an input. The page shows each output under a title of its own.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';

/** Waits until the dev server answers `path` with something other than 404, at most 60 seconds. */
export const waitFor = (path: string): string =>
  `for i in $(seq 1 120); do s=$(curl -s -o /dev/null -w "%{http_code}" -X ${path.startsWith('POST ') ? 'POST' : 'GET'} http://localhost:3000${path.replace(/^(GET|POST) /, '')} -H "content-type: application/json" -d "{}"); [ "$s" != "000" ] && [ "$s" != "404" ] && break; sleep 0.5; done`;

/** Prints `answer.json` without the values that change on every run. */
export const ANSWER_PRINTER = `const answer = JSON.parse(require('node:fs').readFileSync('answer.json', 'utf8'));
if (answer !== null && typeof answer === 'object') {
  delete answer.time;
  delete answer.correlation;
}
console.log(JSON.stringify(answer, null, 2));
`;

/** The greeting route the page adds in its last step. */
const GREETING_CONTROLLER = `import { Fqn } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FQN } from './namespace.ts';

/** What a caller sends to POST /greetings. */
export interface GreetingRequest {
  name: string;
  times?: number;
}

/** What POST /greetings answers. */
export interface Greeting {
  message: string;
}

/** Answers \`GET /hello\` and \`POST /greetings\`, open to everyone (\`@Public\`). */
@Controller()
@Fqn(FQN)
export class HelloController {
  /** A greeting. */
  @Get('/hello')
  @Public()
  hello(): string {
    return 'Hello from Leyyo!';
  }

  /** A greeting for a name, repeated. */
  @Post('/greetings')
  @Public()
  greet(input: GreetingRequest): Greeting {
    return { message: \`Hello, \${input.name}! \`.repeat(input.times ?? 1).trim() };
  }
}
`;

export const GUIDE_EXAMPLES: readonly CliExample[] = [
  {
    id: 'gs-create',
    title: 'Create the application',
    intro: '',
    cwd: '.',
    commands: [
      'npm create @leyyo@latest my-api',
      'find my-api -type f -not -path "*/.git/*" | sort',
    ],
    files: [
      'my-api/src/main.ts',
      'my-api/src/app-setup.service.ts',
      'my-api/src/config/prj.config.ts',
      'my-api/src/hello.controller.ts',
      'my-api/test/hello.test.ts',
    ],
  },
  {
    id: 'gs-install',
    title: 'Install',
    intro: '',
    cwd: 'my-api',
    commands: ['npm install --no-audit --no-fund --loglevel=error && npm ls --depth=0'],
  },
  {
    id: 'gs-test',
    title: 'Test',
    intro: '',
    cwd: 'my-api',
    commands: ['npm test 2>&1 | grep -v -E "Start at|Duration"'],
  },
  {
    id: 'gs-doctor',
    title: 'Check the project',
    intro: '',
    cwd: 'my-api',
    mayFail: true,
    commands: ['npx leyyo doctor'],
  },
  {
    id: 'gs-dev',
    title: 'Run',
    intro: '',
    cwd: 'my-api',
    // The server runs in a process group of its own, so the last step stops all of it.
    prepare: [
      'set -m; nohup npm run dev > dev.log 2>&1 < /dev/null & echo $! > dev.pid',
      waitFor('GET /hello'),
    ],
    commands: [
      'curl -s -i http://localhost:3000/hello | grep -v -i -E "^(date|keep-alive|connection|correlation-id):"',
    ],
    files: ['dev.log'],
    maxLines: 30,
  },
  {
    id: 'gs-route',
    title: 'Add a route with an input',
    intro: '',
    cwd: 'my-api',
    prepare: [
      `cat > src/hello.controller.ts <<'EOF'\n${GREETING_CONTROLLER}EOF`,
      // Prints an answer without its time and correlation id, which change on every run.
      `cat > .answer.cjs <<'EOF'\n${ANSWER_PRINTER}EOF`,
      waitFor('POST /greetings'),
    ],
    commands: [
      `curl -s -o answer.json -w "HTTP %{http_code}\\n" http://localhost:3000/greetings -H "content-type: application/json" -d '{"name":"Ada","times":2}' && node .answer.cjs`,
      `curl -s -o answer.json -w "HTTP %{http_code}\\n" http://localhost:3000/greetings -H "content-type: application/json" -d '{"times":"twice"}' && node .answer.cjs`,
    ],
    files: ['src/hello.controller.ts'],
    cleanup: [
      'kill -- -$(cat dev.pid) 2>/dev/null; sleep 1; rm -f dev.pid answer.json .answer.cjs',
    ],
  },
];

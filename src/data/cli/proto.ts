import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'proto',
  title: 'leyyo proto',
  category: 'code',
  order: 105,
  summary:
    'Generates the TypeScript and the API document of the .proto files of a contracts package with buf, then lints them.',
  usage: ['leyyo proto', 'leyyo proto init'],
  details: [
    'A gRPC service keeps its `.proto` files in a `{name}-contracts` package. `leyyo proto init` writes its `buf.yaml` (the module in `proto/`, protovalidate as a dependency, the STANDARD lint with comments required on services, RPCs, messages and enums, breaking changes checked per file) and its `buf.gen.yaml` (protoc-gen-es into `src/gen`, the API document into `docs/api.md`), and the `proto/` folder.',
    '`leyyo proto` runs `buf dep update` when there is no `buf.lock`, then `buf generate` and `buf lint`. buf comes from the package’s dev dependencies (`@bufbuild/buf`, `@bufbuild/protoc-gen-es`), so every machine runs the same version. `leyyo g grpc-api` writes a code-first contract, or one bound to a `.proto` with `--from-proto`.',
  ],
  options: [{ name: 'init', does: 'writes `buf.yaml`, `buf.gen.yaml` and `proto/`' }],
  examples: [
    {
      id: 'cli-proto-init',
      title: 'Setting up buf in a workspace',
      intro: 'The files buf reads; the next step installs buf as a dev dependency.',
      cwd: 'velo-mono/workspaces/base',
      commands: ['leyyo proto init'],
      files: ['buf.yaml', 'buf.gen.yaml'],
      cleanup: ['rm -rf buf.yaml buf.gen.yaml proto'],
    },
  ],
  related: ['generate'],
};

import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'texts',
  title: 'leyyo texts',
  category: 'read',
  order: 155,
  summary:
    'Exports the texts of the project as catalog files for translators and the text server, and sends them to it.',
  usage: [
    'leyyo texts export --languages en,tr [--out texts] [-w <workspace>]',
    'leyyo texts send <dir|file>... --url <text server>',
  ],
  details: [
    'Texts are keyed by FQN: the message of an error, a text per value of a literal or an enum, the fields and actions of an entity. `texts export` writes one catalog file per FQN (and one per error namespace) as `{ version, name, type, data }`, with a column per language you ask for, the English filled from `en.json` and the others as they are in the project (empty where nobody translated yet). A translator fills them; the text server takes them.',
    '`texts send` posts catalog files to the text server, adding only what the server lacks, so texts translated there are never overwritten. The token comes from `LEYYO_TEXT_SERVER_TOKEN`, never from a flag that would stay in the shell’s history.',
  ],
  options: [
    { name: '--languages en,tr', does: 'the languages of the catalog files' },
    { name: '--out <dir>', does: 'where the files go; `texts` when missing' },
    { name: '<dir|file>...', does: 'the catalog files to send' },
    { name: '--url <text server>', does: 'the text server' },
  ],
  examples: [
    {
      id: 'cli-texts',
      title: 'English and Turkish catalogs',
      intro:
        'One file for the literal, one for the errors; Turkish is empty until it is translated.',
      commands: ['leyyo texts export --languages en,tr --out ../texts', 'ls ../texts'],
      files: ['../texts/velo.rental.BikeKind.json'],
      cleanup: ['rm -rf ../texts'],
    },
  ],
  related: ['list', 'generate'],
};

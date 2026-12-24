// What the weekly run says about the originals that we follow, as lines that GitHub shows at the top of a run.

/** One thing that was compared with its original. */
export interface Look {
  /** `not known`: the original could not be read. That is no change, and no proof that there is none. */
  readonly state: 'changed' | 'not known' | 'same';
  readonly what: string;
}

/** The warnings for one kind: what changed, what could not be read, or that nothing at all was seen. */
export function warningsOf(kind: string, looks: readonly Look[]): readonly string[] {
  const named = (state: Look['state']): readonly string[] =>
    looks.filter((look) => look.state === state).map(({ what }) => what);
  const [changed, notKnown] = [named('changed'), named('not known')];
  if (notKnown.length === looks.length) {
    const text = `none of ${String(looks.length)} could be read, so this run says nothing about drift`;
    return [warning(`${kind} SAW NOTHING`, text)];
  }
  return [
    ...(changed.length > 0 ? [warning(`${kind}: changed`, changed.join('\n'))] : []),
    ...(notKnown.length > 0 ? [warning(`${kind}: not known`, notKnown.join('\n'))] : []),
  ];
}

/** Prints the warnings, each at the start of a line, where GitHub looks for them. */
export function tell(kind: string, looks: readonly Look[]): void {
  for (const line of warningsOf(kind, looks)) process.stdout.write(`\n${line}\n`);
}

/** One line for each warning: GitHub shows only the first ten of a step. */
function warning(title: string, text: string): string {
  const escaped = text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  return `::warning title=${title.replaceAll(':', '%3A').replaceAll(',', '%2C')}::${escaped}`;
}
